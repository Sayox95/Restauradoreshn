import type { z } from 'zod';
import type { usuarioEditarEsquema } from '../../../../shared/esquemas';
import { type Ctx, sentenciaAuditoria } from '../../../plumbing/contexto';
import {
  cargarUsuario,
  permisosDeRoles,
  protegerAcceso,
  rolesActuales,
  sentenciasRoles,
  validarCargo,
  validarRoles,
} from '../comun';
import { verificarDisponible } from './crear-usuario';

/**
 * Corrige los datos de una cuenta: nombre, correo, celular, cargo y roles. El usuario no cambia (es su
 * identidad en el historial); el estado y la contraseña tienen sus propias acciones. Si cambian los roles,
 * el historial guarda roles y permisos antes y después.
 */
export async function editarUsuario(
  ctx: Ctx,
  id: number,
  d: z.output<typeof usuarioEditarEsquema>,
) {
  const u = await cargarUsuario(ctx, id);
  const rolesAntes = await rolesActuales(ctx, id);
  const cambianRoles =
    !!d.roles && [...d.roles].sort().join() !== [...rolesAntes].sort().join();
  let permisosAntes: string[] | undefined;
  let permisosDespues: string[] | undefined;
  if (cambianRoles) {
    await validarRoles(ctx, d.roles!);
    [permisosAntes, permisosDespues] = await Promise.all([
      permisosDeRoles(ctx, rolesAntes),
      permisosDeRoles(ctx, d.roles!),
    ]);
    await protegerAcceso(ctx, id, { permisos: permisosDespues });
  }
  await validarCargo(ctx, d.cargo_id, u.cargo_id);
  if (d.correo && d.correo !== u.correo?.toLowerCase())
    await verificarDisponible(ctx, d.correo, null, id);
  const db = ctx.env.DB;
  const antes = {
    nombre: u.nombre,
    correo: u.correo,
    telefono: u.telefono,
    cargo_id: u.cargo_id,
    roles: cambianRoles ? rolesAntes : undefined,
    permisos: permisosAntes,
  };
  const despues = {
    nombre: d.nombre ?? u.nombre,
    correo: d.correo ?? u.correo,
    telefono: d.telefono,
    cargo_id: d.cargo_id === undefined ? u.cargo_id : d.cargo_id,
    roles: cambianRoles ? [...d.roles!].sort() : undefined,
    permisos: permisosDespues,
  };
  await db.batch([
    db
      .prepare(
        'UPDATE usuarios SET nombre = ?, correo = ?, telefono = ?, cargo_id = ?, actualizado_en = ? WHERE id = ?',
      )
      .bind(
        despues.nombre,
        despues.correo,
        despues.telefono,
        despues.cargo_id,
        ctx.ahora,
        id,
      ),
    ...(cambianRoles ? sentenciasRoles(ctx, id, d.roles!) : []),
    sentenciaAuditoria(
      ctx.env,
      ctx.usuario.id,
      'editar',
      'usuario',
      id,
      antes,
      despues,
      ctx.ahora,
    ),
  ]);
  return { id };
}
