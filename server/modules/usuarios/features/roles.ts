/**
 * Roles (lineamientos §6 y §22): los del sistema vienen de shared/permisos.ts y no se editan; los propios
 * los crea el administrador y se crearán igual en el SSO al migrar (mismo código). Todo con el permiso de
 * gestionar usuarios.
 */
import type { z } from 'zod';
import type { rolEsquema } from '../../../../shared/esquemas';
import {
  PermisosUsuarios,
  codigoRolDeNombre,
} from '../../../../shared/permisos';
import type { RolDetalle } from '../../../../shared/tipos';
import {
  type Ctx,
  detallarAviso,
  sentenciaAuditoria,
} from '../../../plumbing/contexto';
import { eventoDe } from '../../../plumbing/eventos';
import { ApiError, noEncontrado } from '../../../plumbing/http';
import { sqlTienePermiso } from '../../../plumbing/sesion';
import { SQL_NIVEL_CUENTA } from '../comun';

type DatosRol = z.output<typeof rolEsquema>;

interface FilaRol {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  sistema: number;
  nivel: number;
  permisos: string;
  cuentas_activas: number;
  cuentas: number;
}

const SELECT_ROL = `SELECT r.codigo, r.nombre, r.descripcion, r.sistema, r.nivel,
  COALESCE((SELECT json_group_array(rp.permiso_codigo) FROM rol_permisos rp WHERE rp.rol_codigo = r.codigo), '[]') AS permisos,
  (SELECT COUNT(*) FROM usuario_roles ur JOIN usuarios u ON u.id = ur.usuario_id WHERE ur.rol_codigo = r.codigo AND u.estado = 'activa') AS cuentas_activas,
  (SELECT COUNT(*) FROM usuario_roles ur WHERE ur.rol_codigo = r.codigo) AS cuentas
  FROM roles r WHERE r.eliminado_en IS NULL`;

const formato = (f: FilaRol): RolDetalle => ({
  codigo: f.codigo,
  nombre: f.nombre,
  descripcion: f.descripcion,
  sistema: !!f.sistema,
  nivel: f.nivel,
  permisos: (JSON.parse(f.permisos) as string[]).sort(),
  cuentas_activas: Number(f.cuentas_activas),
  cuentas: Number(f.cuentas),
});

/** Roles vigentes: primero los del sistema (por nivel), luego los propios por nombre. */
export async function listarRoles(ctx: Ctx) {
  const { results } = await ctx.env.DB.prepare(
    `${SELECT_ROL} ORDER BY r.sistema DESC, r.nivel, r.nombre`,
  ).all<FilaRol>();
  return results.map(formato);
}

async function cargarRol(ctx: Ctx, codigo: string) {
  const f = await ctx.env.DB.prepare(`${SELECT_ROL} AND r.codigo = ?`)
    .bind(codigo)
    .first<FilaRol>();
  if (!f) throw noEncontrado('El rol');
  return formato(f);
}

/** El nombre no lo usa otro rol vigente. */
async function nombreLibre(ctx: Ctx, nombre: string, excepto = '') {
  const otro = await ctx.env.DB.prepare(
    'SELECT 1 FROM roles WHERE eliminado_en IS NULL AND lower(nombre) = lower(?) AND codigo <> ?',
  )
    .bind(nombre, excepto)
    .first();
  if (otro) throw new ApiError(409, 'Ya existe un rol con ese nombre.');
}

/** Código único desde el nombre (`_2`, `_3`… si ya existe, también entre los eliminados). */
async function codigoNuevo(ctx: Ctx, nombre: string) {
  const base = codigoRolDeNombre(nombre);
  const { results } = await ctx.env.DB.prepare(
    "SELECT codigo FROM roles WHERE codigo = ? OR codigo LIKE ? ESCAPE '\\'",
  )
    .bind(base, `${base.replace(/_/g, '\\_')}\\_%`)
    .all<{ codigo: string }>();
  const usados = new Set(results.map(r => r.codigo));
  if (!usados.has(base)) return base;
  let n = 2;
  while (usados.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

function sentenciasPermisos(ctx: Ctx, codigo: string, permisos: string[]) {
  const db = ctx.env.DB;
  return [
    db.prepare('DELETE FROM rol_permisos WHERE rol_codigo = ?').bind(codigo),
    ...permisos.map(p =>
      db
        .prepare(
          'INSERT INTO rol_permisos (rol_codigo, permiso_codigo) VALUES (?,?)',
        )
        .bind(codigo, p),
    ),
  ];
}

/** Nivel de las cuentas que tienen el rol (si cambió el del rol). */
const sentenciaNiveles = (ctx: Ctx, codigo: string) =>
  ctx.env.DB.prepare(
    `UPDATE usuarios SET rol = ${SQL_NIVEL_CUENTA} WHERE id IN (SELECT usuario_id FROM usuario_roles WHERE rol_codigo = ?)`,
  ).bind(codigo);

/** Crea un rol propio. Su código sale del nombre y no cambia al renombrarlo. */
export async function crearRol(ctx: Ctx, d: DatosRol) {
  await nombreLibre(ctx, d.nombre);
  const codigo = await codigoNuevo(ctx, d.nombre);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      'INSERT INTO roles (codigo, nombre, descripcion, sistema, nivel) VALUES (?,?,?,0,?)',
    ).bind(codigo, d.nombre, d.descripcion, d.nivel),
    ...sentenciasPermisos(ctx, codigo, d.permisos),
    sentenciaAuditoria(
      ctx.env,
      ctx.usuario.id,
      'crear',
      'rol',
      null,
      null,
      { codigo, ...d },
      ctx.ahora,
    ),
  ]);
  detallarAviso(ctx, 'Rol creado', codigo);
  return cargarRol(ctx, codigo);
}

