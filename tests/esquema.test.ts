import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CAMBIOS,
  reiniciarEsquemaParaPruebas,
} from '../server/plumbing/esquema';
import { visitaCompleta } from './datos';
import { crearEntorno } from './entorno';

/** Sentencias de un archivo .sql (sin comentarios y con los espacios normalizados). */
function sentencias(archivo: string) {
  const texto = readFileSync(
    join(import.meta.dirname, '..', 'migrations', archivo),
    'utf8',
  )
    .split('\n')
    .filter(l => !l.trim().startsWith('--'))
    .join('\n');
  return texto
    .split(';')
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('migraciones', () => {
  it('cada entrada de esquema.ts coincide sentencia por sentencia con su archivo', () => {
    for (const c of CAMBIOS)
      expect(c.sentencias.map(s => s.replace(/\s+/g, ' ').trim())).toEqual(
        sentencias(c.migracion),
      );
  });

  it('sobre la base de producción (hasta 0002) aplica sola las cuentas y el registro de visitas', async () => {
    const t = await crearEntorno(2);
    // Como en producción: `registros` llega con más columnas de las del archivo base (96 allá). Se
    // llena hasta el límite de D1 (100) para asegurar que ninguna migración le agregue columnas.
    const columnas = () =>
      t.DB.prepare('SELECT COUNT(*) AS n FROM pragma_table_info(?)')
        .bind('registros')
        .first<{ n: number }>();
    // Como allá, la tabla trae created_at (cuándo se guardó en el sistema anterior, texto en UTC).
    await t.DB.exec('ALTER TABLE registros ADD COLUMN created_at TEXT;');
    for (let i = (await columnas())!.n; i < 100; i++)
      await t.DB.exec(`ALTER TABLE registros ADD COLUMN extra_${i} TEXT;`);
    // Materiales del catálogo de allá: las baterías pasan al grupo «Baterías» (0019).
    await t.DB.exec(
      "INSERT INTO materiales (codigo, nombre, unidad) VALUES ('70254', 'BATERIA DE 12 V 4.5 AH', 'UN'), ('80034', 'FAJILLAS PLASTICAS 12', 'UN');",
    );
    // Una visita guardada por la versión anterior (sin usuario).
    await t.DB.prepare(
      "INSERT INTO registros (visita_num, fecha_visita, has_modem1, created_at) VALUES ('HV-ANTERIOR', '2026-10-01', 1, '2026-10-01 20:14:38')",
    ).run();
    await t.DB.exec(
      'CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);',
    );
    // El primer pedido a la API aplica 0003 y 0004 (con «usuarios» creada, el usuario de prueba se puede crear).
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    const sup = await t.crearUsuario('carla', 'supervisor');
    const aplicadas = (
      await t.DB.prepare('SELECT name FROM d1_migrations ORDER BY name').all<{
        name: string;
      }>()
    ).results.map(r => r.name);
    // Todas quedan anotadas: 0000 a 0002 ya estaban (se anotan sin volver a aplicarse) y las demás se aplican.
    expect(aplicadas).toEqual([
      '0000_base.sql',
      '0001_registros_visita_num_unique.sql',
      '0002_campos_formulario_v2.sql',
      '0003_cuentas.sql',
      '0004_visitas_registro.sql',
      '0005_cargo_usuario.sql',
      '0006_roles_por_modulo.sql',
      '0007_permisos_usuario.sql',
      '0008_catalogo_cargos.sql',
      '0009_eliminar_inspecciones.sql',
      '0010_equipo_inspeccion.sql',
      '0011_copia_foto.sql',
      '0012_evento_auditoria.sql',
      '0013_idempotencia.sql',
      '0014_editar_inspecciones.sql',
      '0015_marca_edicion.sql',
      '0016_roles_propios.sql',
      '0017_quitar_columnas_sin_uso.sql',
      '0018_fecha_registro_anterior.sql',
      '0019_grupos_material.sql',
    ]);
    // 0017 quita las 6 columnas sin uso del formulario anterior y 0018 la de la fecha anterior.
    expect((await columnas())!.n).toBe(93);
    expect(
      (
        await t.DB.prepare(
          'SELECT m.codigo, g.codigo AS grupo FROM materiales m LEFT JOIN grupos_material g ON g.id = m.grupo_id ORDER BY m.codigo',
        ).all()
      ).results,
    ).toEqual([
      { codigo: '70254', grupo: 'baterias' },
      { codigo: '80034', grupo: null },
    ]);
    // La visita anterior queda «registrada» y la ve quien puede consultar todas.
    const lista = (
      await t.pedir('GET', '/api/v1/visitas', { cookie: sup.cookie })
    ).datos;
    expect(lista.data).toMatchObject([
      {
        visita_num: 'HV-ANTERIOR',
        estado: 'registrada',
        registrado_por: null,
        // La fecha del sistema anterior pasó a registrado_en, en ISO UTC.
        registrado_en: '2026-10-01T20:14:38.000Z',
      },
    ]);
    expect(
      (
        await t.pedir('POST', '/api/v1/visitas', {
          cookie: sup.cookie,
          cuerpo: visitaCompleta(),
        })
      ).status,
    ).toBe(201);
  });

  it('las cuentas con roles por módulo y con permisos a la medida pasan a roles sin perder ni ganar permisos', async () => {
    const t = await crearEntorno(6);
    const P = {
      registrar: 'utcd_restauradores_visitas_registrar',
      consultar: 'utcd_restauradores_visitas_consultar',
      exportar: 'utcd_restauradores_visitas_exportar',
      usuarios: 'utcd_restauradores_usuarios_gestionar',
      catalogos: 'utcd_restauradores_catalogos_gestionar',
    };
    // Como en producción con 0006: roles por módulo ya sembrados con sus permisos.
    await t.DB.exec(`
      INSERT INTO permisos (codigo, modulo, nombre) VALUES ('${P.registrar}', 'v', 'x'), ('${P.consultar}', 'v', 'x'), ('${P.exportar}', 'v', 'x'), ('${P.usuarios}', 'u', 'x'), ('${P.catalogos}', 'c', 'x');
      INSERT INTO roles (codigo, nombre) VALUES ('utcd_restauradores_tecnico', 'Técnico');
      INSERT INTO rol_permisos VALUES ('utcd_restauradores_tecnico', '${P.registrar}'), ('utcd_restauradores_supervisor', '${P.registrar}'), ('utcd_restauradores_supervisor', '${P.consultar}'), ('utcd_restauradores_supervisor', '${P.exportar}'), ('utcd_restauradores_admin_usuarios', '${P.usuarios}'), ('utcd_restauradores_admin_catalogos', '${P.catalogos}');
      INSERT INTO usuarios (id, usuario, nombre, hash_password, rol, creado_en, actualizado_en) VALUES
        (1, 'jefa', 'Jefa', 'x', 'admin', '2026-01-01', '2026-01-01'), (2, 'tec', 'Tec', 'x', 'tecnico', '2026-01-01', '2026-01-01'),
        (3, 'mixto', 'Mixto', 'x', 'admin', '2026-01-01', '2026-01-01');
      INSERT INTO usuario_roles (usuario_id, rol_codigo) VALUES
        (1, 'utcd_restauradores_supervisor'), (1, 'utcd_restauradores_admin_usuarios'), (1, 'utcd_restauradores_admin_catalogos'),
        (2, 'utcd_restauradores_tecnico'), (3, 'utcd_restauradores_tecnico'), (3, 'utcd_restauradores_admin_catalogos');
    `);
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    const roles = (
      await t.DB.prepare(
        'SELECT usuario_id, rol_codigo FROM usuario_roles ORDER BY usuario_id',
      ).all()
    ).results;
    // 0007 dejó la cuenta mixta con permisos a la medida; 0016 la pasa a un rol propio con esos permisos.
    expect(roles).toEqual([
      { usuario_id: 1, rol_codigo: 'utcd_restauradores_administrador' },
      { usuario_id: 2, rol_codigo: 'utcd_restauradores_tecnico' },
      { usuario_id: 3, rol_codigo: 'utcd_restauradores_personalizado_3' },
    ]);
    expect(
      (await t.DB.prepare(
        'SELECT COUNT(*) AS n FROM usuarios WHERE permisos_personalizados = 1',
      ).first<{ n: number }>())!.n,
    ).toBe(0);
    // La cuenta mixta (técnico + catálogos) conserva exactamente esos permisos, ahora por su rol.
    const mixto = (
      await t.DB.prepare(
        "SELECT permiso_codigo FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_personalizado_3' ORDER BY permiso_codigo",
      ).all()
    ).results;
    expect(mixto).toEqual([
      { permiso_codigo: P.catalogos },
      { permiso_codigo: P.registrar },
    ]);
    expect(
      await t.DB.prepare(
        "SELECT nombre, sistema, nivel FROM roles WHERE codigo = 'utcd_restauradores_personalizado_3'",
      ).first(),
    ).toEqual({ nombre: 'Personalizado mixto', sistema: 0, nivel: 3 });
    // El respaldo de los permisos a la medida queda en la base.
    expect(
      (await t.DB.prepare(
        'SELECT COUNT(*) AS n FROM respaldo_usuario_permisos WHERE usuario_id = 3',
      ).first<{ n: number }>())!.n,
    ).toBe(2);
    expect(
      await t.DB.prepare(
        "SELECT 1 FROM roles WHERE codigo IN ('utcd_restauradores_admin_usuarios', 'utcd_restauradores_admin_catalogos')",
      ).first(),
    ).toBeNull();
    // Al volver a arrancar, 0006 no se vuelve a aplicar (sus roles ya no existen, pero 0007 está aplicada).
    reiniciarEsquemaParaPruebas();
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    expect(
      (
        await t.DB.prepare(
          'SELECT usuario_id, rol_codigo FROM usuario_roles ORDER BY usuario_id',
        ).all()
      ).results,
    ).toEqual(roles);
    // El administrador tiene todos los permisos por su rol (incluidos los que se agregaron después).
    const n = await t.DB.prepare(
      "SELECT COUNT(*) AS n FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_administrador'",
    ).first<{ n: number }>();
    expect(n!.n).toBe(7);
  });

  it('el cargo de texto de cada cuenta pasa al catálogo de cargos sin perderse', async () => {
    const t = await crearEntorno(7);
    await t.DB.exec(`
      INSERT INTO usuarios (id, usuario, nombre, hash_password, rol, creado_en, actualizado_en, cargo) VALUES
        (1, 'a', 'A', 'x', 'tecnico', '2026-01-01', '2026-01-01', 'Técnico SCADA'),
        (2, 'b', 'B', 'x', 'tecnico', '2026-01-01', '2026-01-01', 'Operador'),
        (3, 'c', 'C', 'x', 'tecnico', '2026-01-01', '2026-01-01', NULL);
    `);
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    const filas = (
      await t.DB.prepare(
        'SELECT u.id, c.nombre FROM usuarios u LEFT JOIN cargos c ON c.id = u.cargo_id ORDER BY u.id',
      ).all<{
        id: number;
        nombre: string | null;
      }>()
    ).results;
    expect(filas).toEqual([
      { id: 1, nombre: 'Técnico SCADA' },
      { id: 2, nombre: 'Operador' },
      { id: 3, nombre: null },
    ]);
    expect(
      (await t.DB.prepare('SELECT COUNT(*) AS n FROM cargos').first<{
        n: number;
      }>())!.n,
    ).toBe(7);
    // Al volver a arrancar, 0005 no vuelve a agregar la columna de texto.
    reiniciarEsquemaParaPruebas();
    await t.pedir('GET', '/api/v1/sesion/yo');
    const cols = (
      await t.DB.prepare("SELECT name FROM pragma_table_info('usuarios')").all<{
        name: string;
      }>()
    ).results.map(c => c.name);
    expect(cols).not.toContain('cargo');
  });

  it('al arrancar con todo al día basta una sola ida a la base (primer pedido tras un rato sin uso)', async () => {
    const t = await crearEntorno();
    await t.crearUsuario('ana', 'admin');
    // Arranque nuevo (como un servidor que despierta): se cuentan las idas a la base.
    reiniciarEsquemaParaPruebas();
    let idas = 0;
    const { batch, prepare } = t.DB;
    t.DB.batch = ((...a: Parameters<typeof batch>) => (
      idas++,
      batch.apply(t.DB, a)
    )) as typeof batch;
    t.DB.prepare = ((sql: string) => {
      const s = prepare.call(t.DB, sql);
      for (const m of ['first', 'all', 'run'] as const) {
        const f = s[m].bind(s) as (...x: unknown[]) => unknown;
        (s as unknown as Record<string, unknown>)[m] = (...x: unknown[]) => (
          idas++,
          f(...x)
        );
      }
      return s;
    }) as typeof prepare;
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    // Una para el esquema; «yo» sin cookie no consulta nada más.
    expect(idas).toBe(1);
  });

  it('si cambian los permisos de shared/permisos.ts se vuelven a sembrar', async () => {
    const t = await crearEntorno();
    await t.pedir('GET', '/api/v1/sesion/yo');
    await t.DB.prepare(
      "UPDATE configuracion SET valor = 'otra' WHERE clave = 'permisos_sembrados'",
    ).run();
    await t.DB.prepare(
      "DELETE FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_tecnico'",
    ).run();
    reiniciarEsquemaParaPruebas();
    await t.pedir('GET', '/api/v1/sesion/yo');
    expect(
      await t.DB.prepare(
        "SELECT 1 FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_tecnico'",
      ).first(),
    ).not.toBeNull();
  });

  it('ninguna tabla pasa de 100 columnas (límite de D1)', async () => {
    const t = await crearEntorno();
    await t.pedir('GET', '/api/v1/sesion/yo');
    const tablas = (
      await t.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table'",
      ).all<{ name: string }>()
    ).results;
    for (const { name } of tablas) {
      const n = (await t.DB.prepare(
        'SELECT COUNT(*) AS n FROM pragma_table_info(?)',
      )
        .bind(name)
        .first<{ n: number }>())!.n;
      expect(n, name).toBeLessThanOrEqual(100);
    }
  });

  it('una columna que ya existe no hace fallar la migración', async () => {
    const t = await crearEntorno(3);
    await t.DB.exec(
      'ALTER TABLE marcas ADD COLUMN activo INTEGER NOT NULL DEFAULT 1;',
    );
    expect((await t.pedir('GET', '/api/v1/sesion/yo')).status).toBe(200);
    expect(
      await t.DB.prepare(
        "SELECT 1 FROM sqlite_master WHERE name = 'visitas_registro'",
      ).first(),
    ).toBeTruthy();
  });
});
