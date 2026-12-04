/**
 * Estado del formulario de visita y su conversión a una visita validada con las mismas reglas que el
 * servidor (shared/visitas.ts).
 */
import type { CatalogosVisita } from '@shared/tipos';
import {
  type ContextoReglas,
  type Visita,
  type VisitaEntrada,
  folioNuevo,
  requisitosVisita,
  visitaEsquema,
} from '@shared/visitas';
import { opcionesDe } from '../hooks/useCatalogosVisita';

export interface MaterialB {
  /** Código del catálogo, «OTRO» (se escribe a mano) o vacío (sin elegir). */
  eleccion?: string;
  codigo: string;
  desc: string;
  unidad: string;
  cant: string;
  motivo: string;
  /** Batería de «Cambio de baterías» (se elige en la sección 4; en Materiales solo se muestra). */
  bateria?: boolean;
  /** Recién agregada en «Cambio de baterías»: Materiales la resalta una vez al llegar (no se envía). */
  nueva?: boolean;
}
/** Persona de la inspección: siempre una cuenta de la app (el técnico #1 es quien inspecciona). */
export interface PersonaB {
  usuario_id: number | null;
  nombre: string;
  cargo: string;
}

/** Quien hace la inspección (de la sesión): técnico #1 y responsable por defecto. */
export interface Inspector {
  id: number;
  nombre: string;
  cargo: string | null;
}

/** Todo lo del formulario, como lo escribe la persona (textos). */
export type Borrador = Record<string, string> & {
  tablero_campos: Record<string, 'ON' | 'OFF'>;
  materiales: MaterialB[];
  personal: PersonaB[];
  firma_img: string | null;
  /** El nombre del responsable lo escribió la persona (deja de copiarse del técnico #1). */
  responsable_a_mano: boolean;
};

/** Cambios a aplicar al borrador (textos, listas o la firma). */
export type Cambios =
  | { [K in keyof Borrador]?: Borrador[K] }
  | Record<string, unknown>;

const hoy = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const horaActual = (d = new Date()) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function borradorNuevo(yo: Inspector | null): Borrador {
  const ahora = new Date();
  return {
    visita_num: folioNuevo(ahora),
    fecha_visita: hoy(ahora),
    hora_llegada: horaActual(ahora),
    tablero_campos: {},
    materiales: [],
    personal: yo
      ? [{ usuario_id: yo.id, nombre: yo.nombre, cargo: yo.cargo ?? '' }]
      : [],
    firma_responsable: yo?.nombre ?? '',
    firma_img: null,
    responsable_a_mano: false,
  } as unknown as Borrador;
}

/** ¿La persona ya escribió algo? (más allá de lo que se llena solo al abrir). */
export function tieneDatos(b: Borrador, fotos: number) {
  // El técnico #1 y el nombre del responsable se llenan solos con quien inspecciona.
  const auto = new Set([
    'visita_num',
    'fecha_visita',
    'hora_llegada',
    'tablero_campos',
    'materiales',
    'personal',
    'firma_img',
    'responsable_a_mano',
  ]);
  if (!b.responsable_a_mano) auto.add('firma_responsable');
  return (
    fotos > 0 ||
    !!b.firma_img ||
    b.materiales.length > 0 ||
    b.personal.length > 1 ||
    Object.keys(b.tablero_campos).length > 0 ||
    Object.entries(b).some(
      ([k, v]) => !auto.has(k) && typeof v === 'string' && v.trim() !== '',
    )
  );
}

/** Borrador → datos que se envían (los campos de pantalla se traducen al esquema compartido). */
export function aEntrada(b: Borrador, numFotos: number): VisitaEntrada {
  const {
    tablero_campos,
    materiales,
    personal,
    firma_img,
    responsable_a_mano: _r,
    ...resto
  } = b;
  return {
    ...resto,
    visita_num: b.visita_num,
    tablero_campos,
    materiales: materiales.map(m => ({
      codigo: m.codigo,
      desc: m.desc,
      unidad: m.unidad,
      cant: m.cant,
      motivo: (m.motivo || null) as never,
      ...(m.bateria ? { bateria: true } : {}),
    })),
    personal: personal.map(p => ({
      usuario_id: p.usuario_id,
      nombre: p.nombre,
      cargo: (p.cargo || null) as never,
    })),
    firma_img,
    num_fotos: numFotos,
  } as VisitaEntrada;
}

