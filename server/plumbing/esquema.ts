import type { Rol } from '../../shared/constantes';
import {
  MODULOS,
  ROLES_SISTEMA,
  TODOS_LOS_PERMISOS,
  rolDePerfil,
} from '../../shared/permisos';
import { type Env } from './contexto';

/**
 * Migraciones que el servidor aplica solo al arrancar (lineamientos UTCD: «desplegar basta»). Cada
 * entrada equivale a su archivo en migrations/ (tests/esquema.test.ts verifica que coincidan
 * sentencia por sentencia), sabe si ya está aplicada y queda anotada en d1_migrations.
 * Nunca se edita una migración ya aplicada: un cambio nuevo es otra migración hacia adelante.
 */
export interface Cambio {
  migracion: string;
  sentencias: string[];
  /** Cómo saber si ya se aplicó (en producción 0000 a 0002 ya existían antes de esta versión). */
  yaAplicado: (env: Env) => Promise<boolean>;
}

export const BASE = [
  `CREATE TABLE IF NOT EXISTS restauradores ( id INTEGER PRIMARY KEY AUTOINCREMENT, energis TEXT, zona TEXT, sector TEXT, subestacion TEXT, ubicacion TEXT, circuito TEXT, longitud REAL, latitud REAL, estado TEXT DEFAULT 'ACTIVO', updated_at TEXT )`,
  `CREATE TABLE IF NOT EXISTS materiales ( id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT, nombre TEXT, unidad TEXT, stock REAL DEFAULT 0, updated_at TEXT )`,
  `CREATE TABLE IF NOT EXISTS personal ( id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT, cargo TEXT, empleado_id TEXT, activo INTEGER DEFAULT 1, updated_at TEXT )`,
  `CREATE TABLE IF NOT EXISTS tipos ( id INTEGER PRIMARY KEY AUTOINCREMENT, elemento TEXT, tipo TEXT )`,
  `CREATE TABLE IF NOT EXISTS marcas ( id INTEGER PRIMARY KEY AUTOINCREMENT, elemento TEXT, marca TEXT, modelo TEXT, tipo_control TEXT )`,
  `CREATE TABLE IF NOT EXISTS tableros ( id INTEGER PRIMARY KEY AUTOINCREMENT, marca TEXT, campo TEXT, orden INTEGER DEFAULT 99, activo INTEGER DEFAULT 1 )`,
  `CREATE TABLE IF NOT EXISTS registros ( id INTEGER PRIMARY KEY AUTOINCREMENT, visita_num TEXT NOT NULL, fecha_visita TEXT, hora_llegada TEXT, hora_salida TEXT, tipo_visita TEXT, codigo_energis TEXT, circuito TEXT, ubicacion TEXT, zona TEXT, sector TEXT, subestacion TEXT, latitud REAL, longitud REAL, gen_distribuida TEXT, tipo_recon TEXT, marca_reconectador TEXT, modelo_recon TEXT, serie_recon TEXT, medio_extincion TEXT, tipo_control TEXT, serie_control TEXT, proview_control TEXT, has_modem1 INTEGER, tipo_modem1 TEXT, marca_modem1 TEXT, modelo_modem1 TEXT, serie_modem1 TEXT, antena_modem1 TEXT, tipo_antena1 TEXT, tec_modem1 TEXT, has_modem2 INTEGER, tipo_modem2 TEXT, marca_modem2 TEXT, modelo_modem2 TEXT, serie_modem2 TEXT, antena_modem2 TEXT, tipo_antena2 TEXT, tec_modem2 TEXT, tablero_marca TEXT, tablero_campos TEXT, alarma_presente TEXT, reset_alarma TEXT, desc_alarma TEXT, battery_test TEXT, battery_test_med REAL, cambio_baterias TEXT, medicion_ac REAL, medicion_bat REAL, medicion_cargador REAL, corr_ia REAL, corr_ib REAL, corr_ic REAL, corr_in REAL, ajuste_activo TEXT, c_apert_fase REAL, c_apert_neutro REAL, gabinete TEXT, borneras TEXT, obs_estado_fisico TEXT, ater_rest_state TEXT, ater_ctrl_state TEXT, ater_pot_state TEXT, cable_tierra TEXT, num_varillas INTEGER, ater_control REAL, ater_restaurador REAL, ater_otros REAL, tipo_cuchilla TEXT, estado_cuchillas TEXT, num_cuchillas INTEGER, pararrayos TEXT, num_pararrayos INTEGER, pot_cantidad INTEGER, pot_pararrayos TEXT, pot_cuchilla TEXT, fase_conexion TEXT, materiales_json TEXT, materiales_resumen TEXT, obs_materiales TEXT, obs_generales TEXT, personal_json TEXT, personal_resumen TEXT, firma_responsable TEXT, obs_responsable TEXT, pdf_r2_key TEXT )`,
  `CREATE INDEX IF NOT EXISTS idx_registros_energis ON registros (codigo_energis)`,
  `CREATE INDEX IF NOT EXISTS idx_registros_fecha ON registros (fecha_visita)`,
  `CREATE INDEX IF NOT EXISTS idx_registros_circuito ON registros (circuito)`,
];

