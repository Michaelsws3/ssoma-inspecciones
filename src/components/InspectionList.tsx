import {
  Plus,
  Settings,
  FileSpreadsheet,
  Trash2,
  Calendar,
  BookOpen,
  HardDrive,
  Archive,
} from 'lucide-react';
import { APP_VERSION } from '../constants/defaults';
import type { Inspection, InspectionStatus } from '../types/inspection';

interface Props {
  inspections: Inspection[];
  storageInfo: { usedMB: number; quotaMB: number; percent: number; isLow: boolean } | null;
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

export function InspectionList({
  inspections,
  storageInfo,
  onNew,
  onSelect,
  onDelete,
  onOpenSettings,
}: Props) {
  return (
    <div className="min-h-screen pb-20 flex flex-col">
      <header className="sticky top-0 z-20 bg-slate-900 text-white px-4 py-3.5 shadow-md flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold tracking-tight leading-tight">
            Cuadernos SSOMA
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

      <main className="p-4 max-w-xl w-full mx-auto space-y-4 flex-1">
        {storageInfo?.isLow && (
          <div className="bg-rose-50 border border-rose-300 rounded-2xl p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
            <HardDrive className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Almacenamiento casi lleno ({storageInfo.percent}% usado — {storageInfo.usedMB} MB)
              </p>
              <p className="mt-0.5">
                Exporta tus cuadernos pendientes y elimina los cuadernos antiguos ya archivados para liberar espacio.
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onNew}
          className="w-full py-4 px-5 rounded-2xl bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white font-bold shadow-sm flex items-center justify-center gap-2.5 text-base transition"
        >
          <Plus className="w-5 h-5" />
          Nuevo Cuaderno
        </button>

        {inspections.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2 mt-4">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-semibold text-slate-700">Aún no hay cuadernos</p>
            <p className="text-sm text-slate-500">
              Toca &ldquo;Nuevo Cuaderno&rdquo;, elige el campamento y empieza a capturar observaciones en 2 toques.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
              Mis cuadernos ({inspections.length})
            </h2>
            {inspections.map((insp) => {
              const isExported = insp.status === 'Exportado';
              return (
                <div
                  key={insp.id}
                  className={`border rounded-2xl p-4 shadow-xs transition ${
                    isExported
                      ? 'bg-slate-50 border-emerald-200'
                      : 'bg-white border-slate-200 active:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelect(insp.id)}
                      className="flex-1 text-left space-y-1.5 min-w-0"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
                          {insp.campamento}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_STYLES[insp.status]}`}
                        >
                          {insp.status}
                        </span>
                        {isExported && (
                          <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-0.5">
                            <Archive className="w-3 h-3" /> Archivado
                          </span>
                        )}
                      </div>

                      <p className="font-bold text-slate-900 text-base leading-snug truncate">
                        {insp.nombre}
                      </p>

                      <div className="flex items-center gap-3 text-xs text-slate-600 pt-0.5">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {insp.fecha || 'Sin fecha'}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {insp.observaciones.length}{' '}
                          {insp.observaciones.length === 1 ? 'observación' : 'observaciones'}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelect(insp.id)}
                        className="p-2.5 rounded-xl text-slate-600 hover:bg-slate-100"
                        aria-label="Abrir cuaderno"
                      >
                        <FileSpreadsheet className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const msg = isExported
                            ? `¿Eliminar el cuaderno archivado "${insp.nombre}"? Esta acción no se puede deshacer.`
                            : `¿Eliminar el cuaderno "${insp.nombre}" y todas sus fotos?`;
                          if (window.confirm(msg)) {
                            onDelete(insp.id);
                          }
                        }}
                        className="p-2.5 rounded-xl text-rose-600 hover:bg-rose-50"
                        aria-label="Eliminar cuaderno"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <footer className="text-center text-[11px] text-slate-400 py-3">
        SSOMA Cerro Lindo • {APP_VERSION}
        {storageInfo ? ` • Uso local: ${storageInfo.usedMB} MB` : ''}
      </footer>
    </div>
  );
}
