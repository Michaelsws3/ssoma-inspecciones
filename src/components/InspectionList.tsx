import { Plus, Settings, FileSpreadsheet, Trash2, Calendar, Clock, MapPin, ClipboardList } from 'lucide-react';
import type { Inspection, InspectionStatus } from '../types/inspection';

interface Props {
  inspections: Inspection[];
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
}

const STATUS_STYLES: Record<InspectionStatus, string> = {
  Borrador: 'bg-slate-100 text-slate-700 border-slate-300',
  'Pendiente de IA': 'bg-amber-100 text-amber-800 border-amber-300',
  'Por revisar': 'bg-blue-100 text-blue-800 border-blue-300',
  Exportado: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

export function InspectionList({ inspections, onNew, onSelect, onDelete, onOpenSettings }: Props) {
  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-20 bg-slate-900 text-white px-4 py-3.5 shadow-md flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold tracking-tight leading-tight">
            SSOMA Inspecciones
          </h1>
          <p className="text-xs text-slate-300">UM Cerro Lindo — Campamentos</p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 transition"
          aria-label="Configuración"
        >
          <Settings className="w-5 h-5 text-slate-200" />
        </button>
      </header>

      <main className="p-4 max-w-xl mx-auto space-y-4">
        <button
          type="button"
          onClick={onNew}
          className="w-full py-4 px-5 rounded-2xl bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white font-semibold shadow-sm flex items-center justify-center gap-2.5 text-base transition"
        >
          <Plus className="w-5 h-5" />
          Nueva Inspección
        </button>

        {inspections.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2 mt-4">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-medium text-slate-700">Aún no hay inspecciones registradas</p>
            <p className="text-sm text-slate-500">
              Toca &ldquo;Nueva Inspección&rdquo; para comenzar. Todo se guarda automáticamente en tu celular, incluso sin señal.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
              Mis inspecciones ({inspections.length})
            </h2>
            {inspections.map((insp) => (
              <div
                key={insp.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs active:bg-slate-50 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(insp.id)}
                    className="flex-1 text-left space-y-1.5"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_STYLES[insp.status]}`}
                      >
                        {insp.status}
                      </span>
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {insp.fecha || 'Sin fecha'}
                      </span>
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {insp.hora || '--:--'}
                      </span>
                    </div>

                    <p className="font-semibold text-slate-900 text-base leading-snug">
                      {insp.areaInspeccionada.trim() || 'Área sin definir'}
                    </p>

                    <div className="flex items-center gap-3 text-xs text-slate-600 pt-0.5">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {insp.observaciones.length}{' '}
                        {insp.observaciones.length === 1 ? 'observación' : 'observaciones'}
                      </span>
                      {insp.responsableInspeccion && (
                        <span className="truncate max-w-[180px]">
                          Resp: {insp.responsableInspeccion}
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelect(insp.id)}
                      className="p-2 rounded-xl text-slate-600 hover:bg-slate-100"
                      aria-label="Abrir inspección"
                    >
                      <FileSpreadsheet className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('¿Eliminar esta inspección y todas sus fotos?')) {
                          onDelete(insp.id);
                        }
                      }}
                      className="p-2 rounded-xl text-rose-600 hover:bg-rose-50"
                      aria-label="Eliminar inspección"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