export const VISITA_UNICA = [
  `UPDATE registros SET pdf_r2_key = ( SELECT r2.pdf_r2_key FROM registros r2 WHERE r2.visita_num = registros.visita_num AND r2.pdf_r2_key IS NOT NULL AND r2.pdf_r2_key <> '' LIMIT 1 ) WHERE (pdf_r2_key IS NULL OR pdf_r2_key = '') AND id IN (SELECT MIN(id) FROM registros GROUP BY visita_num)`,
  `DELETE FROM registros WHERE id NOT IN (SELECT MIN(id) FROM registros GROUP BY visita_num)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_registros_visita_num ON registros (visita_num)`,
];

export const CAMPOS_V2 = [
  `ALTER TABLE registros ADD COLUMN term_sens_v TEXT`,
  `ALTER TABLE registros ADD COLUMN mangu_sens_v TEXT`,
  `ALTER TABLE registros ADD COLUMN term_mangu_aux TEXT`,
  `ALTER TABLE registros ADD COLUMN mangu_aux TEXT`,
  `ALTER TABLE registros ADD COLUMN tipo_bateria TEXT`,
  `ALTER TABLE registros ADD COLUMN tiene_potencial TEXT`,
  `ALTER TABLE registros ADD COLUMN alimentado_acometida TEXT`,
  `ALTER TABLE registros ADD COLUMN obs_potencial TEXT`,
  `ALTER TABLE registros ADD COLUMN num_fotos INTEGER`,
  `CREATE TABLE IF NOT EXISTS registros_fotos ( id INTEGER PRIMARY KEY AUTOINCREMENT, visita_num TEXT NOT NULL, orden INTEGER NOT NULL, r2_key TEXT NOT NULL, observacion TEXT, content_type TEXT, size INTEGER, created_at TEXT DEFAULT (datetime('now')), UNIQUE (visita_num, orden) )`,
  `CREATE INDEX IF NOT EXISTS idx_registros_fotos_visita ON registros_fotos (visita_num)`,
];

export const CUENTAS = [
  `CREATE TABLE IF NOT EXISTS configuracion ( clave TEXT PRIMARY KEY, valor TEXT NOT NULL )`,
  `CREATE TABLE IF NOT EXISTS usuarios ( id INTEGER PRIMARY KEY, usuario TEXT NOT NULL UNIQUE COLLATE NOCASE, nombre TEXT NOT NULL, hash_password TEXT NOT NULL, rol TEXT NOT NULL CHECK (rol IN ('admin', 'supervisor', 'tecnico')), activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)), creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL, solicitud_pendiente INTEGER NOT NULL DEFAULT 0 CHECK (solicitud_pendiente IN (0, 1)), correo TEXT COLLATE NOCASE, telefono TEXT, estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('pendiente', 'activa', 'inactiva', 'rechazada')), debe_cambiar_password INTEGER NOT NULL DEFAULT 0 CHECK (debe_cambiar_password IN (0, 1)), ultimo_ingreso_en TEXT )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_usuarios_correo ON usuarios(correo) WHERE correo IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS sesiones ( token_hash TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira_en TEXT NOT NULL, creado_en TEXT NOT NULL )`,
  `CREATE INDEX IF NOT EXISTS ix_sesiones_usuario ON sesiones(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS permisos (codigo TEXT PRIMARY KEY, modulo TEXT NOT NULL, nombre TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS roles (codigo TEXT PRIMARY KEY, nombre TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rol_permisos ( rol_codigo TEXT NOT NULL REFERENCES roles(codigo) ON DELETE CASCADE, permiso_codigo TEXT NOT NULL REFERENCES permisos(codigo) ON DELETE CASCADE, PRIMARY KEY (rol_codigo, permiso_codigo) )`,
  `CREATE TABLE IF NOT EXISTS usuario_roles ( usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, rol_codigo TEXT NOT NULL REFERENCES roles(codigo), PRIMARY KEY (usuario_id, rol_codigo) )`,
  `CREATE TABLE IF NOT EXISTS intentos_login ( clave TEXT PRIMARY KEY, fallos INTEGER NOT NULL, desde TEXT NOT NULL, bloqueado_hasta TEXT )`,
  `CREATE TABLE IF NOT EXISTS auditoria ( id INTEGER PRIMARY KEY, usuario_id INTEGER REFERENCES usuarios(id), accion TEXT NOT NULL, entidad TEXT NOT NULL, entidad_id INTEGER, antes TEXT, despues TEXT, creado_en TEXT NOT NULL )`,
  `CREATE INDEX IF NOT EXISTS ix_auditoria_entidad ON auditoria(entidad, entidad_id)`,
  `CREATE INDEX IF NOT EXISTS ix_auditoria_fecha ON auditoria(creado_en)`,
];

