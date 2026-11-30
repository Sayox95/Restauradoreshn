import { beforeEach, describe, expect, it } from 'vitest';
import { crearEntorno, DIA } from './entorno';
import {
  PermisosCatalogos,
  PermisosUsuarios,
  PermisosVisitas,
} from '../shared/permisos';

type E = Awaited<ReturnType<typeof crearEntorno>>;
let t: E;

beforeEach(async () => {
  t = await crearEntorno();
});

describe('autenticación', () => {
  it('rechaza solicitudes sin sesión', async () => {
    expect((await t.pedir('GET', '/api/v1/visitas')).status).toBe(401);
  });

  it('rechaza credenciales incorrectas sin revelar el motivo', async () => {
    await t.crearUsuario('ana', 'admin');
    const a = await t.pedir('POST', '/api/v1/sesion/login', {
      cuerpo: { usuario: 'ana', password: 'mala' },
    });
    const b = await t.pedir('POST', '/api/v1/sesion/login', {
      cuerpo: { usuario: 'nadie', password: 'mala' },
    });
    expect(a.status).toBe(401);
    expect(a.datos[0].message).toBe(b.datos[0].message);
  });

  it('emite cookie HttpOnly y Secure, y el logout invalida la sesión', async () => {
    await t.crearUsuario('ana', 'admin');
    const login = await t.pedir('POST', '/api/v1/sesion/login', {
      cuerpo: { usuario: 'ANA', password: 'clave-segura-1' },
    });
    const cookie = login.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    const c = cookie.split(';')[0]!;
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie: c })).status,
    ).toBe(200);
    const salida = await t.pedir('POST', '/api/v1/sesion/logout', {
      cookie: c,
    });
    expect(salida.headers.get('Set-Cookie')).toMatch(/Max-Age=0/);
    expect(salida.headers.get('Clear-Site-Data')).toBe('"cache"');
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie: c })).datos,
    ).toBeNull();
  });

  it('cerrar sesión solo cierra este dispositivo; con todas=1 cierra todos', async () => {
    const { cookie: c1 } = await t.crearUsuario('ana', 'admin');
    const entrar = async () =>
      (
        await t.pedir('POST', '/api/v1/sesion/login', {
          cuerpo: { usuario: 'ana', password: 'clave-segura-1' },
        })
      ).headers
        .get('Set-Cookie')!
        .split(';')[0]!;
    const c2 = await entrar();
    const c3 = await entrar();
    await t.pedir('POST', '/api/v1/sesion/logout', { cookie: c1 });
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie: c2 })).datos,
    ).not.toBeNull();
    await t.pedir('POST', '/api/v1/sesion/logout?todas=1', { cookie: c2 });
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie: c3 })).datos,
    ).toBeNull();
  });

  it('al iniciar sesión se borran las sesiones vencidas de cualquier usuario', async () => {
    await t.crearUsuario('beto', 'tecnico');
    t.avanzar(31 * DIA);
    await t.crearUsuario('ana', 'admin');
    const r = await t.DB.prepare('SELECT COUNT(*) AS n FROM sesiones').first<{
      n: number;
    }>();
    expect(r!.n).toBe(1);
  });

  it('la sesión expira a los 30 días sin uso', async () => {
    const { cookie } = await t.crearUsuario('ana', 'admin');
    t.avanzar(31 * DIA);
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie })).datos,
    ).toBeNull();
    expect((await t.pedir('GET', '/api/v1/visitas', { cookie })).status).toBe(
      401,
    );
  });

  it('bloquea escrituras desde otro origen', async () => {
    const { cookie } = await t.crearUsuario('ana', 'admin');
    const r = await t.pedir('POST', '/api/v1/catalogos/tipos', {
      cookie,
      cuerpo: { tipo: 'X' },
      headers: { Origin: 'https://malo.test' },
    });
    expect(r.status).toBe(403);
  });

  it('un usuario desactivado pierde el acceso', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const enc = await t.crearUsuario('beto', 'supervisor');
    await t.pedir('POST', `/api/v1/usuarios/${enc.id}/desactivar`, {
      cookie: admin.cookie,
      cuerpo: {},
    });
    expect(
      (await t.pedir('GET', '/api/v1/sesion/yo', { cookie: enc.cookie })).datos,
    ).toBeNull();
    expect(
      (await t.pedir('GET', '/api/v1/visitas', { cookie: enc.cookie })).status,
    ).toBe(401);
  });
});

