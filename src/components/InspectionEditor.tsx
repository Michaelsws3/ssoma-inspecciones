import { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Download,
  Share2,
  Trash2,
  Edit3,
  CheckCircle2,
  AlertCircle,
  Users,
  ClipboardCheck,
  FileText,
  Sparkles,
  Camera,
} from 'lucide-react';
import { DEFAULT_PLACES, INSPECTION_TYPE_LABELS } from '../constants/defaults';
import { addDaysIso, getAiAdapter } from '../services/aiProvider';
import type {
  AppConfig,
  Inspection,
  InspectionStatus,
  InspectionTypeKey,
  Observation,
  Participant,
} from '../types/inspection';
import { ObservationModal } from './ObservationModal';
import { QuickCaptureView } from './QuickCaptureView';

interface Props {
  inspection: Inspection;
  config: AppConfig;
  isOnline: boolean;
  exporting: boolean;
  onChange: (updated: Inspection) => void;
  onAddCustomPlace: (place: string) => void;
  onExport: (share: boolean) => void;
  onBack: () => void;
}

type Tab = 'capturar' | 'observaciones' | 'datos' | 'participantes';

function computeStatus(obsList: Observation[], current: InspectionStatus): InspectionStatus {
  if (obsList.some((o) => o.aiStatus === 'pending' || o.aiStatus === 'error')) {
    return 'Pendiente de IA';
  }
  if (
    current !== 'Exportado' &&
    obsList.some((o) => o.aiStatus === 'review' || o.aiStatus === 'done')
  ) {
    return 'Por revisar';
  }
  return current === 'Pendiente de IA' ? 'Borrador' : current;
}