export const VISITAS_REGISTRO = [
  `CREATE TABLE IF NOT EXISTS visitas_registro ( registro_id INTEGER PRIMARY KEY REFERENCES registros(id), estado TEXT NOT NULL DEFAULT 'registrada' CHECK (estado IN ('registrada')), registrado_por INTEGER REFERENCES usuarios(id), registrado_en TEXT, capturado_en TEXT, firma_img TEXT )`,
  `CREATE INDEX IF NOT EXISTS ix_visitas_registro_por ON visitas_registro(registrado_por, registrado_en)`,
  `ALTER TABLE registros_fotos ADD COLUMN subido_por INTEGER REFERENCES usuarios(id)`,
  `ALTER TABLE materiales ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))`,
  `ALTER TABLE tipos ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))`,
  `ALTER TABLE marcas ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))`,
];

export const CARGO_USUARIO = [`ALTER TABLE usuarios ADD COLUMN cargo TEXT`];

export const ROLES_POR_MODULO = [
  `INSERT OR IGNORE INTO roles (codigo, nombre) VALUES ('utcd_restauradores_supervisor', 'Supervisor'), ('utcd_restauradores_admin_usuarios', 'Administrador de usuarios'), ('utcd_restauradores_admin_catalogos', 'Administrador de catálogos')`,
  `INSERT OR IGNORE INTO usuario_roles (usuario_id, rol_codigo) SELECT usuario_id, 'utcd_restauradores_supervisor' FROM usuario_roles WHERE rol_codigo = 'utcd_restauradores_administrador'`,
  `INSERT OR IGNORE INTO usuario_roles (usuario_id, rol_codigo) SELECT usuario_id, 'utcd_restauradores_admin_usuarios' FROM usuario_roles WHERE rol_codigo = 'utcd_restauradores_administrador'`,
  `INSERT OR IGNORE INTO usuario_roles (usuario_id, rol_codigo) SELECT usuario_id, 'utcd_restauradores_admin_catalogos' FROM usuario_roles WHERE rol_codigo = 'utcd_restauradores_administrador'`,
  `DELETE FROM usuario_roles WHERE rol_codigo = 'utcd_restauradores_administrador'`,
  `DELETE FROM rol_permisos WHERE rol_codigo = 'utcd_restauradores_administrador'`,
  `DELETE FROM roles WHERE codigo = 'utcd_restauradores_administrador'`,
];