/**
 * ¿Quitarle al rol la gestión de usuarios deja a alguien sin ella? Nadie se la quita a sí mismo y
 * siempre queda al menos una cuenta activa que la tenga por otro rol.
 */
async function protegerGestion(ctx: Ctx, codigo: string, permisos: string[]) {
  if (permisos.includes(PermisosUsuarios.Gestionar)) return;
  const conOtro = (alias: string) =>
    `EXISTS (SELECT 1 FROM usuario_roles ur2 JOIN rol_permisos rp2 ON rp2.rol_codigo = ur2.rol_codigo
             WHERE ur2.usuario_id = ${alias}.id AND ur2.rol_codigo <> ? AND rp2.permiso_codigo = '${PermisosUsuarios.Gestionar}')`;
  const db = ctx.env.DB;
  const yo = await db
    .prepare(
      `SELECT 1 AS si FROM usuarios u WHERE u.id = ? AND EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = u.id AND ur.rol_codigo = ?) AND NOT ${conOtro('u')}`,
    )
    .bind(ctx.usuario.id, codigo, codigo)
    .first();
  if (yo)
    throw new ApiError(
      422,
      'No puede quitarse a sí mismo el acceso a la gestión de usuarios.',
    );
  const quedan = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM usuarios u WHERE u.estado = 'activa' AND ${sqlTienePermiso(PermisosUsuarios.Gestionar)}
         AND (NOT EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = u.id AND ur.rol_codigo = ?) OR ${conOtro('u')})`,
    )
    .bind(codigo, codigo)
    .first<{ n: number }>();
  if (!quedan?.n)
    throw new ApiError(
      422,
      'Debe quedar al menos una cuenta activa que gestione usuarios.',
    );
}

/** Nombre, para qué sirve, nivel y permisos de un rol propio; los del sistema no se editan. */
export async function editarRol(ctx: Ctx, codigo: string, d: DatosRol) {
  const r = await cargarRol(ctx, codigo);
  if (r.sistema) throw new ApiError(422, 'Rol del sistema: no se modifica.');
  await nombreLibre(ctx, d.nombre, codigo);
  await protegerGestion(ctx, codigo, d.permisos);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      'UPDATE roles SET nombre = ?, descripcion = ?, nivel = ? WHERE codigo = ?',
    ).bind(d.nombre, d.descripcion, d.nivel, codigo),
    ...sentenciasPermisos(ctx, codigo, d.permisos),
    sentenciaNiveles(ctx, codigo),
    sentenciaAuditoria(
      ctx.env,
      ctx.usuario.id,
      'editar',
      'rol',
      null,
      {
        codigo,
        nombre: r.nombre,
        descripcion: r.descripcion,
        nivel: r.nivel,
        permisos: r.permisos,
      },
      { codigo, ...d, permisos: [...d.permisos].sort() },
      ctx.ahora,
    ),
  ]);
  detallarAviso(ctx, 'Rol actualizado', codigo);
  return cargarRol(ctx, codigo);
}

/**
 * Elimina un rol propio sin borrarlo (quién, cuándo y motivo), solo si ninguna cuenta lo tiene. La
 * condición va en el mismo UPDATE: si alguien lo asignó en medio, no se elimina.
 */
export async function eliminarRol(ctx: Ctx, codigo: string, motivo: string) {
  const r = await cargarRol(ctx, codigo);
  if (r.sistema) throw new ApiError(422, 'Rol del sistema: no se elimina.');
  const [cambio] = await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      `UPDATE roles SET eliminado_en = ?, eliminado_por = ?, motivo_eliminado = ?
       WHERE codigo = ? AND eliminado_en IS NULL AND NOT EXISTS (SELECT 1 FROM usuario_roles WHERE rol_codigo = ?)`,
    ).bind(ctx.ahora, ctx.usuario.id, motivo, codigo, codigo),
    ctx.env.DB.prepare(
      `INSERT INTO auditoria (usuario_id, accion, evento, entidad, entidad_id, antes, despues, creado_en)
       SELECT ?, 'eliminar', ?, 'rol', NULL, ?, ?, ? WHERE EXISTS (SELECT 1 FROM roles WHERE codigo = ? AND eliminado_en = ?)`,
    ).bind(
      ctx.usuario.id,
      eventoDe('eliminar', 'rol'),
      JSON.stringify({ codigo, nombre: r.nombre }),
      JSON.stringify({ motivo }),
      ctx.ahora,
      codigo,
      ctx.ahora,
    ),
  ]);
  if (!cambio?.meta.changes)
    throw new ApiError(
      409,
      `En uso por ${r.cuentas} ${r.cuentas === 1 ? 'cuenta' : 'cuentas'}: quíteselo antes de eliminarlo.`,
    );
  detallarAviso(ctx, 'Rol eliminado', codigo);
  return { codigo };
}