describe('permisos por rol', () => {
  it('el técnico registra visitas pero no consulta las de otros, ni exporta ni administra', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    expect(
      (await t.pedir('GET', '/api/v1/visitas', { cookie: tec.cookie })).status,
    ).toBe(403);
    expect(
      (await t.pedir('GET', '/api/v1/visitas/mios', { cookie: tec.cookie }))
        .status,
    ).toBe(200);
    expect(
      (await t.pedir('GET', '/api/v1/visitas/exportar', { cookie: tec.cookie }))
        .status,
    ).toBe(403);
    expect(
      (await t.pedir('GET', '/api/v1/usuarios', { cookie: tec.cookie })).status,
    ).toBe(403);
    expect(
      (
        await t.pedir('GET', '/api/v1/catalogos/restauradores', {
          cookie: tec.cookie,
        })
      ).status,
    ).toBe(403);
    expect(
      (await t.pedir('GET', '/api/v1/catalogos/visita', { cookie: tec.cookie }))
        .status,
    ).toBe(200);
  });

  it('el supervisor consulta y exporta, pero no administra', async () => {
    const sup = await t.crearUsuario('carla', 'supervisor');
    expect(
      (await t.pedir('GET', '/api/v1/visitas', { cookie: sup.cookie })).status,
    ).toBe(200);
    expect(
      (await t.pedir('GET', '/api/v1/visitas/exportar', { cookie: sup.cookie }))
        .status,
    ).toBe(200);
    expect(
      (await t.pedir('GET', '/api/v1/usuarios', { cookie: sup.cookie })).status,
    ).toBe(403);
  });
});

describe('superficie pública', () => {
  it('solo el login responde sin sesión; la configuración inicial ya no existe', async () => {
    expect((await t.pedir('GET', '/api/auth/instalacion')).status).toBe(401);
    expect(
      (
        await t.pedir('POST', '/api/auth/instalacion', {
          cuerpo: {
            clave: 'x',
            usuario: 'intruso',
            nombre: 'X',
            password: '12345678',
          },
        })
      ).status,
    ).toBe(401);
    for (const ruta of [
      '/api/v1/visitas',
      '/api/v1/visitas/mios',
      '/api/v1/visitas/1',
      '/api/v1/visitas/1/fotos/1',
      '/api/v1/visitas/1/pdf',
      '/api/v1/visitas/exportar',
      '/api/v1/catalogos/visita',
      '/api/v1/catalogos/restauradores',
      '/api/v1/usuarios',
    ])
      expect((await t.pedir('GET', ruta)).status).toBe(401);
    const n = await t.DB.prepare('SELECT COUNT(*) AS n FROM usuarios').first<{
      n: number;
    }>();
    expect(n!.n).toBe(0);
  });
});