export const PERMISOS_USUARIO = [
  `CREATE TABLE IF NOT EXISTS usuario_permisos ( usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, permiso_codigo TEXT NOT NULL REFERENCES permisos(codigo) ON DELETE CASCADE, PRIMARY KEY (usuario_id, permiso_codigo) )`,
  `ALTER TABLE usuarios ADD COLUMN permisos_personalizados INTEGER NOT NULL DEFAULT 0 CHECK (permisos_personalizados IN (0, 1))`,
  `INSERT OR IGNORE INTO usuario_permisos (usuario_id, permiso_codigo) SELECT DISTINCT ur.usuario_id, rp.permiso_codigo FROM usuario_roles ur JOIN rol_permisos rp ON rp.rol_codigo = ur.rol_codigo`,
  `WITH plantilla (perfil, permiso) AS (VALUES ('tecnico', 'utcd_restauradores_visitas_registrar'), ('supervisor', 'utcd_restauradores_visitas_registrar'), ('supervisor', 'utcd_restauradores_visitas_consultar'), ('supervisor', 'utcd_restauradores_visitas_exportar'), ('admin', 'utcd_restauradores_visitas_registrar'), ('admin', 'utcd_restauradores_visitas_consultar'), ('admin', 'utcd_restauradores_visitas_exportar'), ('admin', 'utcd_restauradores_usuarios_gestionar'), ('admin', 'utcd_restauradores_catalogos_gestionar')) UPDATE usuarios SET permisos_personalizados = 1 WHERE EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = usuarios.id) AND (EXISTS (SELECT 1 FROM usuario_permisos up WHERE up.usuario_id = usuarios.id AND up.permiso_codigo NOT IN (SELECT permiso FROM plantilla WHERE perfil = usuarios.rol)) OR EXISTS (SELECT 1 FROM plantilla t WHERE t.perfil = usuarios.rol AND t.permiso NOT IN (SELECT up.permiso_codigo FROM usuario_permisos up WHERE up.usuario_id = usuarios.id)))`,
  `DELETE FROM usuario_permisos WHERE usuario_id IN (SELECT id FROM usuarios WHERE permisos_personalizados = 0)`,
  `INSERT OR IGNORE INTO roles (codigo, nombre) VALUES ('utcd_restauradores_tecnico', 'Técnico'), ('utcd_restauradores_supervisor', 'Supervisor'), ('utcd_restauradores_administrador', 'Administrador')`,
  `DELETE FROM usuario_roles`,
  `INSERT INTO usuario_roles (usuario_id, rol_codigo) SELECT id, CASE rol WHEN 'admin' THEN 'utcd_restauradores_administrador' WHEN 'supervisor' THEN 'utcd_restauradores_supervisor' ELSE 'utcd_restauradores_tecnico' END FROM usuarios`,
  `DELETE FROM rol_permisos WHERE rol_codigo IN ('utcd_restauradores_admin_usuarios', 'utcd_restauradores_admin_catalogos')`,
  `DELETE FROM roles WHERE codigo IN ('utcd_restauradores_admin_usuarios', 'utcd_restauradores_admin_catalogos')`,
];

export const CATALOGO_CARGOS = [
  `CREATE TABLE IF NOT EXISTS cargos ( id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)), actualizado_en TEXT )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_cargos_nombre_activo ON cargos (lower(nombre)) WHERE activo = 1`,
  `INSERT INTO cargos (nombre) VALUES ('Técnico SCADA'), ('Ingeniero de Campo'), ('Jefe de Cuadrilla'), ('Supervisor'), ('Auxiliar Técnico'), ('Contratista')`,
  `INSERT INTO cargos (nombre) SELECT DISTINCT cargo FROM usuarios WHERE cargo IS NOT NULL AND trim(cargo) <> '' AND lower(cargo) NOT IN (SELECT lower(nombre) FROM cargos)`,
  `ALTER TABLE usuarios ADD COLUMN cargo_id INTEGER REFERENCES cargos(id)`,
  `UPDATE usuarios SET cargo_id = (SELECT c.id FROM cargos c WHERE lower(c.nombre) = lower(usuarios.cargo)) WHERE cargo IS NOT NULL`,
  `ALTER TABLE usuarios DROP COLUMN cargo`,
];

export const ELIMINAR_INSPECCIONES = [
  `ALTER TABLE visitas_registro ADD COLUMN eliminada_en TEXT`,
  `ALTER TABLE visitas_registro ADD COLUMN eliminada_por INTEGER REFERENCES usuarios(id)`,
  `ALTER TABLE visitas_registro ADD COLUMN motivo_eliminacion TEXT`,
];

export const EQUIPO_INSPECCION = [
  `ALTER TABLE visitas_registro ADD COLUMN equipo TEXT NOT NULL DEFAULT 'restaurador'`,
  `CREATE INDEX IF NOT EXISTS ix_visitas_registro_equipo ON visitas_registro(equipo)`,
];

export const COPIA_FOTO = [
  `ALTER TABLE registros_fotos ADD COLUMN copia_r2_key TEXT`,
];