export function InspectionEditor({
  inspection,
  config,
  isOnline,
  exporting,
  onChange,
  onAddCustomPlace,
  onExport,
  onBack,
}: Props) {
  const [tab, setTab] = useState<Tab>('capturar');
  const [editingObs, setEditingObs] = useState<Observation | null>(null);
  const [showNewObsModal, setShowNewObsModal] = useState(false);
  const [interpreting, setInterpreting] = useState(false);

  const campConfig =
    config.campamentos.find((c) => c.nombre === inspection.campamento) ||
    config.campamentos[0];
  const campLugares = campConfig?.lugares || [];
  const activeLugar = inspection.lugarActivo || campLugares[0] || '';

  const pendingObs = inspection.observaciones.filter(
    (o) => o.aiStatus === 'pending' || o.aiStatus === 'error'
  );

  const handleCaptureObservation = (obs: Observation) => {
    const nextObs = [...inspection.observaciones, obs];
    onChange({
      ...inspection,
      observaciones: nextObs,
      nextObsNumber: (inspection.nextObsNumber || nextObs.length) + 1,
      status: computeStatus(nextObs, inspection.status),
    });
  };

  const handleUndoLast = () => {
    if (inspection.observaciones.length === 0) return;
    const nextObs = inspection.observaciones.slice(0, -1);
    onChange({
      ...inspection,
      observaciones: nextObs,
      status: computeStatus(nextObs, inspection.status),
    });
  };

  const toggleType = (key: InspectionTypeKey) => {
    onChange({
      ...inspection,
      tiposInspeccion: {
        ...inspection.tiposInspeccion,
        [key]: !inspection.tiposInspeccion[key],
      },
    });
  };

  const handleSaveObservation = (obs: Observation, newCustomPlace?: string) => {
    if (newCustomPlace) {
      onAddCustomPlace(newCustomPlace);
    }
    const exists = inspection.observaciones.some((o) => o.id === obs.id);
    const nextObs = exists
      ? inspection.observaciones.map((o) => (o.id === obs.id ? obs : o))
      : [...inspection.observaciones, obs];

    onChange({
      ...inspection,
      observaciones: nextObs,
      status: computeStatus(nextObs, inspection.status),
    });
    setEditingObs(null);
    setShowNewObsModal(false);
  };

  const handleDeleteObservation = (id: string) => {
    if (!window.confirm('¿Eliminar esta observación?')) return;
    const nextObs = inspection.observaciones.filter((o) => o.id !== id);
    onChange({
      ...inspection,
      observaciones: nextObs,
      status: computeStatus(nextObs, inspection.status),
    });
  };

  const handleInterpretPending = async () => {
    if (!isOnline) {
      alert('Aún no hay señal. Conéctate a internet para interpretar las pendientes.');
      return;
    }
    if (!config.ai.apiKey.trim()) {
      alert('Configura tu API key de IA en Configuración antes de interpretar.');
      return;
    }
    setInterpreting(true);
    const adapter = getAiAdapter(config.ai.provider);
    const allPlaces = Array.from(new Set([...DEFAULT_PLACES, ...config.customPlaces]));
    let currentList = [...inspection.observaciones];

    for (let i = 0; i < currentList.length; i++) {
      const obs = currentList[i];
      if (obs.aiStatus !== 'pending' && obs.aiStatus !== 'error') continue;

      try {
        const res = await adapter.analyzeObservation(config.ai, {
          image: obs.fotoAntes,
          audio: obs.notaAudio,
          noteText: obs.notaTexto,
          riskCatalog: config.riskCatalog,
          places: allPlaces,
        });

        const needsReview = res.revisar || res.contradiccionNotaFoto || !res.riesgoAsociado;
        const msgs: string[] = [];
        if (res.contradiccionNotaFoto) {
          msgs.push('Aviso: la nota contradice la foto; prevaleció la nota.');
        }
        if (res.motivoRevision) {
          msgs.push(res.motivoRevision);
        } else if (!res.riesgoAsociado) {
          msgs.push('Ningún riesgo del catálogo calzó; selecciona uno manualmente.');
        }

        currentList[i] = {
          ...obs,
          descripcion: res.descripcion || obs.descripcion,
          tipo: res.tipo || obs.tipo,
          riesgoAsociado: res.riesgoAsociado || obs.riesgoAsociado,
          accionCorrectiva: res.accionCorrectiva || obs.accionCorrectiva,
          plazoCierre:
            res.plazoSugeridoDias > 0
              ? addDaysIso(obs.fecha || inspection.fecha, res.plazoSugeridoDias)
              : obs.plazoCierre,
          lugarEspecifico: res.lugarEspecifico || obs.lugarEspecifico,
          empresa: res.empresa || obs.empresa,
          responsable: res.responsable || obs.responsable,
          aiGravedad: res.gravedad,
          aiStatus: needsReview ? 'review' : 'done',
          aiMensaje: msgs.join(' ') || undefined,
          updatedAt: Date.now(),
        };
      } catch (err) {
        currentList[i] = {
          ...obs,
          aiStatus: 'error',
          aiMensaje: err instanceof Error ? err.message : 'Error al interpretar con IA.',
          updatedAt: Date.now(),
        };
      }

      onChange({
        ...inspection,
        observaciones: [...currentList],
        status: computeStatus(currentList, inspection.status),
      });
    }

    setInterpreting(false);
  };

  const handleAddParticipant = () => {
    const p: Participant = {
      id: crypto.randomUUID(),
      nombres: '',
      cargo: '',
    };
    onChange({
      ...inspection,
      participantes: [...inspection.participantes, p],
    });
  };

  const handleUpdateParticipant = (id: string, field: 'nombres' | 'cargo', val: string) => {
    onChange({
      ...inspection,
      participantes: inspection.participantes.map((p) =>
        p.id === id ? { ...p, [field]: val } : p
      ),
    });
  };

  const handleDeleteParticipant = (id: string) => {
    onChange({
      ...inspection,
      participantes: inspection.participantes.filter((p) => p.id !== id),
    });
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="min-h-screen pb-28 bg-slate-50">
      <header className="sticky top-0 z-20 bg-slate-900 text-white px-3 py-3 shadow-md">
        <div className="flex items-center justify-between gap-2 max-w-xl mx-auto">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-slate-800 active:scale-95 transition"
            aria-label="Volver"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-bold truncate">
              {inspection.campamento}
              {activeLugar ? ` · ${activeLugar}` : ''}
            </h1>
            <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
              <span>{inspection.fecha}</span>
              <span>•</span>
              <span>{inspection.observaciones.length} obs.</span>
              <span>•</span>
              <span className="text-emerald-400">Guardado local</span>
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-800 text-slate-200">
            {inspection.status}
          </span>
        </div>

        <nav className="grid grid-cols-4 gap-1 mt-3 max-w-xl mx-auto">
          <button
            type="button"
            onClick={() => setTab('capturar')}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
              tab === 'capturar'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            Capturar
          </button>
          <button
            type="button"
            onClick={() => setTab('observaciones')}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
              tab === 'observaciones'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Lista ({inspection.observaciones.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('datos')}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
              tab === 'datos'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Datos
          </button>
          <button
            type="button"
            onClick={() => setTab('participantes')}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
              tab === 'participantes'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Equipo ({inspection.participantes.length})
          </button>
        </nav>
      </header>

      <main className="p-4 max-w-xl mx-auto space-y-4">
        {tab === 'capturar' && (
          <QuickCaptureView
            inspection={inspection}
            lugares={campLugares}
            defaultEmpresa={config.defaultEmpresa}
            onSelectLugar={(lugar) =>
              onChange({ ...inspection, lugarActivo: lugar })
            }
            onCaptureObservation={handleCaptureObservation}
            onUndoLast={handleUndoLast}
          />
        )}

        {tab === 'datos' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Fecha de Inspección
                </label>
                <input
                  type="date"
                  value={inspection.fecha}
                  onChange={(e) => onChange({ ...inspection, fecha: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Hora de Inspección
                </label>
                <input
                  type="time"
                  value={inspection.hora}
                  onChange={(e) => onChange({ ...inspection, hora: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Área Inspeccionada
              </label>
              <input
                type="text"
                value={inspection.areaInspeccionada}
                onChange={(e) =>
                  onChange({ ...inspection, areaInspeccionada: e.target.value })
                }
                placeholder="Ej: Campamento Antena — Comedor y Cocina"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Responsable del Área Inspeccionada
              </label>
              <input
                type="text"
                value={inspection.responsableArea}
                onChange={(e) =>
                  onChange({ ...inspection, responsableArea: e.target.value })
                }
                placeholder="Nombre y cargo del responsable del área"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Responsable de la Inspección
                </label>
                <input
                  type="text"
                  value={inspection.responsableInspeccion}
                  onChange={(e) =>
                    onChange({ ...inspection, responsableInspeccion: e.target.value })
                  }
                  placeholder="Tu nombre"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  N° Trabajadores
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={inspection.numTrabajadores}
                  onChange={(e) =>
                    onChange({ ...inspection, numTrabajadores: e.target.value })
                  }
                  placeholder="-"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-center"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-2">
                Tipo de Inspección (casillas del formato)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {INSPECTION_TYPE_LABELS.map(({ key, label }) => {
                  const checked = inspection.tiposInspeccion[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleType(key)}
                      className={`py-2.5 px-3 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition ${
                        checked
                          ? 'bg-orange-50 border-orange-500 text-orange-900'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border text-[10px] font-bold ${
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
          </div>
        )}

        {tab === 'observaciones' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowNewObsModal(true)}
              className="w-full py-3.5 px-4 rounded-2xl bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white font-semibold shadow-xs flex items-center justify-center gap-2 text-sm transition"
            >
              <Plus className="w-5 h-5" />
              Agregar Observación / Hallazgo
            </button>

            {pendingObs.length > 0 && (
              <button
                type="button"
                disabled={interpreting}
                onClick={handleInterpretPending}
                className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold shadow-xs flex items-center justify-center gap-2 text-xs transition"
              >
                <Sparkles className="w-4 h-4 text-orange-400" />
                {interpreting
                  ? 'Interpretando observaciones pendientes...'
                  : `Interpretar pendientes (${pendingObs.length})`}
              </button>
            )}

            {inspection.observaciones.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
                No hay observaciones registradas aún. Toca el botón superior para tomar una foto o registrar un hallazgo.
              </div>
            ) : (
              inspection.observaciones.map((obs, idx) => (
                <div
                  key={obs.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    {(obs.miniatura || obs.fotoMarcada || obs.fotoAntes) ? (
                      <img
                        src={obs.miniatura || obs.fotoMarcada?.dataUrl || obs.fotoAntes?.dataUrl}
                        alt={`Hallazgo ${idx + 1}`}
                        className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400 shrink-0 text-center px-1">
                        Sin foto
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-500">
                          #{idx + 1} • {obs.lugarEspecifico || 'Sin lugar'}
                        </span>
                        <div className="flex items-center gap-1">
                          {obs.aiStatus === 'pending' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Pendiente IA
                            </span>
                          )}
                          {obs.aiStatus === 'review' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                              Revisar
                            </span>
                          )}
                          {obs.aiStatus === 'error' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              Error IA
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              obs.estado === 'Cerrado'
                                ? 'bg-emerald-100 text-emerald-800'
                                : obs.estado === 'En proceso'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {obs.estado}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-slate-900 font-medium line-clamp-2">
                        {obs.descripcion || obs.notaTexto || 'Sin descripción aún'}
                      </p>

                      {obs.riesgoAsociado && (
                        <p className="text-xs text-slate-600 truncate">
                          Riesgo: {obs.riesgoAsociado}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-0.5 text-[11px]">
                        {obs.fotoDespues ? (
                          <span className="text-emerald-700 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Con foto después
                          </span>
                        ) : (
                          <span className="text-slate-400 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" /> Falta foto después
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditingObs(obs)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar / Foto después
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteObservation(obs.id)}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'participantes' && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 text-xs text-blue-900">
              Registra aquí a los participantes de la inspección (la plantilla incluye 6 espacios; si agregas más, se añadirán filas automáticamente). Las firmas en pantalla se habilitarán en la Etapa 3.
            </div>

            <button
              type="button"
              onClick={handleAddParticipant}
              className="w-full py-3 px-4 rounded-2xl bg-slate-900 text-white font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Agregar Participante
            </button>

            {inspection.participantes.map((p, idx) => (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Participante #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteParticipant(p.id)}
                    className="text-rose-600 p-1 rounded-lg hover:bg-rose-50"
                    aria-label="Eliminar participante"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={p.nombres}
                  onChange={(e) => handleUpdateParticipant(p.id, 'nombres', e.target.value)}
                  placeholder="Nombres y apellidos"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={p.cargo}
                  onChange={(e) => handleUpdateParticipant(p.id, 'cargo', e.target.value)}
                  placeholder="Cargo"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Barra fija inferior de exportación */}
      <footer className="fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3">
        <div className="max-w-xl mx-auto flex gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => onExport(false)}
            className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Generando...' : 'Exportar Excel'}
          </button>
          {canShare && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => onExport(true)}
              className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <Share2 className="w-4 h-4" />
              Compartir
            </button>
          )}
        </div>
      </footer>

      {(showNewObsModal || editingObs) && (
        <ObservationModal
          initial={editingObs || undefined}
          defaultFecha={inspection.fecha}
          riskCatalog={config.riskCatalog}
          customPlaces={config.customPlaces}
          aiConfig={config.ai}
          isOnline={isOnline}
          onSave={handleSaveObservation}
          onClose={() => {
            setShowNewObsModal(false);
            setEditingObs(null);
          }}
        />
      )}
    </div>
  );
}
