import { z } from 'zod';
import {
  DOMINIO_CORREO,
  ELEMENTOS_MARCA,
  PATRON_USUARIO,
  usuarioDeCorreo,
} from './constantes';
import { PATRON_ROL, type Permiso, TODOS_LOS_PERMISOS } from './permisos';
import { visitaEsquema } from './visitas';

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform(v => (v ? v : null));

const numeroOpcional = (min: number, max: number) =>
  z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v, ctx) => {
      if (v === null || v === undefined || v === '') return null;
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: 'Número no válido' });
        return z.NEVER;
      }
      return n;
    });

export const loginEsquema = z.object({
  usuario: z.string().trim().min(1, 'Ingrese su usuario o correo').max(100),
  password: z.string().min(1, 'Ingrese su contraseña').max(200),
});

// ── Cuentas ──────────────────────────────────────────────────────────────────────────────────
/** Correo institucional del que sale el nombre de usuario (ver usuarioDeCorreo). */
const correoInstitucional = z
  .string()
  .trim()
  .toLowerCase()
  .max(100)
  .regex(
    new RegExp(`^[a-z0-9._%+-]+@${DOMINIO_CORREO.replace('.', '\\.')}$`),
    `Use su correo institucional @${DOMINIO_CORREO}`,
  )
  .refine(
    c => PATRON_USUARIO.test(usuarioDeCorreo(c)),
    'El usuario (lo que va antes de la @, o después del «+») debe tener al menos 3 letras o números, sin otros símbolos que punto o guion.',
  );

const nombrePersona = z
  .string()
  .trim()
  .min(3, 'Escriba el nombre completo')
  .max(100);
const telefono = z
  .string()
  .trim()
  .max(20)
  .refine(
    v => !v || /^[0-9+()\-\s]{7,20}$/.test(v),
    'Número de celular no válido',
  )
  .optional()
  .nullable()
  .transform(v => (v ? v : null));
/** Celular obligatorio: se pide al solicitar la cuenta y al crearla (después solo lo corrige un administrador). */
const telefonoObligatorio = z
  .string({ required_error: 'Ingrese su número de celular' })
  .trim()
  .min(1, 'Ingrese su número de celular')
  .regex(/^[0-9+()\-\s]{7,20}$/, 'Número de celular no válido');
/** Cargo de la cuenta: un cargo del catálogo (pasa al personal de la inspección); null = sin cargo. */
const cargo_id = z.number().int().positive().nullable().optional();
/** Permisos de un rol (marcados uno por uno en Administración → Roles). */
const permisos = z
  .array(
    z
      .string()
      .refine(
        p => (TODOS_LOS_PERMISOS as string[]).includes(p),
        'Permiso no válido.',
      ),
  )
  .max(100)
  .transform(l => [...new Set(l)] as Permiso[]);
/** Roles de una cuenta (al menos uno): la cuenta suma sus permisos. */
const roles = z
  .array(z.string().regex(PATRON_ROL, 'Rol no válido.'))
  .min(1, 'Elija al menos un rol.')
  .max(20)
  .transform(l => [...new Set(l)]);
const password = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(200);

/** Alta desde Administración: la contraseña la genera el sistema (temporal, se cambia al ingresar). */
export const usuarioCrearEsquema = z.object({
  correo: correoInstitucional,
  nombre: nombrePersona,
  telefono: telefonoObligatorio,
  roles,
  cargo_id: cargo_id.transform(v => v ?? null),
});

/** Datos de la cuenta que corrige un administrador (el estado y la contraseña tienen sus propias acciones). */
export const usuarioEditarEsquema = z.object({
  nombre: nombrePersona.optional(),
  correo: correoInstitucional.optional(),
  telefono,
  roles: roles.optional(),
  cargo_id,
});

/** Formulario de edición de una cuenta: las cuentas antiguas pueden no tener correo (vacío = no se envía). */
export const usuarioEditarFormEsquema = usuarioEditarEsquema.extend({
  correo: z.preprocess(
    v => (v === '' ? undefined : v),
    correoInstitucional.optional(),
  ),
});

export const aprobarCuentaEsquema = z.object({ roles });

/**
 * Rol propio (Administración → Roles): nombre, para qué sirve, nivel para el personal de la inspección
 * y permisos. El código sale del nombre al crearlo y no cambia.
 */
export const rolEsquema = z.object({
  nombre: z.string().trim().min(3, 'Escriba el nombre del rol').max(60),
  descripcion: textoOpcional(200),
  nivel: z.number().int().min(1).max(3),
  permisos: permisos.refine(l => l.length > 0, 'Marque al menos un permiso.'),
});

/** Eliminar un rol propio: el motivo es obligatorio (queda en el registro). */
export const eliminarRolEsquema = z.object({
  motivo: z.string().trim().min(1, 'Escriba el motivo').max(300),
});

export const motivoEsquema = z.object({ motivo: textoOpcional(300) });

/** Eliminar una inspección: el motivo es obligatorio (queda en el registro). */
export const eliminarVisitaEsquema = z.object({
  motivo: z.string().trim().min(1, 'Escriba el motivo').max(300),
});