export const EVENTO_AUDITORIA = [
  `ALTER TABLE auditoria ADD COLUMN evento TEXT`,
];

export const IDEMPOTENCIA = [
  `CREATE TABLE IF NOT EXISTS idempotencia ( usuario_id INTEGER NOT NULL REFERENCES usuarios(id), clave TEXT NOT NULL, ruta TEXT NOT NULL, estado INTEGER NOT NULL, respuesta TEXT NOT NULL, creado_en TEXT NOT NULL, PRIMARY KEY (usuario_id, clave) )`,
];

export const EDITAR_INSPECCIONES = [
  `ALTER TABLE visitas_registro ADD COLUMN editado_en TEXT`,
  `ALTER TABLE visitas_registro ADD COLUMN editado_por INTEGER REFERENCES usuarios(id)`,
];

export const MARCA_EDICION = [
  `ALTER TABLE visitas_registro ADD COLUMN edicion_marca TEXT`,
];

export const ROLES_PROPIOS = [
  `ALTER TABLE roles ADD COLUMN descripcion TEXT`,
  `ALTER TABLE roles ADD COLUMN sistema INTEGER NOT NULL DEFAULT 0 CHECK (sistema IN (0, 1))`,
  `ALTER TABLE roles ADD COLUMN nivel INTEGER NOT NULL DEFAULT 1 CHECK (nivel IN (1, 2, 3))`,
  `ALTER TABLE roles ADD COLUMN eliminado_en TEXT`,
  `ALTER TABLE roles ADD COLUMN eliminado_por INTEGER REFERENCES usuarios(id)`,
  `ALTER TABLE roles ADD COLUMN motivo_eliminado TEXT`,
  `UPDATE roles SET sistema = 1, nivel = CASE codigo WHEN 'utcd_restauradores_administrador' THEN 3 WHEN 'utcd_restauradores_supervisor' THEN 2 ELSE 1 END WHERE codigo IN ('utcd_restauradores_tecnico', 'utcd_restauradores_supervisor', 'utcd_restauradores_administrador')`,
  `CREATE TABLE IF NOT EXISTS respaldo_usuario_permisos AS SELECT * FROM usuario_permisos`,
  `INSERT INTO roles (codigo, nombre, descripcion, sistema, nivel) SELECT 'utcd_restauradores_personalizado_' || id, 'Personalizado ' || usuario, 'Permisos que tenía a la medida al pasar a roles.', 0, CASE rol WHEN 'admin' THEN 3 WHEN 'supervisor' THEN 2 ELSE 1 END FROM usuarios WHERE permisos_personalizados = 1`,
  `INSERT INTO rol_permisos (rol_codigo, permiso_codigo) SELECT 'utcd_restauradores_personalizado_' || up.usuario_id, up.permiso_codigo FROM usuario_permisos up JOIN usuarios u ON u.id = up.usuario_id WHERE u.permisos_personalizados = 1`,
  `DELETE FROM usuario_roles WHERE usuario_id IN (SELECT id FROM usuarios WHERE permisos_personalizados = 1)`,
  `INSERT INTO usuario_roles (usuario_id, rol_codigo) SELECT id, 'utcd_restauradores_personalizado_' || id FROM usuarios WHERE permisos_personalizados = 1`,
  `UPDATE usuarios SET permisos_personalizados = 0 WHERE permisos_personalizados = 1`,
];

export const QUITAR_COLUMNAS_SIN_USO = [
  `ALTER TABLE registros DROP COLUMN reset_alarma`,
  `ALTER TABLE registros DROP COLUMN battery_test_med`,
  `ALTER TABLE registros DROP COLUMN c_apert_fase`,
  `ALTER TABLE registros DROP COLUMN c_apert_neutro`,
  `ALTER TABLE registros DROP COLUMN obs_responsable`,
  `ALTER TABLE registros DROP COLUMN tablero_marca`,
];

