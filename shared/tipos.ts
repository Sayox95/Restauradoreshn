import type { Cambio } from './edicion';
import type { Equipo, EstadoVisita, Rol } from './constantes';
import type { Visita } from './visitas';

export interface UsuarioSesion {
  id: number;
  usuario: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  /** Ingresó con una contraseña temporal: debe cambiarla antes de usar la app. */
  debe_cambiar_password: boolean;
  /**
   * Nivel de la cuenta como perfil (el mayor de sus roles): ordena el personal de la inspección. El
   * acceso se decide solo por `permisos`.
   */
  rol: Rol;
  /** Nombres de sus roles (para mostrarlos en Mi cuenta). */
  roles: string[];
  /** Nombre del cargo (catálogo de cargos): pasa al personal de la inspección. */
  cargo: string | null;
  /** Códigos utcd_restauradores_<modulo>_<accion>: la suma de sus roles (como los claims del SSO). */
  permisos: string[];
}

/** Rol vigente (Administración → Roles): del sistema o propio, con sus permisos y en cuántas cuentas está. */
export interface RolDetalle {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  /** Del sistema: viene del código y no se edita ni se elimina. */
  sistema: boolean;
  /** Nivel para el personal de la inspección (1 técnico, 2 supervisor, 3 administrador). */
  nivel: number;
  permisos: string[];
  cuentas_activas: number;
  cuentas: number;
}

/** Lista con la forma paginada de TI (lineamientos §8). */
export interface Pagina<T> {
  data: T[];
  currentPage: number;
  /** Cantidad de páginas. */
  pageCount: number;
  pageSize: number;
  /** Total de registros que cumplen los filtros. */
  rowCount: number;
}

// ── Catálogos de la hoja de visita ─────────────────────────────────────────────────────────
export interface Restaurador {
  id: number;
  energis: string;
  zona: string | null;
  sector: string | null;
  subestacion: string | null;
  ubicacion: string | null;
  circuito: string | null;
  latitud: number | null;
  longitud: number | null;
  activo: boolean;
}
export interface Material {
  id: number;
  codigo: string;
  nombre: string;
  unidad: string | null;
  stock: number | null;
  /** Grupo: en la administración, su nombre; en el formulario, su código (p. ej. «baterias»). */
  grupo_id?: number | null;
  grupo: string | null;
  activo: boolean;
}
/** Grupo de materiales (catálogo con código; «baterias» alimenta «Cambio de baterías»). */
export interface GrupoMaterial {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}
/** Cuenta que se puede agregar al personal de una inspección (mismo nivel o menor). */
export interface Persona {
  id: number;
  nombre: string;
  cargo: string | null;
}
/** Cargo del catálogo (se asigna a cada cuenta). */
export interface Cargo {
  id: number;
  nombre: string;
  activo: boolean;
}
export interface TipoRestaurador {
  id: number;
  elemento: string | null;
  tipo: string;
  activo: boolean;
}
export interface Marca {
  id: number;
  elemento: string;
  marca: string;
  modelo: string | null;
  tipo_control: string | null;
  activo: boolean;
}
export interface CampoTablero {
  id: number;
  marca: string;
  campo: string;
  orden: number;
  activo: boolean;
}

/** Todo lo que necesita el formulario para llenarse (también se guarda para usarlo sin conexión). */
export interface CatalogosVisita {
  restauradores: Restaurador[];
  materiales: Material[];
  personal: Persona[];
  tipos: string[];
  /** Marcas de restaurador con sus modelos y controles. */
  marcas: { marca: string; modelos: string[]; controles: string[] }[];
  /** Marcas de módem con su elemento (tipo sugerido) y modelos. */
  modems: { marca: string; elemento: string; modelos: string[] }[];
  /** Campos del tablero de control por marca, en orden. */
  tableros: { marca: string; campos: string[] }[];
  actualizado_en: string;
}

// ── Visitas ────────────────────────────────────────────────────────────────────────────────
export interface FotoVisita {
  orden: number;
  observacion: string | null;
  content_type: string;
  size: number;
  /** Cambia al reemplazar la foto (para no mostrar la anterior desde la caché). */
  v: string;
  /** Hay copia reducida para mostrar en pantalla (E2); si no, la app la genera del original. */
  copia: boolean;
  /** Ya llegó el original (si no, solo su copia: el original sigue en el teléfono del técnico). */
  original: boolean;
}

export interface VisitaResumen {
  id: number;
  visita_num: string;
  /** Equipo inspeccionado (EQUIPOS). */
  equipo: Equipo;
  fecha_visita: string | null;
  tipo_visita: string | null;
  codigo_energis: string | null;
  circuito: string | null;
  ubicacion: string | null;
  zona: string | null;
  marca_reconectador: string | null;
  estado: EstadoVisita;
  registrado_por: string | null;
  registrado_en: string | null;
  num_fotos: number;
  tiene_pdf: boolean;
}

export interface VisitaDetalle extends VisitaResumen {
  datos: Visita;
  fotos: FotoVisita[];
  /** Última edición (permiso Editar), si la hubo. */
  editado_en: string | null;
  editado_por: string | null;
  /** Cuántas ediciones tiene (el historial se pide aparte, al abrirlo). */
  ediciones: number;
  /**
   * Versión de lo guardado: se envía al editar y el servidor la compara, para no pisar los cambios de
   * otra persona que editó mientras tanto.
   */
  version: string;
}

/** Una edición en el historial de la inspección (lo mismo que se vio al confirmarla). */
export interface EdicionVisita {
  fecha: string;
  usuario: string | null;
  motivo: string;
  cambios: Cambio[];
}
