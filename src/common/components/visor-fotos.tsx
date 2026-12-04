import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * Muestra fotos a pantalla completa en la misma ventana. Con varias fotos se pasa con las flechas,
 * el teclado (← →) o deslizando el dedo. Se cierra con la X, Escape o tocando fuera de la foto.
 *
 * Carga progresiva (como las galerías de los teléfonos): al pasar de foto se ve al instante su copia
 * reducida (`previa`, ya descargada en la pantalla de atrás) y encima se carga el original, que la
 * reemplaza con un fundido al terminar. El original se descarga solo al abrir esa foto (no se adelanta
 * la siguiente, para no gastar datos). Así el cambio de foto nunca se queda «pegado».
 *
 * Zoom con el mouse (PC): la rueda acerca o aleja hacia donde está el cursor (hasta 5×); acercada, se
 * arrastra para moverla y doble clic vuelve al tamaño normal. Al cambiar de foto vuelve a 1×. En el
 * teléfono no cambia nada: deslizar sigue pasando de foto.
 */
export function VisorFotos({
  fotos,
  inicial,
  onCerrar,
}: {
  /** `src`: la foto completa; `previa`: su copia reducida para mostrar mientras carga (opcional). */
  fotos: { src: string; previa?: string | null; alt: string }[];
  inicial: number;
  onCerrar: () => void;
}) {
  const [i, setI] = useState(inicial);
  // Zoom: escala y desplazamiento de la foto (en píxeles de pantalla).
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const arrastre = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => setZoom({ s: 1, x: 0, y: 0 }), [i]);
  const toque = useRef<number | null>(null);
  const dosDedos = useRef(false);
  const n = fotos.length;
  const mover = (d: number) => setI(x => (x + d + n) % n);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  // Originales ya descargados (para no volver a mostrar la previa al regresar a una foto).
  const [listas, setListas] = useState<Set<string>>(() => new Set());
  const marcarLista = (src: string) =>
    setListas(l => (l.has(src) ? l : new Set(l).add(src)));

  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
      if (e.key === 'ArrowLeft') setI(x => (x - 1 + n) % n);
      if (e.key === 'ArrowRight') setI(x => (x + 1) % n);
    };
    document.addEventListener('keydown', teclas);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', teclas);
      document.body.style.overflow = '';
    };
  }, [n]);

  const foto = fotos[i];
  const lista = !!foto && listas.has(foto.src);
  if (!foto) return null;
  /** Rueda: acerca o aleja manteniendo bajo el cursor el mismo punto de la foto. */
  const rueda = (e: React.WheelEvent) => {
    const c = { x: innerWidth / 2, y: innerHeight / 2 };
    setZoom(z => {
      const s = Math.min(5, Math.max(1, z.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      if (s === 1) return { s: 1, x: 0, y: 0 };
      const k = s / z.s;
      return {
        s,
        x: e.clientX - c.x - k * (e.clientX - c.x - z.x),
        y: e.clientY - c.y - k * (e.clientY - c.y - z.y),
      };
    });
  };
  const acercada = zoom.s > 1;
  const flecha =
    'absolute top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70';
  return (
    <div
      className="anim-fondo fixed inset-0 z-50 flex items-center justify-center bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="Fotografía"
      onClick={onCerrar}
      onTouchStart={e => {
        // Un segundo dedo (pellizco para acercar) anula el deslizamiento de este gesto.
        if (e.touches.length > 1) dosDedos.current = true;
        else {
          dosDedos.current = false;
          toque.current = e.touches[0]?.clientX ?? null;
        }
      }}
      onTouchEnd={e => {
        const x = e.changedTouches[0]?.clientX;
        // Con la pantalla acercada (zoom del teléfono), deslizar mueve la foto: no cambia de foto.
        const acercadaEnTelefono = (window.visualViewport?.scale ?? 1) > 1.05;
        if (
          toque.current !== null &&
          x !== undefined &&
          n > 1 &&
          !dosDedos.current &&
          !acercadaEnTelefono &&
          e.touches.length === 0 &&
          Math.abs(x - toque.current) > 50
        )
          mover(x < toque.current ? 1 : -1);
        if (e.touches.length === 0) toque.current = null;
      }}
    >
      {/* La clave por foto evita que quede a la vista la anterior mientras carga la nueva. */}
      <div
        key={foto.src}
        className={`relative ${acercada ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        style={{
          transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`,
        }}
        onClick={e => e.stopPropagation()}
        onWheel={rueda}
        onDoubleClick={() => setZoom({ s: 1, x: 0, y: 0 })}
        onPointerDown={e => {
          if (!acercada || e.pointerType !== 'mouse') return;
          e.preventDefault();
          arrastre.current = { x: e.clientX - zoom.x, y: e.clientY - zoom.y };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const a = arrastre.current;
          if (a)
            setZoom(z => ({ ...z, x: e.clientX - a.x, y: e.clientY - a.y }));
        }}
        onPointerUp={() => (arrastre.current = null)}
      >
        {/* La copia queda siempre debajo: el original aparece encima con un fundido, sin parpadeo. */}
        {foto.previa && (
          <img
            src={foto.previa}
            alt=""
            aria-hidden
            draggable={false}
            className="max-h-[88dvh] max-w-[94vw] rounded-lg object-contain"
          />
        )}
        <img
          src={foto.src}
          alt={foto.alt}
          decoding="async"
          draggable={false}
          onLoad={() => marcarLista(foto.src)}
          className={`max-h-[88dvh] max-w-[94vw] rounded-lg object-contain transition-opacity duration-200 motion-reduce:transition-none ${
            foto.previa ? 'absolute inset-0 h-full w-full' : ''
          } ${lista ? 'opacity-100' : 'opacity-0'}`}
        />
        {!lista && (
          <p className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {foto.previa ? 'Cargando la foto completa' : 'Cargando la foto'}
          </p>
        )}
      </div>
      {acercada && (
        <button
          onClick={e => {
            e.stopPropagation();
            setZoom({ s: 1, x: 0, y: 0 });
          }}
          className="absolute left-3 top-3 z-10 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white hover:bg-black/80"
        >
          {Math.round(zoom.s * 100)} % · Restablecer
        </button>
      )}
      <button
        onClick={onCerrar}
        className="absolute right-3 top-3 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"
        aria-label="Cerrar"
      >
        <X className="h-6 w-6" />
      </button>
      {n > 1 && (
        <>
          <button
            className={`${flecha} left-3`}
            onClick={e => {
              e.stopPropagation();
              mover(-1);
            }}
            aria-label="Foto anterior"
          >
            <ChevronLeft className="h-7 w-7" />
          </button>
          <button
            className={`${flecha} right-3`}
            onClick={e => {
              e.stopPropagation();
              mover(1);
            }}
            aria-label="Foto siguiente"
          >
            <ChevronRight className="h-7 w-7" />
          </button>
          <p className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] rounded-full bg-black/50 px-3 py-1 text-sm font-semibold text-white">
            {i + 1} / {n}
          </p>
        </>
      )}
    </div>
  );
}