export const FECHA_REGISTRO_ANTERIOR = [
  `ALTER TABLE registros ADD COLUMN created_at TEXT`,
  `INSERT INTO visitas_registro (registro_id, registrado_en) SELECT r.id, CASE WHEN instr(r.created_at, 'T') > 0 THEN r.created_at ELSE replace(r.created_at, ' ', 'T') || '.000Z' END FROM registros r WHERE r.created_at IS NOT NULL AND r.created_at <> '' AND NOT EXISTS (SELECT 1 FROM visitas_registro v WHERE v.registro_id = r.id)`,
  `UPDATE visitas_registro SET registrado_en = (SELECT CASE WHEN instr(r.created_at, 'T') > 0 THEN r.created_at ELSE replace(r.created_at, ' ', 'T') || '.000Z' END FROM registros r WHERE r.id = visitas_registro.registro_id) WHERE registrado_en IS NULL AND EXISTS (SELECT 1 FROM registros r WHERE r.id = visitas_registro.registro_id AND r.created_at IS NOT NULL AND r.created_at <> '')`,
  `ALTER TABLE registros DROP COLUMN created_at`,
];

export const GRUPOS_MATERIAL = [
  `CREATE TABLE IF NOT EXISTS grupos_material ( id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)), actualizado_en TEXT )`,
  `INSERT OR IGNORE INTO grupos_material (codigo, nombre) VALUES ('baterias', 'Baterías')`,
  `ALTER TABLE materiales ADD COLUMN grupo_id INTEGER REFERENCES grupos_material(id)`,
  `UPDATE materiales SET grupo_id = (SELECT id FROM grupos_material WHERE codigo = 'baterias') WHERE upper(nombre) LIKE 'BATER%'`,
];

const existeTabla = (tabla: string) => async (env: Env) =>
  !!(await env.DB.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
  )
    .bind(tabla)
    .first());
const existeIndice = (indice: string) => async (env: Env) =>
  !!(await env.DB.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?",
  )
    .bind(indice)
    .first());
const existeRol = (codigo: string) => async (env: Env) =>
  !!(await env.DB.prepare('SELECT 1 FROM roles WHERE codigo = ?')
    .bind(codigo)
    .first());
const existeColumna = (tabla: string, columna: string) => async (env: Env) =>
  (
    await env.DB.prepare(`PRAGMA table_info(${tabla})`).all<{ name: string }>()
  ).results.some(c => c.name === columna);

export const CAMBIOS: Cambio[] = [
  {
    migracion: '0000_base.sql',
    sentencias: BASE,
    yaAplicado: existeTabla('registros'),
  },
  {
    migracion: '0001_registros_visita_num_unique.sql',
    sentencias: VISITA_UNICA,
    yaAplicado: existeIndice('idx_registros_visita_num'),
  },
  {
    migracion: '0002_campos_formulario_v2.sql',
    sentencias: CAMPOS_V2,
    yaAplicado: existeColumna('registros', 'num_fotos'),
  },
  {
    migracion: '0003_cuentas.sql',
    sentencias: CUENTAS,
    yaAplicado: existeTabla('usuarios'),
  },
  {
    migracion: '0004_visitas_registro.sql',
    sentencias: VISITAS_REGISTRO,
    yaAplicado: existeTabla('visitas_registro'),
  },
  {
    migracion: '0005_cargo_usuario.sql',
    sentencias: CARGO_USUARIO,
    // 0008 pasa el cargo al catálogo y quita la columna: si ya se aplicó, 0005 no debe volver a correr.
    yaAplicado: async env =>
      (await existeColumna('usuarios', 'cargo')(env)) ||
      (await existeTabla('cargos')(env)),
  },
  {
    migracion: '0006_roles_por_modulo.sql',
    sentencias: ROLES_POR_MODULO,
    // 0007 quita los roles por módulo: si ya se aplicó, 0006 no debe volver a correr.
    yaAplicado: async env =>
      (await existeRol('utcd_restauradores_admin_usuarios')(env)) ||
      (await existeColumna('usuarios', 'permisos_personalizados')(env)),
  },
  {
    migracion: '0007_permisos_usuario.sql',
    sentencias: PERMISOS_USUARIO,
    yaAplicado: existeColumna('usuarios', 'permisos_personalizados'),
  },
  {
    migracion: '0008_catalogo_cargos.sql',
    sentencias: CATALOGO_CARGOS,
    yaAplicado: existeTabla('cargos'),
  },
  {
    migracion: '0009_eliminar_inspecciones.sql',
    sentencias: ELIMINAR_INSPECCIONES,
    yaAplicado: existeColumna('visitas_registro', 'motivo_eliminacion'),
  },
  {
    migracion: '0010_equipo_inspeccion.sql',
    sentencias: EQUIPO_INSPECCION,
    yaAplicado: existeColumna('visitas_registro', 'equipo'),
  },
  {
    migracion: '0011_copia_foto.sql',
    sentencias: COPIA_FOTO,
    yaAplicado: existeColumna('registros_fotos', 'copia_r2_key'),
  },
  {
    migracion: '0012_evento_auditoria.sql',
    sentencias: EVENTO_AUDITORIA,
    yaAplicado: existeColumna('auditoria', 'evento'),
  },
  {
    migracion: '0013_idempotencia.sql',
    sentencias: IDEMPOTENCIA,
    yaAplicado: existeTabla('idempotencia'),
  },
  {
    migracion: '0014_editar_inspecciones.sql',
    sentencias: EDITAR_INSPECCIONES,
    yaAplicado: existeColumna('visitas_registro', 'editado_en'),
  },
  {
    migracion: '0015_marca_edicion.sql',
    sentencias: MARCA_EDICION,
    yaAplicado: existeColumna('visitas_registro', 'edicion_marca'),
  },
  {
    migracion: '0016_roles_propios.sql',
    sentencias: ROLES_PROPIOS,
    yaAplicado: existeColumna('roles', 'nivel'),
  },
  {
    migracion: '0017_quitar_columnas_sin_uso.sql',
    sentencias: QUITAR_COLUMNAS_SIN_USO,
    // Aplicada cuando ya no queda ninguna (una base que nunca las tuvo tampoco la necesita).
    yaAplicado: async env =>
      !(await existeColumna('registros', 'reset_alarma')(env)) &&
      !(await existeColumna('registros', 'tablero_marca')(env)),
  },
  {
    migracion: '0018_fecha_registro_anterior.sql',
    sentencias: FECHA_REGISTRO_ANTERIOR,
    // Solo las bases del sistema anterior tienen created_at.
    yaAplicado: async env =>
      !(await existeColumna('registros', 'created_at')(env)),
  },
  {
    migracion: '0019_grupos_material.sql',
    sentencias: GRUPOS_MATERIAL,
    yaAplicado: existeColumna('materiales', 'grupo_id'),
  },
];

