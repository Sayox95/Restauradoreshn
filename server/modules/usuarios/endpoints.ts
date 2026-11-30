/** Endpoints del módulo Usuarios (ruta base /api/v1/usuarios). Cada uno declara su permiso. */
import { idParam, leerJson, listaCompleta } from '../../plumbing/http';
import { r, ruta } from '../../plumbing/router';
import {
  aprobarCuentaEsquema,
  eliminarRolEsquema,
  motivoEsquema,
  rolEsquema,
  usuarioCrearEsquema,
  usuarioEditarEsquema,
} from '../../../shared/esquemas';
import { PermisosUsuarios } from './permisos';
import { cerrarSesiones, restablecerPassword } from './features/acceso-cuenta';
import { listarUsuarios, verUsuario } from './features/consultar-usuarios';
import { listarCargos } from './comun';
import {
  crearRol,
  editarRol,
  eliminarRol,
  listarRoles,
} from './features/roles';
import { PATRON_ROL } from '../../../shared/permisos';
import { noEncontrado } from '../../plumbing/http';
import { crearUsuario } from './features/crear-usuario';
import { editarUsuario } from './features/editar-usuario';
import {
  activarCuenta,
  aprobarCuenta,
  desactivarCuenta,
  rechazarCuenta,
} from './features/estado-cuenta';

const G = [PermisosUsuarios.Gestionar];
// --- Consulta ---
ruta('GET', '/api/v1/usuarios', G, async ctx =>
  r(ctx, listaCompleta(await listarUsuarios(ctx))),
);
// Cargos activos para elegir en la cuenta (el catálogo lo administra Catálogos).
ruta('GET', '/api/v1/usuarios/cargos', G, async ctx =>
  r(ctx, listaCompleta(await listarCargos(ctx))),
);
// --- Roles (van antes de /:id) ---
const codigoRol = (c: string | undefined) => {
  if (!c || !PATRON_ROL.test(c)) throw noEncontrado('El rol');
  return c;
};
ruta('GET', '/api/v1/usuarios/roles', G, async ctx =>
  r(ctx, listaCompleta(await listarRoles(ctx))),
);
ruta(
  'POST',
  '/api/v1/usuarios/roles',
  G,
  async ctx =>
    r(ctx, await crearRol(ctx, await leerJson(ctx.req, rolEsquema)), 201),
  { idempotente: true },
);
ruta('PATCH', '/api/v1/usuarios/roles/:codigo', G, async ctx =>
  r(
    ctx,
    await editarRol(
      ctx,
      codigoRol(ctx.params.codigo),
      await leerJson(ctx.req, rolEsquema),
    ),
  ),
);
ruta('POST', '/api/v1/usuarios/roles/:codigo/eliminar', G, async ctx =>
  r(
    ctx,
    await eliminarRol(
      ctx,
      codigoRol(ctx.params.codigo),
      (await leerJson(ctx.req, eliminarRolEsquema)).motivo,
    ),
  ),
);
ruta('GET', '/api/v1/usuarios/:id', G, async ctx =>
  r(ctx, await verUsuario(ctx, idParam(ctx.params.id))),
);
// --- Alta y datos ---
ruta(
  'POST',
  '/api/v1/usuarios',
  G,
  async ctx =>
    r(
      ctx,
      await crearUsuario(ctx, await leerJson(ctx.req, usuarioCrearEsquema)),
      201,
    ),
  { idempotente: true },
);
ruta('PATCH', '/api/v1/usuarios/:id', G, async ctx =>
  r(
    ctx,
    await editarUsuario(
      ctx,
      idParam(ctx.params.id),
      await leerJson(ctx.req, usuarioEditarEsquema),
    ),
  ),
);
// --- Estado de la cuenta ---
ruta('POST', '/api/v1/usuarios/:id/aprobar', G, async ctx =>
  r(
    ctx,
    await aprobarCuenta(
      ctx,
      idParam(ctx.params.id),
      await leerJson(ctx.req, aprobarCuentaEsquema),
    ),
  ),
);
ruta('POST', '/api/v1/usuarios/:id/rechazar', G, async ctx =>
  r(
    ctx,
    await rechazarCuenta(
      ctx,
      idParam(ctx.params.id),
      (await leerJson(ctx.req, motivoEsquema)).motivo,
    ),
  ),
);
ruta('POST', '/api/v1/usuarios/:id/desactivar', G, async ctx =>
  r(
    ctx,
    await desactivarCuenta(
      ctx,
      idParam(ctx.params.id),
      (await leerJson(ctx.req, motivoEsquema)).motivo,
    ),
  ),
);
ruta('POST', '/api/v1/usuarios/:id/activar', G, async ctx =>
  r(ctx, await activarCuenta(ctx, idParam(ctx.params.id))),
);
// --- Acceso ---
ruta('POST', '/api/v1/usuarios/:id/restablecer-password', G, async ctx =>
  r(ctx, await restablecerPassword(ctx, idParam(ctx.params.id))),
);
ruta('POST', '/api/v1/usuarios/:id/cerrar-sesiones', G, async ctx =>
  r(ctx, await cerrarSesiones(ctx, idParam(ctx.params.id))),
);