describe('intentos de ingreso', () => {
  const entrar = (password: string) =>
    t.pedir('POST', '/api/v1/sesion/login', {
      cuerpo: { usuario: 'ana', password },
    });

  it('bloquea 15 minutos tras 5 contraseñas incorrectas, incluso con la correcta', async () => {
    await t.crearUsuario('ana', 'admin');
    for (let i = 0; i < 5; i++) expect((await entrar('mala')).status).toBe(401);
    const r = await entrar('clave-segura-1');
    expect(r.status).toBe(429);
    expect(r.datos[0].message).toMatch(/Espere 15 minutos/);
    t.avanzar(16 * 60_000);
    expect((await entrar('clave-segura-1')).status).toBe(200);
  });

  it('un ingreso correcto reinicia el contador', async () => {
    await t.crearUsuario('ana', 'admin');
    for (let i = 0; i < 4; i++) await entrar('mala');
    expect((await entrar('clave-segura-1')).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await entrar('mala')).status).toBe(401);
    expect((await entrar('clave-segura-1')).status).toBe(200);
  });

  it('también cuenta para usuarios que no existen (no revela cuáles existen)', async () => {
    for (let i = 0; i < 5; i++)
      await t.pedir('POST', '/api/v1/sesion/login', {
        cuerpo: { usuario: 'nadie', password: 'x' },
      });
    expect(
      (
        await t.pedir('POST', '/api/v1/sesion/login', {
          cuerpo: { usuario: 'nadie', password: 'x' },
        })
      ).status,
    ).toBe(429);
  });
});

describe('solicitudes de cuenta', () => {
  it('el administrador aprueba una solicitud de cuenta como técnico', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    await t.pedir('POST', '/api/v1/sesion/solicitar-cuenta', {
      cuerpo: {
        nombre: 'Carlos Ruiz',
        correo: 'carlos@eneeutcd.hn',
        telefono: '9999-0000',
        password: 'clave-segura-1',
      },
    });
    const sol = (
      await t.pedir('GET', '/api/v1/usuarios', { cookie: admin.cookie })
    ).datos.data.find((u: any) => u.usuario === 'carlos');
    expect(
      (
        await t.pedir('POST', `/api/v1/usuarios/${sol.id}/aprobar`, {
          cookie: admin.cookie,
          cuerpo: { roles: ['utcd_restauradores_tecnico'] },
        })
      ).status,
    ).toBe(200);
    const login = await t.pedir('POST', '/api/v1/sesion/login', {
      cuerpo: { usuario: 'carlos', password: 'clave-segura-1' },
    });
    const yo = await t.pedir('GET', '/api/v1/sesion/yo', {
      cookie: login.headers.get('Set-Cookie')!.split(';')[0]!,
    });
    expect(yo.datos.usuario.rol).toBe('tecnico');
    expect(yo.datos.usuario.permisos).toEqual([
      'utcd_restauradores_visitas_registrar',
    ]);
  });
});

describe('permisos por módulo y acción (códigos del SSO)', () => {
  it('«yo» devuelve los permisos del usuario como los claims del token', async () => {
    const sup = await t.crearUsuario('beto', 'supervisor');
    const yo = (
      await t.pedir('GET', '/api/v1/sesion/yo', { cookie: sup.cookie })
    ).datos.usuario;
    expect(yo.permisos.sort()).toEqual(
      [
        'utcd_restauradores_visitas_consultar',
        'utcd_restauradores_visitas_exportar',
        'utcd_restauradores_visitas_registrar',
      ].sort(),
    );
  });

  it('el acceso lo dan los permisos del rol asignado (usuario_roles), no el perfil guardado', async () => {
    const u = await t.crearUsuario('carla', 'tecnico');
    const consultar = () =>
      t.pedir('GET', '/api/v1/visitas', { cookie: u.cookie });
    expect((await consultar()).status).toBe(403);
    // Se le cambia el rol al de supervisor (como en el SSO): ya puede consultar.
    await t.DB.prepare(
      "UPDATE usuario_roles SET rol_codigo = 'utcd_restauradores_supervisor' WHERE usuario_id = ?",
    )
      .bind(u.id)
      .run();
    expect((await consultar()).status).toBe(200);
  });

  it('los permisos, módulos y roles quedan sembrados en la base', async () => {
    await t.crearUsuario('ana', 'admin');
    const n = async (sql: string) =>
      (await t.DB.prepare(sql).first<{ n: number }>())!.n;
    expect(await n('SELECT COUNT(*) AS n FROM permisos')).toBe(7);
    expect(
      await n(
        "SELECT COUNT(*) AS n FROM permisos WHERE codigo NOT LIKE 'utcd_restauradores_%'",
      ),
    ).toBe(0);
    expect(await n('SELECT COUNT(*) AS n FROM roles')).toBe(3);
    expect(
      await n(
        "SELECT COUNT(*) AS n FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_supervisor'",
      ),
    ).toBe(3);
    expect(
      await n(
        "SELECT COUNT(*) AS n FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_administrador'",
      ),
    ).toBe(7);
  });
});