export let listo = false;

/** Solo para pruebas: cada prueba usa una base nueva que hay que preparar de nuevo. */
export function reiniciarEsquemaParaPruebas() {
  listo = false;
}

/**
 * Cada solicitud hace su propia verificación hasta que una termina bien. No se comparte una promesa
 * en curso entre solicitudes: en Workers, si la solicitud que la inició se cancela, esa promesa no
 * termina nunca y todas las demás quedarían esperando. Aplicar dos veces a la vez es seguro: cada
 * migración va en una transacción y la segunda falla sin cambiar nada.
 */
export async function asegurarEsquema(env: Env): Promise<void> {
  if (listo) return;
  if (await alDia(env)) {
    listo = true;
    return;
  }
  await aplicar(env);
  await sembrarPermisos(env);
  listo = true;
}

/**
 * Huella de los permisos y roles de shared/permisos.ts: cambia cuando cambian, y entonces se vuelven a
 * sembrar. Se guarda en `configuracion` al sembrar.
 */
const HUELLA_PERMISOS = (() => {
  const texto = JSON.stringify({ MODULOS, ROLES_SISTEMA });
  let h = 5381;
  for (let i = 0; i < texto.length; i++)
    h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${texto.length}`;
})();

/**
 * Camino rápido del arranque (el primer pedido después de un rato sin uso): en una sola ida a la base se
 * comprueba que todas las migraciones estén anotadas, que los permisos sembrados sean los de esta
 * versión y que no haya cuentas sin rol. Si algo falta (o la base es nueva), se hace el camino completo.
 */
async function alDia(env: Env): Promise<boolean> {
  try {
    const [migraciones, huella, sinRoles] = await env.DB.batch<{
      name?: string;
      valor?: string;
      n?: number;
    }>([
      env.DB.prepare('SELECT name FROM d1_migrations'),
      env.DB.prepare(
        "SELECT valor FROM configuracion WHERE clave = 'permisos_sembrados'",
      ),
      env.DB.prepare(
        'SELECT COUNT(*) AS n FROM usuarios u WHERE NOT EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = u.id)',
      ),
    ]);
    const anotadas = new Set(migraciones!.results.map(m => m.name));
    return (
      CAMBIOS.every(c => anotadas.has(c.migracion)) &&
      huella!.results[0]?.valor === HUELLA_PERMISOS &&
      sinRoles!.results[0]?.n === 0
    );
  } catch {
    return false; // p. ej. base nueva sin tablas
  }
}

/**
 * Equivale a `migration-seed --scope permisos` del marco de TI: deja en la base los módulos, permisos
 * y roles tal como están en shared/permisos.ts (idempotente). A los usuarios que aún no tienen rol
 * en usuario_roles se les asigna el de su perfil.
 */
export async function sembrarPermisos(env: Env) {
  const db = env.DB;
  // Cuentas sin rol (p. ej. creadas desde la consola de D1): reciben el de su perfil.
  const sinRoles = (
    await db
      .prepare(
        'SELECT id, rol FROM usuarios u WHERE NOT EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = u.id)',
      )
      .all<{ id: number; rol: Rol }>()
  ).results;
  const codigos = TODOS_LOS_PERMISOS;
  const roles = ROLES_SISTEMA.map(r => r.codigo);
  await db.batch([
    ...MODULOS.flatMap(m =>
      m.permisos.map(p =>
        db
          .prepare(
            'INSERT INTO permisos (codigo, modulo, nombre) VALUES (?,?,?) ON CONFLICT(codigo) DO UPDATE SET modulo = excluded.modulo, nombre = excluded.nombre',
          )
          .bind(p.codigo, m.codigo, p.nombre),
      ),
    ),
    db
      .prepare(
        `DELETE FROM permisos WHERE codigo NOT IN (${codigos.map(() => '?').join(',')})`,
      )
      .bind(...codigos),
    ...ROLES_SISTEMA.map(r =>
      db
        .prepare(
          `INSERT INTO roles (codigo, nombre, descripcion, sistema, nivel) VALUES (?,?,?,1,?)
           ON CONFLICT(codigo) DO UPDATE SET nombre = excluded.nombre, descripcion = excluded.descripcion, sistema = 1, nivel = excluded.nivel`,
        )
        .bind(r.codigo, r.nombre, r.descripcion, r.nivel),
    ),
    db
      .prepare(
        `DELETE FROM rol_permisos WHERE rol_codigo IN (${roles.map(() => '?').join(',')})`,
      )
      .bind(...roles),
    ...ROLES_SISTEMA.flatMap(r =>
      r.permisos.map(p =>
        db
          .prepare(
            'INSERT INTO rol_permisos (rol_codigo, permiso_codigo) VALUES (?,?)',
          )
          .bind(r.codigo, p),
      ),
    ),
    ...sinRoles.map(u =>
      db
        .prepare(
          'INSERT OR IGNORE INTO usuario_roles (usuario_id, rol_codigo) VALUES (?,?)',
        )
        .bind(u.id, rolDePerfil(u.rol)),
    ),
    db
      .prepare(
        "INSERT INTO configuracion (clave, valor) VALUES ('permisos_sembrados', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
      )
      .bind(HUELLA_PERMISOS),
  ]);
}

/**
 * Quita los «ALTER TABLE … ADD COLUMN» cuya columna ya existe (una base de producción que alguien
 * ajustó a mano, o un intento anterior): así una migración no falla por una columna repetida.
 */
async function pendientes(env: Env, sentencias: string[]) {
  const quedan: string[] = [];
  for (const sql of sentencias) {
    const m = /^ALTER TABLE (\w+) ADD COLUMN (\w+)/i.exec(sql.trim());
    if (m && (await existeColumna(m[1]!, m[2]!)(env))) continue;
    quedan.push(sql);
  }
  return quedan;
}

export async function aplicar(env: Env) {
  for (const c of CAMBIOS) {
    // Una migración ya aplicada (p. ej. 0000 a 0002, anteriores a esta versión) también se anota: así el
    // arranque rápido (alDia) puede confirmar con una sola consulta que no falta ninguna.
    if (!(await c.yaAplicado(env)))
      try {
        const sentencias = await pendientes(env, c.sentencias);
        if (sentencias.length)
          await env.DB.batch(sentencias.map(sql => env.DB.prepare(sql)));
      } catch (e) {
        // Otra instancia pudo aplicarla al mismo tiempo: si ya quedó aplicada, se sigue.
        if (!(await c.yaAplicado(env))) throw e;
      }
    await env.DB.batch([
      env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)',
      ),
      env.DB.prepare(
        'INSERT OR IGNORE INTO d1_migrations (name) VALUES (?)',
      ).bind(c.migracion),
    ]);
  }
}
