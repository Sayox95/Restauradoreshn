import { Loader2, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/** Hoja inferior en móvil / diálogo centrado en pantallas grandes. */
export function Hoja({
  abierta,
  onCerrar,
  titulo,
  children,
  pie,
  ocupada,
}: {
  abierta: boolean;
  onCerrar: () => void;
  titulo: string;
  children: ReactNode;
  pie?: ReactNode;
  /**
   * Mientras se guarda: un velo cubre solo esta ventana con el mensaje (p. ej. «Guardando cambios…») y
   * no se puede cerrar ni tocar (lineamientos §12, «Guardar»).
   */
  ocupada?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // La función de cierre puede cambiar en cada render (p. ej. la pantalla se redibuja cada minuto):
  // se usa la última sin reinstalar el efecto, que devolvería el foco y cortaría lo que se escribe.
  const cerrar = useRef(onCerrar);
  cerrar.current = ocupada ? () => {} : onCerrar;
  useEffect(() => {
    if (!abierta) return;
    const previo = document.activeElement as HTMLElement | null;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && cerrar.current();
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
      previo?.focus?.();
    };
  }, [abierta]);
  if (!abierta) return null;
  // Se dibuja en <body>: así queda encima de todo aunque se abra dentro de un panel fijo (sticky).
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div
        className="anim-fondo absolute inset-0 bg-slate-900/50"
        onClick={() => cerrar.current()}
        aria-hidden
      />
      <div
        ref={ref}
        className="anim-hoja relative flex max-h-[94dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-3xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
          <h2 className="flex-1 text-lg font-bold">{titulo}</h2>
          <button
            onClick={() => cerrar.current()}
            disabled={!!ocupada}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div
          className={`flex-1 overflow-y-auto px-5 pt-4 ${pie ? 'pb-4' : 'pb-pie'}`}
        >
          {children}
        </div>
        {pie && (
          <div className="pb-pie border-t border-slate-100 px-5 pt-3">
            {pie}
          </div>
        )}
        {ocupada && (
          <div
            className="anim-fondo absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-t-3xl bg-white/85 backdrop-blur-[2px] sm:rounded-3xl"
            role="status"
            aria-live="polite"
          >
            <Loader2
              className="h-9 w-9 animate-spin text-marca-600"
              aria-hidden
            />
            <p className="text-base font-bold text-slate-900">{ocupada}</p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
