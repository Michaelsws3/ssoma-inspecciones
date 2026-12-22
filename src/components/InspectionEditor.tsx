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
  PenTool,
  Upload,
  ArrowRightLeft,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { INSPECTION_TYPE_LABELS } from '../constants/defaults';
import { processPendingObservationsQueue, type QueueProgress } from '../services/aiQueue';
import type {
  AiCorrectionExample,
  AppConfig,
  Inspection,
  InspectionStatus,
  InspectionTypeKey,
  Observation,
  Participant,
  SavedSignature,
  StoredImage,
} from '../types/inspection';
import { convertSignatureToTransparentPng } from '../utils/image';
import { ObservationModal } from './ObservationModal';
import { QuickCaptureView } from './QuickCaptureView';
import { SignaturePadModal } from './SignaturePadModal';

interface Props {
  inspection: Inspection;
  otherNotebooks: { id: string; nombre: string; campamento: string }[];
  config: AppConfig;
  isOnline: boolean;
  exporting: boolean;
  onChange: (updated: Inspection) => void;
  onAddCustomPlace: (place: string) => void;
  onMoveObservation: (obsId: string, targetNotebookId: string) => void;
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
  otherNotebooks,
  config,
  isOnline,
  exporting,
  onChange,
  onAddCustomPlace,
  onMoveObservation,
  onExport,
  onBack,
}: Props) {
  const [tab, setTab] = useState<Tab>('capturar');
  const [editingObs, setEditingObs] = useState<Observation | null>(null);
  const [showNewObsModal, setShowNewObsModal] = useState(false);
  const [interpreting, setInterpreting] = useState(false);
  const [queueProgress, setQueueProgress] = useState<QueueProgress | null>(null);
  const [signingParticipantId, setSigningParticipantId] = useState<string | null>(null);
  const [movingObsId, setMovingObsId] = useState<string | null>(null);
  const [validationModal, setValidationModal] = useState<{
    issues: { label: string; missing: string[] }[];
    share: boolean;
  } | null>(null);
  const [listFilter, setListFilter] = useState<'todas' | 'revisar' | 'aprobadas' | 'sin_despues'>(
    'todas'
  );

  const isObsComplete = (obs: Observation) =>
    Boolean(
      obs.lugarEspecifico.trim() &&
        obs.descripcion.trim() &&
        obs.tipo &&
        obs.riesgoAsociado.trim() &&
        obs.accionCorrectiva.trim()
    );

  const readyToApproveCount = inspection.observaciones.filter(
    (o) =>
      o.workflowStatus !== 'Aprobada' &&
      o.aiStatus !== 'review' &&
      o.aiStatus !== 'error' &&
      isObsComplete(o)
  ).length;

  const filteredObservations = inspection.observaciones.filter((o) => {
    if (listFilter === 'revisar') return o.workflowStatus !== 'Aprobada';
    if (listFilter === 'aprobadas') return o.workflowStatus === 'Aprobada';
    if (listFilter === 'sin_despues') return !o.fotoDespues;
    return true;
  });

  const handleBatchApproveReady = () => {
    if (readyToApproveCount === 0) return;
    const now = Date.now();
    const nextObs = inspection.observaciones.map((o) =>
      o.workflowStatus !== 'Aprobada' &&
      o.aiStatus !== 'review' &&
      o.aiStatus !== 'error' &&
      isObsComplete(o)
        ? { ...o, workflowStatus: 'Aprobada' as const, updatedAt: now }
        : o
    );
    onChange({ ...inspection, observaciones: nextObs });
  };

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

  const handleSaveObservation = (
    obs: Observation,
    newCustomPlace?: string,
    newCorrections?: AiCorrectionExample[]
  ) => {
    if (newCustomPlace) {
      onAddCustomPlace(newCustomPlace);
    }
    const exists = inspection.observaciones.some((o) => o.id === obs.id);
    const nextObs = exists
      ? inspection.observaciones.map((o) => (o.id === obs.id ? obs : o))
      : [...inspection.observaciones, obs];

    const nextCorrections = newCorrections?.length
      ? [...(inspection.recentCorrections || []), ...newCorrections].slice(-5)
      : inspection.recentCorrections;

    onChange({
      ...inspection,
      observaciones: nextObs,
      recentCorrections: nextCorrections,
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
    setQueueProgress(null);
    try {
      await processPendingObservationsQueue({
        inspection,
        config,
        campLugares: Array.from(new Set([...campLugares, ...config.customPlaces])),
        onProgress: (p) => setQueueProgress(p),
        onSaveStep: (updated) => onChange(updated),
      });
    } finally {
      setInterpreting(false);
      setQueueProgress(null);
    }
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

  const handleUpdateSignature = (id: string, firma?: StoredImage) => {
    onChange({
      ...inspection,
      participantes: inspection.participantes.map((p) =>
        p.id === id ? { ...p, firma } : p
      ),
    });
  };

  const handleAddSavedSignature = (sig: SavedSignature) => {
    onChange({
      ...inspection,
      participantes: [
        ...inspection.participantes,
        {
          id: crypto.randomUUID(),
          nombres: sig.nombre,
          cargo: sig.cargo,
          firma: sig.firma,
        },
      ],
    });
  };

  const handleQuickApprove = (obs: Observation) => {
    const missing: string[] = [];
    if (!obs.lugarEspecifico.trim()) missing.push('Lugar');
    if (!obs.descripcion.trim()) missing.push('Descripción');
    if (!obs.tipo) missing.push('Tipo');
    if (!obs.riesgoAsociado.trim()) missing.push('Riesgo');
    if (!obs.accionCorrectiva.trim()) missing.push('Acción correctiva');

    if (missing.length > 0) {
      setEditingObs(obs);
      return;
    }

    const nextObs = inspection.observaciones.map((o) =>
      o.id === obs.id ? { ...o, workflowStatus: 'Aprobada' as const, updatedAt: Date.now() } : o
    );
    onChange({
      ...inspection,
      observaciones: nextObs,
    });
  };

  const handleRequestExport = (share: boolean) => {
    const issues: { label: string; missing: string[] }[] = [];
    inspection.observaciones.forEach((obs, idx) => {
      const m: string[] = [];
      if (!obs.lugarEspecifico.trim()) m.push('Lugar');
      if (!obs.descripcion.trim()) m.push('Descripción');
      if (!obs.tipo) m.push('Tipo');
      if (!obs.riesgoAsociado.trim()) m.push('Riesgo');
      if (!obs.accionCorrectiva.trim()) m.push('Acción correctiva');
      if (obs.workflowStatus !== 'Aprobada') m.push('Sin aprobar');
      if (m.length > 0) {
        issues.push({
          label: `Obs. ${String(obs.numero || idx + 1).padStart(2, '0')}`,
          missing: m,
        });
      }
    });

    if (issues.length > 0) {
      setValidationModal({ issues, share });
      return;
    }
    onExport(share);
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
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={interpreting}
                  onClick={handleInterpretPending}
                  className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold shadow-xs flex items-center justify-center gap-2 text-xs transition"
                >
                  <Sparkles className="w-4 h-4 text-orange-400" />
                  {interpreting
                    ? queueProgress?.statusText || 'Interpretando pendientes...'
                    : `Interpretar pendientes (${pendingObs.length})`}
                </button>
                {interpreting && queueProgress && (
                  <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-orange-600 h-2 transition-all duration-300"
                      style={{
                        width: `${Math.round((queueProgress.current / queueProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {inspection.observaciones.length > 0 && (
              <div className="space-y-2">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      ['todas', `Todas (${inspection.observaciones.length})`],
                      [
                        'revisar',
                        `Por revisar (${
                          inspection.observaciones.filter((o) => o.workflowStatus !== 'Aprobada')
                            .length
                        })`,
                      ],
                      [
                        'aprobadas',
                        `Aprobadas (${
                          inspection.observaciones.filter((o) => o.workflowStatus === 'Aprobada')
                            .length
                        })`,
                      ],
                      [
                        'sin_despues',
                        `Falta después (${
                          inspection.observaciones.filter((o) => !o.fotoDespues).length
                        })`,
                      ],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setListFilter(key)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap border transition ${
                        listFilter === key
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {readyToApproveCount > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchApproveReady}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Check className="w-4 h-4" />
                    Aprobar completas ({readyToApproveCount})
                  </button>
                )}
              </div>
            )}

            {filteredObservations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
                {inspection.observaciones.length === 0
                  ? 'No hay observaciones registradas aún. Toca el botón superior para tomar una foto o registrar un hallazgo.'
                  : 'No hay observaciones en este filtro.'}
              </div>
            ) : (
              filteredObservations.map((obs, idx) => (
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
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-500">
                          Obs. {String(obs.numero || idx + 1).padStart(2, '0')} •{' '}
                          {obs.lugarEspecifico || 'Sin lugar'}
                        </span>
                        <div className="flex items-center gap-1 flex-wrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              obs.workflowStatus === 'Aprobada'
                                ? 'bg-emerald-100 text-emerald-800'
                                : obs.workflowStatus === 'Interpretando'
                                  ? 'bg-purple-100 text-purple-800 animate-pulse'
                                  : obs.workflowStatus === 'Por revisar'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {obs.workflowStatus || 'Capturada'}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              obs.estado === 'Cerrado'
                                ? 'bg-emerald-50 text-emerald-700'
                                : obs.estado === 'En proceso'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {obs.estado}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-slate-900 font-medium line-clamp-2">
                        {obs.descripcion || obs.notaTexto || 'Sin descripción aún'}
                      </p>

                      {(obs.tipo || obs.riesgoAsociado) && (
                        <p className="text-[11px] text-slate-600 truncate">
                          {obs.tipo ? `${obs.tipo} • ` : ''}
                          {obs.riesgoAsociado}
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

                  {(obs.aiStatus === 'review' || obs.aiStatus === 'error' || obs.aiMensaje) && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 border ${
                        obs.aiStatus === 'error'
                          ? 'bg-rose-50 border-rose-200 text-rose-800'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{obs.aiMensaje || 'Requiere revisión manual.'}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingObs(obs)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                      {obs.workflowStatus !== 'Aprobada' && (
                        <button
                          type="button"
                          onClick={() => handleQuickApprove(obs)}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Aprobar
                        </button>
                      )}
                      {otherNotebooks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMovingObsId(obs.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          Mover
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteObservation(obs.id)}
                      className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50"
                      aria-label="Eliminar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'participantes' && (
          <div className="space-y-3">
            {config.savedSignatures.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  Agregar rápido desde firmas guardadas
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {config.savedSignatures.map((sig) => (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={() => handleAddSavedSignature(sig)}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-600" />
                      {sig.nombre}
                    </button>
                  ))}
                </div>
              </div>
            )}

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

                {p.firma ? (
                  <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2">
                    <img
                      src={p.firma.dataUrl}
                      alt={`Firma ${p.nombres}`}
                      className="h-12 max-w-[180px] object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateSignature(p.id, undefined)}
                      className="text-xs text-rose-600 font-semibold px-2 py-1"
                    >
                      Quitar firma
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSigningParticipantId(p.id)}
                      className="py-2 px-3 rounded-xl border border-orange-300 bg-orange-50 text-orange-900 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      Firmar en pantalla
                    </button>
                    <label className="py-2 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Subir firma PNG
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const png = await convertSignatureToTransparentPng(file);
                          handleUpdateSignature(p.id, png);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}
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
            onClick={() => handleRequestExport(false)}
            className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Generando...' : 'Exportar Excel'}
          </button>
          {canShare && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => handleRequestExport(true)}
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
          campamento={inspection.campamento}
          campLugares={campLugares}
          riskCatalog={config.riskCatalog}
          customPlaces={config.customPlaces}
          recentCorrections={inspection.recentCorrections}
          aiConfig={config.ai}
          isOnline={isOnline}
          onSave={handleSaveObservation}
          onClose={() => {
            setShowNewObsModal(false);
            setEditingObs(null);
          }}
        />
      )}

      {signingParticipantId && (
        <SignaturePadModal
          onSave={(firma) => {
            handleUpdateSignature(signingParticipantId, firma);
            setSigningParticipantId(null);
          }}
          onClose={() => setSigningParticipantId(null)}
        />
      )}

      {movingObsId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 shadow-2xl">
            <h3 className="font-bold text-slate-900 text-sm">
              Mover observación a otro cuaderno
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {otherNotebooks.map((nb) => (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => {
                    onMoveObservation(movingObsId, nb.id);
                    setMovingObsId(null);
                  }}
                  className="w-full text-left px-3.5 py-3 rounded-xl border border-slate-200 hover:bg-orange-50 hover:border-orange-300 flex items-center justify-between text-xs font-semibold"
                >
                  <span>{nb.nombre}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {nb.campamento}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMovingObsId(null)}
              className="w-full py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {validationModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="font-bold text-sm">Faltan datos o aprobar observaciones</h3>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1.5 text-xs">
              {validationModal.issues.map((it) => (
                <div
                  key={it.label}
                  className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"
                >
                  <span className="font-bold text-amber-950">{it.label}: </span>
                  <span className="text-amber-900">{it.missing.join(', ')}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setValidationModal(null);
                  setTab('observaciones');
                }}
                className="flex-1 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Revisar faltantes
              </button>
              <button
                type="button"
                onClick={() => {
                  const share = validationModal.share;
                  setValidationModal(null);
                  onExport(share);
                }}
                className="py-3 px-3 rounded-xl border border-amber-400 bg-amber-50 text-amber-900 text-xs font-bold"
              >
                Exportar de todos modos
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
