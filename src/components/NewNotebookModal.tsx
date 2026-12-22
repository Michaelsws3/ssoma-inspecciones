import { useState } from 'react';
import { X, Check, BookOpen } from 'lucide-react';
import { DEFAULT_INSPECTION_TYPES, INSPECTION_TYPE_LABELS } from '../constants/defaults';
import type { CampamentoConfig, InspectionTypeKey } from '../types/inspection';

interface Props {
  campamentos: CampamentoConfig[];
  defaultResponsableInspeccion: string;
  lastNotebook?: {
    responsableArea: string;
    responsableInspeccion: string;
    numTrabajadores: string;
    tiposInspeccion: Record<InspectionTypeKey, boolean>;
  };
  onCreate: (data: {
    campamento: string;
    tiposInspeccion: Record<InspectionTypeKey, boolean>;
    responsableArea: string;
    responsableInspeccion: string;
    numTrabajadores: string;
  }) => void;
  onClose: () => void;
}

export function NewNotebookModal({
  campamentos,
  defaultResponsableInspeccion,
  lastNotebook,
  onCreate,
  onClose,
}: Props) {
  const [campamento, setCampamento] = useState(campamentos[0]?.nombre || 'LOMAS');
  const [tiposInspeccion, setTiposInspeccion] = useState<Record<InspectionTypeKey, boolean>>(
    lastNotebook?.tiposInspeccion
      ? { ...lastNotebook.tiposInspeccion }
      : { ...DEFAULT_INSPECTION_TYPES }
  );
  const [responsableArea, setResponsableArea] = useState(
    lastNotebook?.responsableArea || ''
  );
  const [responsableInspeccion, setResponsableInspeccion] = useState(
    lastNotebook?.responsableInspeccion || defaultResponsableInspeccion || ''
  );
  const [numTrabajadores, setNumTrabajadores] = useState(
    lastNotebook?.numTrabajadores || '-'
  );

  const toggleType = (key: InspectionTypeKey) => {
    setTiposInspeccion((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-orange-600" />
            <h2 className="font-bold text-slate-900 text-base">Nuevo Cuaderno</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-200"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5 flex-1">
          {/* Paso 1: Campamento */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              1. Campamento
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {campamentos.map((c) => {
                const selected = campamento === c.nombre;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCampamento(c.nombre)}
                    className={`py-3 px-3.5 rounded-xl border-2 text-left text-sm font-bold transition ${
                      selected
                        ? 'bg-orange-50 border-orange-600 text-orange-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {c.nombre}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Paso 2: Tipo de inspección */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              2. Tipo de Inspección
            </label>
            <div className="grid grid-cols-2 gap-2">
              {INSPECTION_TYPE_LABELS.map(({ key, label }) => {
                const checked = tiposInspeccion[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleType(key)}
                    className={`py-2.5 px-3 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition ${
                      checked
                        ? 'bg-orange-50 border-orange-500 text-orange-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] font-bold shrink-0 ${
                        checked
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked ? '✓' : ''}
                    </span>
                    <span className="leading-tight">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Datos heredados del último cuaderno */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2.5">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              {lastNotebook
                ? 'Copiado del último cuaderno (editable)'
                : 'Responsables y trabajadores (opcional)'}
            </p>
            <input
              type="text"
              value={responsableArea}
              onChange={(e) => setResponsableArea(e.target.value)}
              placeholder="Responsable del área inspeccionada"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={responsableInspeccion}
                onChange={(e) => setResponsableInspeccion(e.target.value)}
                placeholder="Resp. inspección"
                className="col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                inputMode="numeric"
                value={numTrabajadores}
                onChange={(e) => setNumTrabajadores(e.target.value)}
                placeholder="N° trab."
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-center"
              />
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() =>
              onCreate({
                campamento,
                tiposInspeccion,
                responsableArea: responsableArea.trim(),
                responsableInspeccion: responsableInspeccion.trim(),
                numTrabajadores: numTrabajadores.trim() || '-',
              })
            }
            className="flex-1 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            Crear Cuaderno
          </button>
        </div>
      </div>
    </div>
  );
}