/**
 * Visita validada para calcular avance y requisitos. Un valor a medio escribir (p. ej. «12,») no
 * debe romper el cálculo: los campos que no pasan la forma se toman como vacíos.
 */
export function aVisita(e: VisitaEntrada): Visita {
  let datos: Record<string, unknown> = { ...e };
  for (let i = 0; i < 20; i++) {
    const r = visitaEsquema.safeParse(datos);
    if (r.success) return r.data;
    datos = { ...datos };
    for (const issue of r.error.issues) {
      const [campo, indice, sub] = issue.path;
      if (campo === 'visita_num') datos.visita_num = folioNuevo();
      else if (typeof indice === 'number' && typeof sub === 'string') {
        const lista = [
          ...(datos[campo as string] as Record<string, unknown>[]),
        ];
        lista[indice] = { ...lista[indice], [sub]: null };
        datos[campo as string] = lista;
      } else datos[campo as string] = null;
    }
  }
  return visitaEsquema.parse({ visita_num: folioNuevo() });
}

/** Contexto de las reglas según los catálogos y lo elegido. */
export function contexto(
  v: Visita,
  c: CatalogosVisita | undefined,
  fotos: number,
): ContextoReglas {
  const o = opcionesDe(c, v.marca_reconectador);
  return {
    camposTablero: o.camposTablero,
    fotos,
    hayOpciones: campo => {
      if (!c) return false;
      if (campo === 'tipo_recon') return c.tipos.length > 0;
      if (campo === 'marca_reconectador') return c.marcas.length > 0;
      if (campo === 'modelo_recon') return (o.marca?.modelos.length ?? 0) > 0;
      if (campo === 'tipo_control') return (o.marca?.controles.length ?? 0) > 0;
      if (campo === 'marca_modem1' || campo === 'marca_modem2')
        return c.modems.length > 0;
      const marcaModem =
        campo === 'modelo_modem1' ? v.marca_modem1 : v.marca_modem2;
      return (o.modem(marcaModem)?.modelos.length ?? 0) > 0;
    },
  };
}

export const requisitos = (
  b: Borrador,
  c: CatalogosVisita | undefined,
  fotos: number,
) => {
  const v = aVisita(aEntrada(b, fotos));
  return requisitosVisita(v, contexto(v, c, fotos));
};

/**
 * Inspección guardada → borrador (para editarla con las mismas secciones del registro). Los números
 * pasan a texto como si se hubieran escrito; el responsable queda «a mano» para que cambiar el
 * personal no reescriba su nombre.
 */
export function borradorDeVisita(v: Visita): Borrador {
  const b: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v))
    if (typeof x === 'string' || typeof x === 'number') b[k] = String(x);
  return {
    ...b,
    visita_num: v.visita_num,
    tablero_campos: { ...(v.tablero_campos ?? {}) },
    materiales: (v.materiales ?? []).map(m => ({
      codigo: m.codigo ?? '',
      desc: m.desc ?? '',
      unidad: m.unidad ?? '',
      cant: m.cant === null || m.cant === undefined ? '' : String(m.cant),
      motivo: m.motivo ?? '',
      ...(m.bateria ? { bateria: true } : {}),
    })),
    personal: (v.personal ?? []).map(p => ({
      usuario_id: p.usuario_id ?? null,
      nombre: p.nombre ?? '',
      cargo: p.cargo ?? '',
    })),
    firma_img: v.firma_img ?? null,
    responsable_a_mano: true,
  } as unknown as Borrador;
}
