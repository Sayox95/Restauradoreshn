/**
 * Administración → Roles (lineamientos §22.4): los del sistema en solo lectura y los propios, que el
 * administrador crea, edita y elimina (sin borrarse). Una cuenta suma los permisos de sus roles.
 */
import { eliminarRolEsquema, rolEsquema } from '@shared/esquemas';
import { MODULOS, NIVELES } from '@shared/permisos';
import type { RolDetalle } from '@shared/tipos';
import { ChevronRight, Lock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  CampoForm,
  ErrorCampo,
  ErrorServidor,
  useFormulario,
} from '@components/formulario';
import { Hoja } from '@components/hoja';
import { useAvisos } from '@components/toast';
import { CajaError, Encabezado } from '@components/ui';
import { mensajeError } from '@common/http/api';
import { useClaveIntento } from '@common/http/clave-intento';
import { useTiempoReal } from '@common/tiempo-real/useTiempoReal';
import { crearRol, editarRol, eliminarRol } from '../../api';
import { Casilla } from '../../components/cuenta';
import { useRecargarUsuarios, useRoles } from '../../hooks/useUsuarios';

const nivelDe = (n: number) => NIVELES.find(x => x.nivel === n)?.nombre ?? '—';
const plural = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;

export function Roles() {
  const q = useRoles();
  useTiempoReal(['usuarios'], () => void q.refetch());
  // null = cerrado; 'nuevo' = alta; un rol = editarlo (o verlo, si es del sistema).
  const [abierto, setAbierto] = useState<RolDetalle | 'nuevo' | null>(null);
  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado
        volver
        titulo="Roles"
        accion={
          <button
            className="btn-primario min-h-[40px] px-3 text-sm"
            onClick={() => setAbierto('nuevo')}
          >
            <Plus className="h-4 w-4" /> Nuevo rol
          </button>
        }
      />
      {q.isError ? (
        <CajaError error={q.error} reintentar={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="tarjeta divide-y divide-slate-100">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2 p-4">
              <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
              <div className="h-3 w-56 animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="tarjeta anim-solo-fundido divide-y divide-slate-100">
          {q.data.map(r => (
            <li key={r.codigo}>
              <button
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                onClick={() => setAbierto(r)}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {r.nombre}
                    </span>
                    {r.sistema && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        <Lock className="h-3 w-3" aria-hidden /> Del sistema
                      </span>
                    )}
                  </span>
                  <span className="block text-sm text-slate-500">
                    {plural(r.permisos.length, 'permiso', 'permisos')} ·{' '}
                    {plural(r.cuentas, 'cuenta', 'cuentas')}
                  </span>
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-300"
                  aria-hidden
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {abierto && (
        <EditorRol
          r={abierto === 'nuevo' ? null : abierto}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </div>
  );
}

/** Crear o editar un rol propio; los del sistema se abren en solo lectura. */
function EditorRol({
  r,
  onCerrar,
}: {
  r: RolDetalle | null;
  onCerrar: () => void;
}) {
  const soloLectura = !!r?.sistema;
  const form = useFormulario(rolEsquema, {
    nombre: r?.nombre ?? '',
    descripcion: r?.descripcion ?? '',
    nivel: r?.nivel ?? 1,
    permisos: (r?.permisos ?? []) as never,
  });
  const [error, setError] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const recargar = useRecargarUsuarios();
  const avisar = useAvisos();
  const intento = useClaveIntento();
  const permisos = (form.watch('permisos') ?? []) as string[];
  const alternar = (p: string) =>
    form.setValue(
      'permisos',
      (permisos.includes(p)
        ? permisos.filter(x => x !== p)
        : [...permisos, p]) as never,
      { shouldValidate: form.formState.isSubmitted },
    );
  const guardar = form.handleSubmit(async d => {
    setError(null);
    try {
      if (r) await editarRol(r.codigo, d);
      else {
        await crearRol(d, intento.clave());
        intento.renovar();
      }
      await recargar();
      avisar(r ? 'Rol actualizado' : 'Rol creado');
      onCerrar();
    } catch (e) {
      setError(mensajeError(e));
    }
  });

  if (eliminando && r)
    return (
      <DialogoEliminarRol
        r={r}
        onCerrar={() => setEliminando(false)}
        onEliminado={onCerrar}
      />
    );

  return (
    <Hoja
      abierta
      titulo={r ? r.nombre : 'Nuevo rol'}
      onCerrar={onCerrar}
      ocupada={form.formState.isSubmitting ? 'Guardando…' : undefined}
      pie={
        soloLectura ? undefined : (
          <div className="space-y-2">
            <ErrorServidor mensaje={error} />
            <button className="btn-primario w-full" onClick={guardar}>
              {r ? 'Guardar' : 'Crear rol'}
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {soloLectura && (
          <p className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600">
            <Lock className="h-4 w-4 shrink-0" aria-hidden /> Rol del sistema:
            no se modifica.
          </p>
        )}
        <CampoForm
          form={form}
          nombre="nombre"
          id="rol-nombre"
          etiqueta="Nombre"
          autoComplete="off"
          disabled={soloLectura}
        />
        <CampoForm
          form={form}
          nombre="descripcion"
          id="rol-descripcion"
          etiqueta="Para qué sirve"
          autoComplete="off"
          disabled={soloLectura}
        />
        <div>
          <label className="etiqueta" htmlFor="rol-nivel">
            Nivel
          </label>
          <select
            id="rol-nivel"
            className="campo"
            disabled={soloLectura}
            {...form.register('nivel', { valueAsNumber: true })}
          >
            {NIVELES.map(n => (
              <option key={n.nivel} value={n.nivel}>
                {n.nombre}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Para el personal de la inspección: se eligen cuentas del mismo nivel
            o menor.
          </p>
        </div>
        <fieldset>
          <legend className="etiqueta">Permisos</legend>
          <div className="space-y-2">
            {MODULOS.map(m => (
              <div
                key={m.codigo}
                className="rounded-xl border border-slate-200"
              >
                <p className="border-b border-slate-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {m.nombre}
                </p>
                <ul>
                  {m.permisos.map(p => (
                    <li key={p.codigo}>
                      <Casilla
                        marcada={permisos.includes(p.codigo)}
                        onCambio={() => alternar(p.codigo)}
                        bloqueada={soloLectura}
                      >
                        {p.nombre}
                      </Casilla>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <ErrorCampo form={form} nombre="permisos" />
        </fieldset>
        {r && !r.sistema && (
          <div className="pt-2">
            <button
              type="button"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={r.cuentas > 0}
              onClick={() => setEliminando(true)}
            >
              <Trash2 className="h-5 w-5" aria-hidden /> Eliminar rol
            </button>
            {r.cuentas > 0 && (
              <p className="mt-1 text-center text-xs text-slate-500">
                En uso por {plural(r.cuentas, 'cuenta', 'cuentas')}
              </p>
            )}
          </div>
        )}
        {r && (
          <p className="text-xs text-slate-400">
            Código: <span className="font-mono">{r.codigo}</span> · Nivel:{' '}
            {nivelDe(r.nivel)}
          </p>
        )}
      </div>
    </Hoja>
  );
}

/** Eliminar un rol propio: pide el motivo; el rol queda en la base (no se borra). */
function DialogoEliminarRol({
  r,
  onCerrar,
  onEliminado,
}: {
  r: RolDetalle;
  onCerrar: () => void;
  onEliminado: () => void;
}) {
  const form = useFormulario(eliminarRolEsquema, { motivo: '' });
  const [error, setError] = useState<string | null>(null);
  const recargar = useRecargarUsuarios();
  const avisar = useAvisos();
  const motivo = form.watch('motivo') ?? '';
  const eliminar = form.handleSubmit(async d => {
    setError(null);
    try {
      await eliminarRol(r.codigo, d.motivo);
      await recargar();
      avisar('Rol eliminado');
      onEliminado();
    } catch (e) {
      setError(mensajeError(e));
    }
  });
  return (
    <Hoja
      abierta
      titulo="Eliminar rol"
      onCerrar={onCerrar}
      ocupada={form.formState.isSubmitting ? 'Eliminando…' : undefined}
      pie={
        <div className="space-y-2">
          <ErrorServidor mensaje={error} />
          <button
            className="btn-peligro w-full"
            onClick={eliminar}
            disabled={!motivo.trim()}
          >
            <Trash2 className="h-5 w-5" /> Eliminar
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          El rol <strong className="text-slate-900">{r.nombre}</strong> dejará
          de ofrecerse en las cuentas.
        </p>
        <div>
          <label className="etiqueta" htmlFor="motivo-rol">
            Motivo
          </label>
          <textarea
            id="motivo-rol"
            className="campo min-h-[88px]"
            maxLength={300}
            {...form.register('motivo')}
          />
          <ErrorCampo form={form} nombre="motivo" />
        </div>
      </div>
    </Hoja>
  );
}
