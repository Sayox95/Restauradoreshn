/**
 * Materiales de una inspección para leer (detalle y resumen de la edición): uno por renglón, la
 * descripción a la izquierda, cantidad y unidad a la derecha y el motivo debajo. Sin el código: no
 * aporta al revisar (sigue en el PDF y en el CSV).
 */
import type { Visita } from '@shared/visitas';

export function ListaMateriales({
  materiales,
  resaltada,
}: {
  materiales: Visita['materiales'];
  /** Cambió en la edición en curso: borde y fondo ámbar suave. */
  resaltada?: boolean;
}) {
  return (
    <ul
      className={`divide-y divide-slate-100 rounded-xl border ${resaltada ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'}`}
    >
      {materiales.map((m, k) => (
        <li key={k} className="flex items-start gap-3 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">
              {m.desc || '—'}
            </p>
            {m.motivo && <p className="text-xs text-slate-500">{m.motivo}</p>}
          </div>
          <span className="whitespace-nowrap text-sm font-semibold text-slate-900">
            {`${m.cant ?? '—'} ${m.unidad ?? ''}`.trim()}
          </span>
        </li>
      ))}
    </ul>
  );
}
