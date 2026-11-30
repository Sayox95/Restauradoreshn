/**
 * Permisos del sistema con la convención del SSO de TI: utcd_<sistema>_<modulo>_<accion>.
 * Es la única fuente de los códigos: el servidor (cada endpoint) y la app (menú, rutas, botones)
 * importan de aquí, así coinciden letra por letra. Al migrar al stack de TI se copian tal cual a
 * Permisos.cs, al seeder del SSO y a permisos.ts de cada módulo.
 *
 * Los roles solo agrupan permisos: el código nunca pregunta por un rol.
 */
import type { Rol } from './constantes';

export const SISTEMA = 'utcd_restauradores';

/**
 * Visitas de inspección. Registrar: llenar y guardar hojas de visita. Las visitas propias se ven sin
 * permiso adicional (rutas /mios); Consultar permite ver las de todos.
 */
export const PermisosVisitas = {
  Registrar: 'utcd_restauradores_visitas_registrar',
  Consultar: 'utcd_restauradores_visitas_consultar',
  Exportar: 'utcd_restauradores_visitas_exportar',
  /** Ocultar una inspección registrada (queda en la base con quién, cuándo y por qué). */
  Eliminar: 'utcd_restauradores_visitas_eliminar',
  /** Corregir una inspección registrada (con motivo; queda el antes y el después en el historial). */
  Editar: 'utcd_restauradores_visitas_editar',
} as const;

/** Usuarios y solicitudes de cuenta (al migrar lo reemplaza el SSO). */
export const PermisosUsuarios = {
  Gestionar: 'utcd_restauradores_usuarios_gestionar',
} as const;

/**
 * Catálogos de la hoja de inspección (restauradores, materiales, tipos, marcas, tableros) y zona
 * horaria. Al migrar los reemplaza el servicio de Parámetros.
 */
export const PermisosCatalogos = {
  Gestionar: 'utcd_restauradores_catalogos_gestionar',
} as const;

export type Permiso =
  | (typeof PermisosVisitas)[keyof typeof PermisosVisitas]
  | (typeof PermisosUsuarios)[keyof typeof PermisosUsuarios]
  | (typeof PermisosCatalogos)[keyof typeof PermisosCatalogos];

/** Módulos con sus permisos y nombres (lo que registraría el seeder del SSO). */
export const MODULOS: {
  codigo: string;
  nombre: string;
  permisos: { codigo: Permiso; nombre: string }[];
}[] = [
  {
    codigo: 'utcd_restauradores_visitas',
    nombre: 'Inspecciones',
    permisos: [
      { codigo: PermisosVisitas.Registrar, nombre: 'Registrar inspecciones' },
      {
        codigo: PermisosVisitas.Consultar,
        nombre: 'Consultar las inspecciones de todos',
      },
      {
        codigo: PermisosVisitas.Exportar,
        nombre: 'Exportar inspecciones a CSV',
      },
      { codigo: PermisosVisitas.Editar, nombre: 'Editar inspecciones' },
      { codigo: PermisosVisitas.Eliminar, nombre: 'Eliminar inspecciones' },
    ],
  },
  {
    codigo: 'utcd_restauradores_usuarios',
    nombre: 'Usuarios',
    permisos: [
      {
        codigo: PermisosUsuarios.Gestionar,
        nombre: 'Gestionar usuarios y solicitudes de cuenta',
      },
    ],
  },
  {
    codigo: 'utcd_restauradores_catalogos',
    nombre: 'Catálogos',
    permisos: [
      {
        codigo: PermisosCatalogos.Gestionar,
        nombre: 'Gestionar catálogos de la hoja de inspección y zona horaria',
      },
    ],
  },
];

export const TODOS_LOS_PERMISOS: Permiso[] = MODULOS.flatMap(m =>
  m.permisos.map(p => p.codigo),
);

/**
 * Roles del sistema (equivalen a los roles del SSO de TI). Una cuenta recibe uno o más roles y puede hacer
 * la suma de sus permisos; nunca permisos sueltos. Además de estos, el administrador puede crear roles
 * propios en Administración → Roles (se guardan en la base). `nivel` ordena las cuentas para armar el
 * personal de una inspección (se ofrecen las del mismo nivel o menor): la cuenta toma el mayor de sus
 * roles. Es un dato del rol, no una pregunta por el rol en el código.
 */
export interface RolSistema {
  codigo: string;
  nombre: string;
  /** Para qué sirve (se muestra al elegir roles). */
  descripcion: string;
  perfil: Rol;
  nivel: number;
  permisos: Permiso[];
}
export const ROLES_SISTEMA: RolSistema[] = [
  {
    codigo: 'utcd_restauradores_tecnico',
    nombre: 'Técnico',
    descripcion: 'Registra inspecciones y ve las suyas.',
    perfil: 'tecnico',
    nivel: 1,
    permisos: [PermisosVisitas.Registrar],
  },
  {
    codigo: 'utcd_restauradores_supervisor',
    nombre: 'Supervisor',
    descripcion: 'Registra inspecciones, consulta y exporta las de todos.',
    perfil: 'supervisor',
    nivel: 2,
    permisos: [
      PermisosVisitas.Registrar,
      PermisosVisitas.Consultar,
      PermisosVisitas.Exportar,
    ],
  },
  {
    codigo: 'utcd_restauradores_administrador',
    nombre: 'Administrador',
    descripcion: 'Todo el sistema: inspecciones, usuarios, roles y catálogos.',
    perfil: 'admin',
    nivel: 3,
    permisos: TODOS_LOS_PERMISOS,
  },
];

const rolSistema = (perfil: Rol) =>
  ROLES_SISTEMA.find(r => r.perfil === perfil)!;

/** Rol del sistema que corresponde a un perfil. */
export const rolDePerfil = (perfil: Rol) => rolSistema(perfil).codigo;

/** Nivel del perfil (técnico 1, supervisor 2, administrador 3). */
export const nivelDePerfil = (perfil: Rol) => rolSistema(perfil).nivel;

/** Permisos que trae un perfil del sistema. */
export const permisosDePerfil = (perfil: Rol): Permiso[] => [
  ...rolSistema(perfil).permisos,
];

/** Rol con el que se proponen las cuentas nuevas y las solicitudes. */
export const ROL_INICIAL = rolDePerfil('tecnico');

/** Prefijo de los códigos de rol (igual que en el SSO: `<sistema>_<nombre>`). */
export const PREFIJO_ROL = `${SISTEMA}_`;
export const PATRON_ROL = /^utcd_restauradores_[a-z0-9_]{1,60}$/;

/** Niveles para el personal de la inspección (la cuenta toma el mayor de sus roles). */
export const NIVELES = [
  { nivel: 1, nombre: 'Técnico', perfil: 'tecnico' },
  { nivel: 2, nombre: 'Supervisor', perfil: 'supervisor' },
  { nivel: 3, nombre: 'Administrador', perfil: 'admin' },
] as const satisfies readonly { nivel: number; nombre: string; perfil: Rol }[];

/**
 * Código de un rol propio a partir de su nombre: sin tildes, en minúscula y con guion bajo
 * («Jefe de zona» → `utcd_restauradores_jefe_de_zona`). No cambia al renombrar el rol.
 */
export const codigoRolDeNombre = (nombre: string) =>
  PREFIJO_ROL +
  (nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'rol');

/** ¿Tiene al menos uno de los permisos? (lista vacía = basta con iniciar sesión). */
export const tieneAcceso = (
  permisos: readonly string[],
  requeridos: readonly Permiso[],
) => requeridos.length === 0 || requeridos.some(p => permisos.includes(p));
