import type { Ctx } from '../../../plumbing/contexto';
import { COLUMNAS, type FilaUsuario, cargarUsuario } from '../comun';

/** Permisos (la suma de sus roles) y sus roles con nombre, del mayor nivel al menor. */
const PERMISOS = `COALESCE((SELECT json_group_array(DISTINCT rp.permiso_codigo) FROM usuario_roles ur JOIN rol_permisos rp ON rp.rol_codigo = ur.rol_codigo
                    WHERE ur.usuario_id = usuarios.id), '[]') AS permisos,
  COALESCE((SELECT json_group_array(json_object('codigo', r.codigo, 'nombre', r.nombre)) FROM
             (SELECT r.codigo, r.nombre FROM usuario_roles ur JOIN roles r ON r.codigo = ur.rol_codigo
              WHERE ur.usuario_id = usuarios.id ORDER BY r.nivel DESC, r.nombre) r), '[]') AS roles`;

type Fila = FilaUsuario & { permisos: string; roles: string };
const formato = (u: Fila) => ({
  ...u,
  debe_cambiar_password: !!u.debe_cambiar_password,
  permisos: (JSON.parse(u.permisos) as string[]).sort(),
  roles: JSON.parse(u.roles) as { codigo: string; nombre: string }[],
});

/** Todas las cuentas: primero las solicitudes pendientes, luego las activas. */
export async function listarUsuarios(ctx: Ctx) {
  const { results } = await ctx.env.DB.prepare(
    `SELECT ${COLUMNAS}, ${PERMISOS}
     FROM usuarios
     ORDER BY CASE estado WHEN 'pendiente' THEN 0 WHEN 'activa' THEN 1 WHEN 'inactiva' THEN 2 ELSE 3 END, nombre`,
  ).all<Fila>();
  return results.map(formato);
}

interface Evento {
  id: number;
  accion: string;
  antes: string | null;
  despues: string | null;
  creado_en: string;
  por: string | null;
}

/** Ficha de una cuenta: datos, sesiones abiertas, visitas registradas e historial de cambios. */
export async function verUsuario(ctx: Ctx, id: number) {
  await cargarUsuario(ctx, id);
  const db = ctx.env.DB;
  const [u, sesiones, reportes, historial] = await db.batch<
    Record<string, unknown>
  >([
    db
      .prepare(`SELECT ${COLUMNAS}, ${PERMISOS} FROM usuarios WHERE id = ?`)
      .bind(id),
    db
      .prepare(
        'SELECT COUNT(*) AS n FROM sesiones WHERE usuario_id = ? AND expira_en > ?',
      )
      .bind(id, ctx.ahora),
    db
      .prepare(
        'SELECT COUNT(*) AS n FROM visitas_registro WHERE registrado_por = ? AND eliminada_en IS NULL',
      )
      .bind(id),
    db
      .prepare(
        `SELECT a.id, a.accion, a.antes, a.despues, a.creado_en, p.nombre AS por
         FROM auditoria a LEFT JOIN usuarios p ON p.id = a.usuario_id
         WHERE a.entidad = 'usuario' AND a.entidad_id = ? ORDER BY a.creado_en DESC, a.id DESC LIMIT 50`,
      )
      .bind(id),
  ]);
  return {
    ...formato(u!.results[0] as unknown as Fila),
    sesiones_activas: Number(sesiones!.results[0]!.n),
    visitas_registradas: Number(reportes!.results[0]!.n),
    historial: (historial!.results as unknown as Evento[]).map(h => ({
      ...h,
      antes: h.antes ? JSON.parse(h.antes) : null,
      despues: h.despues ? JSON.parse(h.despues) : null,
    })),
  };
}