/**
 * Edición de una inspección: los datos completos (la firma, el folio y la captura los conserva el
 * servidor), la observación de cada foto, el motivo y la versión que se editó.
 */
export const editarVisitaEsquema = z.object({
  datos: visitaEsquema,
  observaciones: z
    .array(
      z.object({
        orden: z.number().int().min(1).max(4),
        observacion: z
          .string()
          .trim()
          .max(500)
          .nullable()
          .transform(v => v || null),
      }),
    )
    .max(4)
    .default([]),
  motivo: z.string().trim().min(1, 'Escriba el motivo').max(300),
  version: z.string().max(40),
});

/** Solicitud de cuenta desde la pantalla de ingreso: solo correos del dominio institucional. */
export const registroEsquema = z.object({
  nombre: nombrePersona,
  correo: correoInstitucional,
  telefono: telefonoObligatorio,
  password,
});

export const cambiarPasswordEsquema = z
  .object({
    actual: z.string().min(1, 'Escriba su contraseña actual').max(200),
    nueva: password,
  })
  .refine(d => d.actual !== d.nueva, {
    message: 'La nueva contraseña debe ser distinta de la actual.',
    path: ['nueva'],
  });

/** Formulario de cambio de contraseña: el del servidor más «repita la nueva» (solo en la pantalla). */
export const cambiarPasswordFormEsquema = z
  .object({
    actual: z.string().min(1, 'Escriba su contraseña actual').max(200),
    nueva: password,
    confirmar: z.string(),
  })
  .refine(d => d.nueva === d.confirmar, {
    message: 'Las contraseñas no coinciden.',
    path: ['confirmar'],
  })
  .refine(d => d.actual !== d.nueva, {
    message: 'La nueva contraseña debe ser distinta de la actual.',
    path: ['nueva'],
  });

/** Formulario de solicitud de cuenta: el del servidor más «repita la contraseña». */
export const registroFormEsquema = registroEsquema
  .extend({ confirmar: z.string() })
  .refine(d => d.password === d.confirmar, {
    message: 'Las contraseñas no coinciden.',
    path: ['confirmar'],
  });

export const configuracionEsquema = z.object({
  zona_horaria: z.string().refine(tz => {
    try {
      new Intl.DateTimeFormat('es', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Zona horaria inválida'),
});

// ── Catálogos de la hoja de visita (se desactivan, no se borran) ────────────────────────────
const activo = z.boolean().optional();
const obligatorio = (nombre: string, max = 120) =>
  z.string().trim().min(1, `Ingrese ${nombre}`).max(max);

export const restauradorEsquema = z.object({
  energis: obligatorio('el código Energis', 40),
  zona: textoOpcional(80),
  sector: textoOpcional(80),
  subestacion: textoOpcional(80),
  ubicacion: textoOpcional(200),
  circuito: textoOpcional(80),
  latitud: numeroOpcional(-90, 90),
  longitud: numeroOpcional(-180, 180),
  activo,
});

export const materialCatalogoEsquema = z.object({
  codigo: obligatorio('el código', 40),
  nombre: obligatorio('el nombre', 200),
  unidad: textoOpcional(20),
  stock: numeroOpcional(0, 1e9),
  /** Grupo del material (catálogo de grupos); vacío = sin grupo. */
  grupo_id: z.preprocess(
    v => (v === '' || v === undefined ? null : Number(v)),
    z.number().int().positive().nullable(),
  ),
  activo,
});

/** Grupo de materiales: el código sale del nombre al crearlo y no cambia. */
export const grupoMaterialEsquema = z.object({
  nombre: obligatorio('el nombre', 60),
  activo,
});

export const tipoCatalogoEsquema = z.object({
  elemento: textoOpcional(60),
  tipo: obligatorio('el tipo', 60),
  activo,
});

export const cargoCatalogoEsquema = z.object({
  nombre: obligatorio('el nombre del cargo', 60),
  activo,
});

export const marcaCatalogoEsquema = z.object({
  elemento: z.enum(ELEMENTOS_MARCA, {
    errorMap: () => ({ message: 'Elija el elemento' }),
  }),
  marca: obligatorio('la marca', 60),
  modelo: textoOpcional(60),
  tipo_control: textoOpcional(60),
  activo,
});

/** Tablero de una marca: la lista completa de sus campos en orden (reemplaza la anterior). */
export const tableroEsquema = z.object({
  marca: obligatorio('la marca', 60),
  campos: z.array(z.string().trim().min(1).max(80)).max(40),
});

/**
 * Formulario del tablero: cada campo como objeto (lo pide la lista dinámica de react-hook-form); al enviar
 * queda la lista de nombres que valida el servidor, sin los vacíos.
 */
export const tableroFormEsquema = z
  .object({
    marca: obligatorio('la marca', 60),
    campos: z
      .array(
        z.object({ nombre: z.string().trim().max(80, 'Máximo 80 caracteres') }),
      )
      .max(40),
  })
  .transform(d => ({
    marca: d.marca,
    campos: d.campos.map(c => c.nombre).filter(Boolean),
  }))
  .pipe(tableroEsquema);