describe('roles: varios por cuenta y roles propios (lineamientos §22.6)', () => {
  const P = PermisosVisitas;
  const R = {
    tecnico: 'utcd_restauradores_tecnico',
    supervisor: 'utcd_restauradores_supervisor',
    admin: 'utcd_restauradores_administrador',
  };
  const crearRol = (cookie: string, cuerpo: object) =>
    t.pedir('POST', '/api/v1/usuarios/roles', { cookie, cuerpo });
  const rolesDe = (cookie: string, id: number, roles: string[]) =>
    t.pedir('PATCH', `/api/v1/usuarios/${id}`, { cookie, cuerpo: { roles } });

  it('una cuenta suma los permisos de sus roles y quitar uno vale al instante', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const sup = await t.crearUsuario('sara', 'supervisor');
    const cat = (
      await crearRol(admin.cookie, {
        nombre: 'Catálogos',
        descripcion: 'Mantiene los catálogos',
        nivel: 1,
        permisos: [PermisosCatalogos.Gestionar],
      })
    ).datos;
    expect(cat.codigo).toBe('utcd_restauradores_catalogos');
    expect(
      (await rolesDe(admin.cookie, sup.id, [R.supervisor, cat.codigo])).status,
    ).toBe(200);
    const yo = (
      await t.pedir('GET', '/api/v1/sesion/yo', { cookie: sup.cookie })
    ).datos.usuario;
    expect([...yo.permisos].sort()).toEqual(
      [
        P.Registrar,
        P.Consultar,
        P.Exportar,
        PermisosCatalogos.Gestionar,
      ].sort(),
    );
    expect(yo.roles).toEqual(['Supervisor', 'Catálogos']);
    expect(yo.rol).toBe('supervisor');
    expect(
      (
        await t.pedir('GET', '/api/v1/catalogos/materiales', {
          cookie: sup.cookie,
        })
      ).status,
    ).toBe(200);
    // El historial guarda roles y permisos antes y después.
    const ficha = (
      await t.pedir('GET', `/api/v1/usuarios/${sup.id}`, {
        cookie: admin.cookie,
      })
    ).datos;
    expect(ficha.roles).toEqual([
      { codigo: R.supervisor, nombre: 'Supervisor' },
      { codigo: cat.codigo, nombre: 'Catálogos' },
    ]);
    expect(ficha.historial[0]).toMatchObject({
      accion: 'editar',
      antes: { roles: [R.supervisor] },
      despues: { roles: [cat.codigo, R.supervisor].sort() },
    });
    // Quitarle el rol vale al instante para su sesión.
    await rolesDe(admin.cookie, sup.id, [R.supervisor]);
    expect(
      (
        await t.pedir('GET', '/api/v1/catalogos/materiales', {
          cookie: sup.cookie,
        })
      ).status,
    ).toBe(403);
  });

  it('rol propio: código estable al renombrar; los del sistema no se editan ni se eliminan', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const tec = await t.crearUsuario('tito', 'tecnico');
    const datos = {
      nombre: 'Jefe de zona',
      descripcion: null,
      nivel: 2,
      permisos: [P.Registrar, P.Consultar],
    };
    const r = await crearRol(admin.cookie, datos);
    expect(r.status).toBe(201);
    expect(r.datos).toMatchObject({
      codigo: 'utcd_restauradores_jefe_de_zona',
      sistema: false,
      nivel: 2,
      cuentas: 0,
    });
    expect(
      (await crearRol(admin.cookie, { ...datos, nombre: 'jefe de ZONA' }))
        .status,
    ).toBe(409);
    expect(
      (await crearRol(admin.cookie, { ...datos, permisos: [] })).status,
    ).toBe(400);
    const editado = await t.pedir(
      'PATCH',
      '/api/v1/usuarios/roles/utcd_restauradores_jefe_de_zona',
      {
        cookie: admin.cookie,
        cuerpo: { ...datos, nombre: 'Jefe regional' },
      },
    );
    expect(editado.datos).toMatchObject({
      codigo: 'utcd_restauradores_jefe_de_zona',
      nombre: 'Jefe regional',
    });
    // Del sistema: ni se edita ni se elimina.
    expect(
      (
        await t.pedir('PATCH', `/api/v1/usuarios/roles/${R.tecnico}`, {
          cookie: admin.cookie,
          cuerpo: datos,
        })
      ).status,
    ).toBe(400);
    const eliminar = (codigo: string) =>
      t.pedir('POST', `/api/v1/usuarios/roles/${codigo}/eliminar`, {
        cookie: admin.cookie,
        cuerpo: { motivo: 'Ya no se usa' },
      });
    expect((await eliminar(R.tecnico)).status).toBe(400);
    // En uso: no se elimina.
    await rolesDe(admin.cookie, tec.id, ['utcd_restauradores_jefe_de_zona']);
    expect((await eliminar('utcd_restauradores_jefe_de_zona')).status).toBe(
      409,
    );
    await rolesDe(admin.cookie, tec.id, [R.tecnico]);
    expect((await eliminar('utcd_restauradores_jefe_de_zona')).status).toBe(
      200,
    );
    // Queda en la base (no se borra) pero ya no se ofrece ni se puede asignar.
    const lista = (
      await t.pedir('GET', '/api/v1/usuarios/roles', { cookie: admin.cookie })
    ).datos.data;
    expect(lista.map((x: { codigo: string }) => x.codigo)).toEqual([
      R.tecnico,
      R.supervisor,
      R.admin,
    ]);
    expect(
      await t.DB.prepare(
        "SELECT motivo_eliminado FROM roles WHERE codigo = 'utcd_restauradores_jefe_de_zona'",
      ).first(),
    ).toEqual({ motivo_eliminado: 'Ya no se usa' });
    expect(
      (await rolesDe(admin.cookie, tec.id, ['utcd_restauradores_jefe_de_zona']))
        .status,
    ).toBe(400);
    // Un nombre nuevo igual al eliminado recibe otro código.
    expect(
      (await crearRol(admin.cookie, { ...datos, nombre: 'Jefe de zona' })).datos
        .codigo,
    ).toBe('utcd_restauradores_jefe_de_zona_2');
    const eventos = (
      await t.DB.prepare(
        "SELECT evento FROM auditoria WHERE entidad = 'rol' ORDER BY id",
      ).all<{ evento: string }>()
    ).results.map(e => e.evento);
    expect(eventos).toEqual([
      'RolCreado',
      'RolEditado',
      'RolEliminado',
      'RolCreado',
    ]);
  });

  it('una cuenta tiene al menos un rol y solo roles que existen', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const tec = await t.crearUsuario('tito', 'tecnico');
    expect((await rolesDe(admin.cookie, tec.id, [])).status).toBe(400);
    expect(
      (await rolesDe(admin.cookie, tec.id, ['utcd_restauradores_nada'])).status,
    ).toBe(400);
  });

  it('nadie se quita a sí mismo la gestión de usuarios ni desactiva su cuenta', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    expect((await rolesDe(admin.cookie, admin.id, [R.supervisor])).status).toBe(
      400,
    );
    expect(
      (
        await t.pedir('POST', `/api/v1/usuarios/${admin.id}/desactivar`, {
          cookie: admin.cookie,
          cuerpo: {},
        })
      ).status,
    ).toBe(400);
  });

  it('siempre queda al menos una cuenta activa que gestione usuarios (también al editar un rol)', async () => {
    const ana = await t.crearUsuario('ana', 'admin');
    const beto = await t.crearUsuario('beto', 'admin');
    expect((await rolesDe(ana.cookie, beto.id, [R.supervisor])).status).toBe(
      200,
    );
    expect(
      (await t.pedir('GET', '/api/v1/usuarios', { cookie: beto.cookie }))
        .status,
    ).toBe(403);
    // Un rol propio con la gestión de usuarios cuenta (sqlTienePermiso).
    const gestion = (
      await crearRol(ana.cookie, {
        nombre: 'Gestión',
        descripcion: null,
        nivel: 1,
        permisos: [PermisosUsuarios.Gestionar],
      })
    ).datos.codigo;
    await rolesDe(ana.cookie, beto.id, [gestion]);
    expect(
      (
        await t.pedir('POST', `/api/v1/usuarios/${ana.id}/desactivar`, {
          cookie: beto.cookie,
          cuerpo: {},
        })
      ).status,
    ).toBe(200);
    // Beto es ahora el único: no puede quitárselo ni con sus roles ni editando el rol.
    expect((await rolesDe(beto.cookie, beto.id, [R.tecnico])).status).toBe(400);
    expect(
      (
        await t.pedir('PATCH', `/api/v1/usuarios/roles/${gestion}`, {
          cookie: beto.cookie,
          cuerpo: {
            nombre: 'Gestión',
            descripcion: null,
            nivel: 1,
            permisos: [P.Registrar],
          },
        })
      ).status,
    ).toBe(400);
  });

  it('el personal de la inspección: cuentas que registran, del mismo nivel o menor (el mayor de sus roles)', async () => {
    const sup = await t.crearUsuario('sara', 'supervisor');
    await t.crearUsuario('tito', 'tecnico');
    const admin = await t.crearUsuario('ana', 'admin');
    const nombres = async (cookie: string) =>
      (
        await t.pedir('GET', '/api/v1/catalogos/visita', { cookie })
      ).datos.personal.map((p: { nombre: string }) => p.nombre);
    expect(await nombres(sup.cookie)).toEqual(['Nombre sara', 'Nombre tito']);
    const tito = (await t.DB.prepare(
      "SELECT id FROM usuarios WHERE usuario = 'tito'",
    ).first<{ id: number }>())!.id;
    // Con un rol propio de nivel 3, Tito queda por encima de la supervisora.
    const alto = (
      await crearRol(admin.cookie, {
        nombre: 'Coordinador',
        descripcion: null,
        nivel: 3,
        permisos: [P.Registrar],
      })
    ).datos.codigo;
    await rolesDe(admin.cookie, tito, [R.tecnico, alto]);
    expect(await nombres(sup.cookie)).toEqual(['Nombre sara']);
    // Al bajar el nivel del rol, vuelve a aparecer.
    await t.pedir('PATCH', `/api/v1/usuarios/roles/${alto}`, {
      cookie: admin.cookie,
      cuerpo: {
        nombre: 'Coordinador',
        descripcion: null,
        nivel: 1,
        permisos: [P.Registrar],
      },
    });
    expect(await nombres(sup.cookie)).toEqual(['Nombre sara', 'Nombre tito']);
    // Sin permiso de registrar ya no aparece.
    const sinRegistrar = (
      await crearRol(admin.cookie, {
        nombre: 'Solo catálogos',
        descripcion: null,
        nivel: 1,
        permisos: [PermisosCatalogos.Gestionar],
      })
    ).datos.codigo;
    await rolesDe(admin.cookie, tito, [sinRegistrar]);
    expect(await nombres(sup.cookie)).toEqual(['Nombre sara']);
  });
});
