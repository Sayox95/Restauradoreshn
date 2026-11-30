import { MAX_FOTOS, MAX_FOTO_BYTES } from '@shared/constantes';
import { Camera, ImageOff, Images, Loader2, Pencil, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useConfirmar } from '@components/confirm-dialog';
import { Hoja } from '@components/hoja';
import { useAvisos } from '@components/toast';
import { copiaReducida } from '@common/utils/imagen';
import type { FotoLocal } from './almacen';

const MB = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Vista previa de una foto: la copia reducida, o el original si el navegador puede mostrarlo. */
function Miniatura({ foto }: { foto: FotoLocal }) {
  const [url, setUrl] = useState<string | null>(foto.copia);
  useEffect(() => {
    if (foto.copia) return setUrl(foto.copia);
    const u = URL.createObjectURL(foto.original);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [foto]);
  return url ? (
    <img
      src={url}
      alt=""
      className="aspect-[4/3] w-full rounded-t-xl object-cover"
    />
  ) : (
    <div className="flex aspect-[4/3] items-center justify-center rounded-t-xl bg-slate-100 text-slate-400">
      <ImageOff className="h-8 w-8" />
    </div>
  );
}

/**
 * Fotos de la visita (excepción E2): 1 obligatoria y hasta 3 más, en su resolución original.
 * Cada una lleva una observación opcional. Se toman con la cámara o se eligen de la galería (una o
 * varias a la vez, hasta completar las disponibles).
 */
export function Fotos({
  fotos,
  onCambio,
  falta,
}: {
  fotos: FotoLocal[];
  onCambio: (f: FotoLocal[]) => void;
  falta?: boolean;
}) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [procesando, setProcesando] = useState(false);
  const [editando, setEditando] = useState<number | null>(null);
  const [obs, setObs] = useState('');
  const confirmar = useConfirmar();
  const avisar = useAvisos();

  const disponibles = MAX_FOTOS - fotos.length;

  /** Agrega las fotos elegidas (de la cámara, una; de la galería, una o varias). */
  const elegidas = async (lista: FileList | null) => {
    const archivos = [...(lista ?? [])];
    if (!archivos.length) return;
    if (archivos.length > disponibles)
      avisar(
        `Solo quedan ${disponibles} espacio(s): se agregan las primeras ${disponibles}.`,
        { tipo: 'error' },
      );
    const validas: File[] = [];
    for (const a of archivos.slice(0, disponibles)) {
      if (!a.type.startsWith('image/') && !/\.(heic|heif)$/i.test(a.name))
        avisar(`«${a.name}» no es una imagen.`, { tipo: 'error' });
      else if (a.size > MAX_FOTO_BYTES)
        avisar(
          `La foto pesa ${MB(a.size)}; el máximo es ${MB(MAX_FOTO_BYTES)}.`,
          { tipo: 'error' },
        );
      else validas.push(a);
    }
    if (!validas.length) return;
    setProcesando(true);
    const nuevas = await Promise.all(
      validas.map(async a => ({
        original: a,
        nombre: a.name,
        copia: await copiaReducida(a),
        observacion: null,
      })),
    );
    setProcesando(false);
    const todas = [...fotos, ...nuevas];
    onCambio(todas);
    // Con una sola foto se abre su observación; con varias, cada una se anota con el lápiz.
    if (nuevas.length === 1) {
      setObs('');
      setEditando(todas.length - 1);
    }
  };

  const quitar = async (i: number) => {
    if (
      await confirmar({
        titulo: `¿Quitar la foto ${i + 1}?`,
        confirmar: 'Quitar',
        peligro: true,
      })
    )
      onCambio(fotos.filter((_, j) => j !== i));
  };

  const botones = (principal: boolean) => (
    <div className="flex gap-2">
      <button
        type="button"
        className={`${principal ? 'btn-primario' : 'btn-secundario'} min-h-[46px] flex-1 px-2 text-sm`}
        onClick={() => camara.current?.click()}
      >
        <Camera className="h-5 w-5" aria-hidden /> Tomar foto
      </button>
      <button
        type="button"
        className="btn-secundario min-h-[46px] flex-1 px-2 text-sm"
        onClick={() => galeria.current?.click()}
      >
        <Images className="h-5 w-5" aria-hidden /> Galería
      </button>
    </div>
  );
  const preparando = (
    <Loader2
      className="mx-auto h-7 w-7 animate-spin text-slate-500"
      aria-label="Preparando las fotos"
    />
  );

  return (
    <div
      data-campo="fotos"
      className={falta ? 'rounded-xl bg-rose-50 p-2 ring-1 ring-rose-300' : ''}
    >
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <p className="text-sm text-slate-500">
          Se guardan en su resolución original.
        </p>
        <span className="shrink-0 text-sm font-semibold text-slate-500">
          {fotos.length} de {MAX_FOTOS}
        </span>
      </div>
      {fotos.length === 0 ? (
        // Sin fotos: el recuadro ocupa todo el ancho, con la cámara como acción principal.
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center">
          {procesando ? (
            preparando
          ) : (
            <>
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-marca-50 text-marca-600">
                <Camera className="h-6 w-6" aria-hidden />
              </span>
              <p className="mb-4 mt-3 text-sm font-semibold text-slate-700">
                Agregue la foto 1 <span className="text-rose-600">*</span>
              </p>
              <div className="mx-auto max-w-md">{botones(true)}</div>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {fotos.map((f, i) => (
              <div key={i} className="tarjeta overflow-hidden">
                <Miniatura foto={f} />
                <div className="flex items-start gap-1 p-2">
                  <p className="min-w-0 flex-1 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">
                      Foto {i + 1}
                    </span>
                    {f.observacion
                      ? ` · ${f.observacion}`
                      : ` · ${MB(f.original.size)}`}
                  </p>
                  <button
                    type="button"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    aria-label={`Observación de la foto ${i + 1}`}
                    onClick={() => {
                      setObs(f.observacion ?? '');
                      setEditando(i);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                    aria-label={`Quitar la foto ${i + 1}`}
                    onClick={() => quitar(i)}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {disponibles > 0 && (
            <div className="mt-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-3">
              {procesando ? (
                preparando
              ) : (
                <>
                  <p className="mb-2 text-center text-xs text-slate-500">
                    Puede agregar {disponibles} más
                  </p>
                  {botones(false)}
                </>
              )}
            </div>
          )}
        </>
      )}
      {/* Cámara: abre la cámara trasera. Galería: sin `capture`, elige fotos ya tomadas (varias a la vez). */}
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Tomar foto"
        onChange={e => {
          void elegidas(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Elegir de la galería"
        onChange={e => {
          void elegidas(e.target.files);
          e.target.value = '';
        }}
      />
      <Hoja
        abierta={editando !== null}
        titulo={`Observación de la foto ${(editando ?? 0) + 1}`}
        onCerrar={() => setEditando(null)}
        pie={
          <button
            className="btn-primario w-full"
            onClick={() => {
              onCambio(
                fotos.map((f, j) =>
                  j === editando
                    ? { ...f, observacion: obs.trim() || null }
                    : f,
                ),
              );
              setEditando(null);
            }}
          >
            Guardar
          </button>
        }
      >
        <textarea
          className="campo min-h-[96px]"
          maxLength={200}
          placeholder="Qué muestra la foto (opcional)"
          value={obs}
          onChange={e => setObs(e.target.value)}
          aria-label="Observación"
        />
      </Hoja>
    </div>
  );
}
