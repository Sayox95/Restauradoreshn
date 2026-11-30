import type { EstadoCuenta, Rol } from '../../../shared/constantes';
import { PermisosUsuarios } from '../../../shared/permisos';
import type { Ctx } from '../../plumbing/contexto';
import { ApiError, noEncontrado } from '../../plumbing/http';
import { sqlTienePermiso } from '../../plumbing/sesion';

export interface FilaUsuario {
  id: number;
  usuario: string;
  correo: string | null;
  nombre: string;
  telefono: string | null;
  rol: Rol;
  cargo_id: number | null;
  /** Nombre del cargo (catálogo). */
  cargo: string | null;
  estado: EstadoCuenta;
  debe_cambiar_password: number;
  creado_en: string;
  ultimo_ingreso_en: string | null;
}

export const COLUMNAS = `id, usuario, correo, nombre, telefono, rol, cargo_id, (SELECT c.nombre FROM cargos c WHERE c.id = usuarios.cargo_id) AS cargo, estado,
  debe_cambiar_password, creado_en, ultimo_ingreso_en`;

/** El cargo elegido debe estar activo en el catálogo (o ser el que la cuenta ya tiene). */
export async function validarCargo(
  ctx: Ctx,
  cargoId: number | null | undefined,
  actual: number | null = null,
) {
  if (!cargoId || cargoId === actual) return;
  const c = await ctx.env.DB.prepare(
    'SELECT 1 FROM cargos WHERE id = ? AND activo = 1',
  )
    .bind(cargoId)
    .first();
  if (!c)
    throw new ApiError(422, 'El cargo elegido no existe o está desactivado.');
}

/** Cargos activos para elegir en la cuenta. */
export async function listarCargos(ctx: Ctx) {
  const { results } = await ctx.env.DB.prepare(
    'SELECT id, nombre FROM cargos WHERE activo = 1 ORDER BY nombre',
  ).all<{ id: number; nombre: string }>();
  return results;
}

export async function cargarUsuario(ctx: Ctx, id: number) {
  const u = await ctx.env.DB.prepare(
    `SELECT ${COLUMNAS} FROM usuarios WHERE id = ?`,
  )
    .bind(id)
    .first<FilaUsuario>();
  if (!u) throw noEncontrado('El usuario');
  return u;
}

/** Columnas de compatibilidad que acompañan al estado. */
export const columnasEstado = (estado: EstadoCuenta) => ({
  activo: estado === 'activa' ? 1 : 0,
  solicitud_pendiente: estado === 'pendiente' ? 1 : 0,
});

export function sentenciaEstado(ctx: Ctx, id: number, estado: EstadoCuenta) {
  const c = columnasEstado(estado);
  return ctx.env.DB.prepare(
    'UPDATE usuarios SET estado = ?, activo = ?, solicitud_pendiente = ?, actualizado_en = ? WHERE id = ?',
  ).bind(estado, c.activo, c.solicitud_pendiente, ctx.ahora, id);
}

/**
 * Nivel de la cuenta como perfil (el mayor de sus roles), guardado en `usuarios.rol`: ordena el personal
 * de la inspección. Se recalcula al cambiar sus roles o el nivel de uno de ellos.
 */
export const SQL_NIVEL_CUENTA = `CASE (SELECT MAX(r.nivel) FROM usuario_roles ur JOIN roles r ON r.codigo = ur.rol_codigo WHERE ur.usuario_id = usuarios.id)
  WHEN 3 THEN 'admin' WHEN 2 THEN 'supervisor' ELSE 'tecnico' END`;

/** Los roles elegidos existen y no están eliminados. */
export async function validarRoles(ctx: Ctx, roles: string[]) {
  const { results } = await ctx.env.DB.prepare(
    `SELECT codigo FROM roles WHERE eliminado_en IS NULL AND codigo IN (${roles.map(() => '?').join(',')})`,
  )
    .bind(...roles)
    .all<{ codigo: string }>();
  if (results.length !== roles.length)
    throw new ApiError(422, 'Uno de los roles elegidos no existe.');
}

/** Permisos que suman unos roles (ordenados, para el historial y las protecciones). */
export async function permisosDeRoles(ctx: Ctx, roles: string[]) {
  if (!roles.length) return [];
  const { results } = await ctx.env.DB.prepare(
    `SELECT DISTINCT permiso_codigo FROM rol_permisos WHERE rol_codigo IN (${roles.map(() => '?').join(',')}) ORDER BY 1`,
  )
    .bind(...roles)
    .all<{ permiso_codigo: string }>();
  return results.map(r => r.permiso_codigo);
}

/** Roles actuales de una cuenta (ordenados). */
export async function rolesActuales(ctx: Ctx, id: number) {
  const { results } = await ctx.env.DB.prepare(
    'SELECT rol_codigo FROM usuario_roles WHERE usuario_id = ? ORDER BY 1',
  )
    .bind(id)
    .all<{ rol_codigo: string }>();
  return results.map(r => r.rol_codigo);
}

/** Guarda los roles de la cuenta y su nivel (el mayor de sus roles). */
export function sentenciasRoles(ctx: Ctx, id: number, roles: string[]) {
  const db = ctx.env.DB;
  return [
    db.prepare('DELETE FROM usuario_roles WHERE usuario_id = ?').bind(id),
    ...roles.map(r =>
      db
        .prepare(
          'INSERT INTO usuario_roles (usuario_id, rol_codigo) VALUES (?,?)',
        )
        .bind(id, r),
    ),
    db
      .prepare(`UPDATE usuarios SET rol = ${SQL_NIVEL_CUENTA} WHERE id = ?`)
      .bind(id),
  ];
}

/**
 * Protecciones del acceso: nadie se deja a sí mismo sin gestionar usuarios ni desactiva su cuenta, y
 * siempre queda al menos una cuenta activa que gestione usuarios (nadie queda fuera de la administración).
 * `permisos` son los que tendrá la cuenta después del cambio.
 */
export async function protegerAcceso(
  ctx: Ctx,
  id: number,
  cambio: { permisos?: string[]; desactivar?: boolean },
) {
  if (id === ctx.usuario.id && cambio.desactivar)
    throw new ApiError(422, 'No puede desactivar su propia cuenta.');
  const pierdeGestion =
    cambio.desactivar ||
    (cambio.permisos && !cambio.permisos.includes(PermisosUsuarios.Gestionar));
  if (!pierdeGestion) return;
  if (id === ctx.usuario.id)
    throw new ApiError(
      422,
      'No puede quitarse a sí mismo el acceso a la gestión de usuarios.',
    );
  const otros = await ctx.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM usuarios u WHERE u.id <> ? AND u.estado = 'activa' AND ${sqlTienePermiso(PermisosUsuarios.Gestionar)}`,
  )
    .bind(id)
    .first<{ n: number }>();
  if (!otros?.n)
    throw new ApiError(
      422,
      'Debe quedar al menos una cuenta activa que gestione usuarios.',
    );
}
