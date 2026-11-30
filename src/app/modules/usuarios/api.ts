/** Llamadas HTTP del módulo Usuarios (ruta base /api/v1/usuarios). */
import type { EstadoCuenta, Rol } from '@shared/constantes';
import type { Pagina, RolDetalle } from '@shared/tipos';
import { get, patch, post } from '@common/http/api';
import { cabeceraIntento } from '@common/http/clave-intento';

const BASE = '/api/v1/usuarios';

export interface Usuario {
  id: number;
  usuario: string;
  correo: string | null;
  nombre: string;
  telefono: string | null;
  /** Nivel de la cuenta (el mayor de sus roles). */
  rol: Rol;
  /** Sus roles, del mayor nivel al menor. */
  roles: { codigo: string; nombre: string }[];
  /** La suma de los permisos de sus roles. */
  permisos: string[];
  cargo_id: number | null;
  /** Nombre del cargo (catálogo). */
  cargo: string | null;
  estado: EstadoCuenta;
  debe_cambiar_password: boolean;
  creado_en: string;
  ultimo_ingreso_en: string | null;
}

export interface EventoCuenta {
  id: number;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  creado_en: string;
  por: string | null;
}

export interface DetalleUsuario extends Usuario {
  sesiones_activas: number;
  visitas_registradas: number;
  historial: EventoCuenta[];
}

export interface DatosUsuario {
  correo: string;
  nombre: string;
  telefono: string | null;
  /** Códigos de sus roles (al menos uno). */
  roles: string[];
  cargo_id: number | null;
}

/** Lo que se guarda de un rol propio. */
export interface DatosRol {
  nombre: string;
  descripcion: string | null;
  nivel: number;
  permisos: string[];
}

export const listarUsuarios = () =>
  get<Pagina<Usuario>>(BASE).then(p => p.data);
/** Cargos activos del catálogo para elegir en la cuenta. */
export const listarCargos = () =>
  get<Pagina<{ id: number; nombre: string }>>(`${BASE}/cargos`).then(
    p => p.data,
  );
export const verUsuario = (id: number) => get<DetalleUsuario>(`${BASE}/${id}`);
/** Alta de una cuenta; `clave` evita crearla dos veces (Idempotency-Key). */
export const crearUsuario = (datos: DatosUsuario, clave: string) =>
  post<{ id: number; usuario: string; password_temporal: string }>(
    BASE,
    datos,
    cabeceraIntento(clave),
  );
/** Las cuentas antiguas pueden no tener correo: entonces no se envía. */
export const editarUsuario = (
  id: number,
  datos: Omit<DatosUsuario, 'correo'> & { correo?: string },
) => patch(`${BASE}/${id}`, datos);
export const aprobarCuenta = (id: number, datos: { roles: string[] }) =>
  post(`${BASE}/${id}/aprobar`, datos);

// --- Roles (Administración → Roles) ---
export const listarRoles = () =>
  get<Pagina<RolDetalle>>(`${BASE}/roles`).then(p => p.data);
/** Crea un rol propio; `clave` evita crearlo dos veces (Idempotency-Key). */
export const crearRol = (datos: DatosRol, clave: string) =>
  post<RolDetalle>(`${BASE}/roles`, datos, cabeceraIntento(clave));
export const editarRol = (codigo: string, datos: DatosRol) =>
  patch<RolDetalle>(`${BASE}/roles/${encodeURIComponent(codigo)}`, datos);
export const eliminarRol = (codigo: string, motivo: string) =>
  post(`${BASE}/roles/${encodeURIComponent(codigo)}/eliminar`, { motivo });
export const rechazarCuenta = (id: number, motivo?: string) =>
  post(`${BASE}/${id}/rechazar`, { motivo });
export const desactivarCuenta = (id: number, motivo?: string) =>
  post(`${BASE}/${id}/desactivar`, { motivo });
export const activarCuenta = (id: number) => post(`${BASE}/${id}/activar`);
export const restablecerPassword = (id: number) =>
  post<{ password_temporal: string }>(`${BASE}/${id}/restablecer-password`);
export const cerrarSesionesDe = (id: number) =>
  post<{ cerradas: number }>(`${BASE}/${id}/cerrar-sesiones`);
