import { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  RotateCcw,
  Upload,
  Check,
  Trash2,
  Sparkles,
  Eye,
  EyeOff,
  ChevronUp,
  ChevronDown,
  MapPin,
  PenTool,
  Download,
  HardDrive,
} from 'lucide-react';
import {
  APP_VERSION,
  DEFAULT_CAMP_LUGARES,
  DEFAULT_CONFIG,
  DEFAULT_RISK_CATALOG,
} from '../constants/defaults';
import { getAiAdapter, listAiProviders } from '../services/aiProvider';
import type { AiProviderId, AppConfig, CampamentoConfig, RiskCatalogItem } from '../types/inspection';
import { convertSignatureToTransparentPng } from '../utils/image';

interface Props {
  config: AppConfig;
  onSaveConfig: (next: AppConfig) => void;
  onUploadTemplate: (file: File) => Promise<void>;
  onResetTemplate: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
  onBack: () => void;
}

export function SettingsView({
  config,
  onSaveConfig,
  onUploadTemplate,
  onResetTemplate,
  onExportBackup,
  onImportBackup,
  onBack,
}: Props) {
  const [draft, setDraft] = useState<AppConfig>(structuredClone(config));
  const [newRiskName, setNewRiskName] = useState('');
  const [newRiskCat, setNewRiskCat] =
    useState<RiskCatalogItem['categoria']>('Seguridad y salud');
  const [savedMsg, setSavedMsg] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [selectedCampId, setSelectedCampId] = useState<string>(
    config.campamentos[0]?.id || ''
  );
  const [newCampName, setNewCampName] = useState('');
  const [newLugarName, setNewLugarName] = useState('');
  const [sigName, setSigName] = useState('');
  const [sigCargo, setSigCargo] = useState('');
  const [convertingSig, setConvertingSig] = useState(false);

  const providers = listAiProviders();
  const activeAdapter = getAiAdapter(draft.ai.provider);

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    const res = await activeAdapter.testConnection(draft.ai);
    setAiTestResult(res);
    setTestingAi(false);
  };

  const handleSave = () => {
    onSaveConfig(draft);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2000);
  };

  const toggleRisk = (id: string) => {
    setDraft({
      ...draft,
      riskCatalog: draft.riskCatalog.map((r) =>
        r.id === id ? { ...r, activo: !r.activo } : r
      ),
    });
  };

  const renameRisk = (id: string, nombre: string) => {
    setDraft({
      ...draft,
      riskCatalog: draft.riskCatalog.map((r) => (r.id === id ? { ...r, nombre } : r)),
    });
  };

  const addRisk = () => {
    if (!newRiskName.trim()) return;
    setDraft({
      ...draft,
      riskCatalog: [
        ...draft.riskCatalog,
        {
          id: `custom-${Date.now()}`,
          categoria: newRiskCat,
          nombre: newRiskName.trim(),
          activo: true,
        },
      ],
    });
    setNewRiskName('');
  };

  const restoreRisks = () => {
    if (!window.confirm('¿Restaurar el catálogo predeterminado de 19 riesgos SSOMA?')) return;
    setDraft({
      ...draft,
      riskCatalog: structuredClone(DEFAULT_RISK_CATALOG),
    });
  };

  return (
    <div className="min-h-screen pb-24 bg-slate-50">
      <header className="sticky top-0 z-20 bg-slate-900 text-white px-3 py-3.5 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-slate-800"
            aria-label="Volver"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-bold">Configuración</h1>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          {savedMsg ? 'Guardado' : 'Guardar'}
        </button>
      </header>

      <main className="p-4 max-w-xl mx-auto space-y-5">
        {/* Datos del empleador */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Datos del Empleador y Encabezado</h2>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Razón Social
            </label>
            <input
              type="text"
              value={draft.employer.razonSocial}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  employer: { ...draft.employer, razonSocial: e.target.value },
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">RUC</label>
              <input
                type="text"
                value={draft.employer.ruc}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    employer: { ...draft.employer, ruc: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Actividad Económica
              </label>
              <input
                type="text"
                value={draft.employer.actividadEconomica}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    employer: { ...draft.employer, actividadEconomica: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Domicilio</label>
            <input
              type="text"
              value={draft.employer.domicilio}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  employer: { ...draft.employer, domicilio: e.target.value },
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Objetivo de la Inspección (B12:O12)
            </label>
            <textarea
              rows={3}
              value={draft.employer.objetivoInspeccion}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  employer: { ...draft.employer, objetivoInspeccion: e.target.value },
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Empresa por defecto (obs.)
              </label>
              <input
                type="text"
                value={draft.defaultEmpresa}
                onChange={(e) =>
                  setDraft({ ...draft, defaultEmpresa: e.target.value })
                }
                placeholder="NEXA"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Responsable de la Inspección (predeterminado)
              </label>
              <input
                type="text"
                value={draft.defaultResponsableInspeccion}
                onChange={(e) =>
                  setDraft({ ...draft, defaultResponsableInspeccion: e.target.value })
                }
                placeholder="Tu nombre completo"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setDraft({ ...draft, employer: structuredClone(DEFAULT_CONFIG.employer) })
            }
            className="text-xs text-slate-500 underline"
          >
            Restaurar datos del empleador originales
          </button>
        </section>

        {/* Inteligencia Artificial */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Inteligencia Artificial (SSOMA)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Tu API key se guarda únicamente en este dispositivo. Nunca se envía a ningún servidor propio.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Proveedor
              </label>
              <select
                value={draft.ai.provider}
                onChange={(e) => {
                  const p = e.target.value as AiProviderId;
                  const adapter = getAiAdapter(p);
                  setDraft({
                    ...draft,
                    ai: { ...draft.ai, provider: p, model: adapter.defaultModel },
                  });
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Modelo
              </label>
              <input
                type="text"
                list="ai-models-list"
                value={draft.ai.model}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    ai: { ...draft.ai, model: e.target.value },
                  })
                }
                placeholder={activeAdapter.defaultModel}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <datalist id="ai-models-list">
                {activeAdapter.suggestedModels.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              API Key
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={draft.ai.apiKey}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ai: { ...draft.ai, apiKey: e.target.value },
                    })
                  }
                  placeholder="AIza..."
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300 pl-3 pr-10 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Mostrar u ocultar clave"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                disabled={testingAi}
                onClick={handleTestAi}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold shrink-0"
              >
                {testingAi ? 'Probando...' : 'Probar conexión'}
              </button>
            </div>
          </div>

          {aiTestResult && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-medium border ${
                aiTestResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {aiTestResult.message}
            </div>
          )}
        </section>

        {/* Plantilla Excel */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Plantilla Excel (.xlsm)</h2>
          <p className="text-xs text-slate-600">
            Activa:{' '}
            <span className="font-semibold text-slate-800">
              {config.customTemplateName || 'Reporte_de_observaciones_y_hallazgos.xlsm (integrada)'}
            </span>
          </p>
          <div className="flex gap-2">
            <label className="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              Cargar nueva versión (.xlsm)
              <input
                type="file"
                accept=".xlsm"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onUploadTemplate(file);
                }}
              />
            </label>
            {config.customTemplateName && (
              <button
                type="button"
                onClick={onResetTemplate}
                className="py-2.5 px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-4 h-4" />
                Restaurar
              </button>
            )}
          </div>
        </section>

        {/* Catálogo de Riesgos SSOMA */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Catálogo de Riesgos SSOMA ({draft.riskCatalog.filter((r) => r.activo).length} activos)
            </h2>
            <button
              type="button"
              onClick={restoreRisks}
              className="text-xs text-slate-500 flex items-center gap-1 hover:text-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restaurar
            </button>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {draft.riskCatalog.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-2 border border-slate-200 rounded-xl p-2 bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={r.activo}
                  onChange={() => toggleRisk(r.id)}
                  className="rounded text-orange-600 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">
                    {r.categoria}
                  </p>
                  <input
                    type="text"
                    value={r.nombre}
                    onChange={(e) => renameRisk(r.id, e.target.value)}
                    className="w-full bg-transparent text-xs font-medium text-slate-900 focus:outline-none focus:bg-white focus:px-1 rounded"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Agregar riesgo personalizado</p>
            <select
              value={newRiskCat}
              onChange={(e) =>
                setNewRiskCat(e.target.value as RiskCatalogItem['categoria'])
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="Seguridad y salud">Seguridad y salud</option>
              <option value="Higiene y saneamiento">Higiene y saneamiento</option>
              <option value="Medio ambiente">Medio ambiente</option>
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={newRiskName}
                onChange={(e) => setNewRiskName(e.target.value)}
                placeholder="Nombre del nuevo riesgo..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={addRisk}
                className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                Agregar
              </button>
            </div>
          </div>
        </section>

        {/* Campamentos y Lugares */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-orange-600" />
            <h2 className="text-sm font-bold text-slate-900">Campamentos y Lugares</h2>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {draft.campamentos.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCampId(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${
                  selectedCampId === c.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {c.nombre}
              </button>
            ))}
          </div>

          {(() => {
            const activeCamp = draft.campamentos.find((c) => c.id === selectedCampId);
            if (!activeCamp) return null;

            const updateCamp = (updater: (c: CampamentoConfig) => CampamentoConfig) => {
              setDraft({
                ...draft,
                campamentos: draft.campamentos.map((c) =>
                  c.id === activeCamp.id ? updater(c) : c
                ),
              });
            };

            const moveLugar = (idx: number, dir: -1 | 1) => {
              const target = idx + dir;
              if (target < 0 || target >= activeCamp.lugares.length) return;
              updateCamp((c) => {
                const next = [...c.lugares];
                [next[idx], next[target]] = [next[target], next[idx]];
                return { ...c, lugares: next };
              });
            };

            return (
              <div className="space-y-3 pt-1">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={activeCamp.nombre}
                    onChange={(e) =>
                      updateCamp((c) => ({ ...c, nombre: e.target.value }))
                    }
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                  />
                  {draft.campamentos.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`¿Eliminar campamento "${activeCamp.nombre}"?`)) return;
                        const next = draft.campamentos.filter((c) => c.id !== activeCamp.id);
                        setDraft({ ...draft, campamentos: next });
                        setSelectedCampId(next[0]?.id || '');
                      }}
                      className="p-2 rounded-xl text-rose-600 bg-rose-50"
                      aria-label="Eliminar campamento"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {activeCamp.lugares.map((lug, idx) => (
                    <div key={`${activeCamp.id}-${idx}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={lug}
                        onChange={(e) =>
                          updateCamp((c) => ({
                            ...c,
                            lugares: c.lugares.map((l, i) => (i === idx ? e.target.value : l)),
                          }))
                        }
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => moveLugar(idx, -1)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                        aria-label="Subir"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLugar(idx, 1)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                        aria-label="Bajar"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateCamp((c) => ({
                            ...c,
                            lugares: c.lugares.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        aria-label="Eliminar lugar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLugarName}
                    onChange={(e) => setNewLugarName(e.target.value)}
                    placeholder="Agregar lugar a este campamento..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newLugarName.trim()) return;
                      updateCamp((c) => ({
                        ...c,
                        lugares: [...c.lugares, newLugarName.trim()],
                      }));
                      setNewLugarName('');
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Lugar
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="pt-2 border-t border-slate-200 flex gap-2">
            <input
              type="text"
              value={newCampName}
              onChange={(e) => setNewCampName(e.target.value)}
              placeholder="Nuevo campamento..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!newCampName.trim()) return;
                const id = `camp-${Date.now()}`;
                setDraft({
                  ...draft,
                  campamentos: [
                    ...draft.campamentos,
                    { id, nombre: newCampName.trim(), lugares: [...DEFAULT_CAMP_LUGARES] },
                  ],
                });
                setSelectedCampId(id);
                setNewCampName('');
              }}
              className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> Campamento
            </button>
          </div>
        </section>

        {/* Firmas guardadas (PNG transparente) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-orange-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Firmas guardadas (PNG transparente)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Sube una foto o imagen de tu firma sobre papel blanco; la app la convierte automáticamente a PNG sin fondo para el Excel.
          </p>

          {draft.savedSignatures.length > 0 && (
            <div className="space-y-2">
              {draft.savedSignatures.map((sig) => (
                <div
                  key={sig.id}
                  className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-2.5 bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{sig.nombre}</p>
                    <p className="text-[11px] text-slate-500 truncate">{sig.cargo}</p>
                  </div>
                  <img
                    src={sig.firma.dataUrl}
                    alt={sig.nombre}
                    className="h-10 max-w-[110px] object-contain bg-white border border-slate-200 rounded px-1"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        savedSignatures: draft.savedSignatures.filter((s) => s.id !== sig.id),
                      })
                    }
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    aria-label="Eliminar firma"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={sigName}
              onChange={(e) => setSigName(e.target.value)}
              placeholder="Nombres y apellidos"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={sigCargo}
              onChange={(e) => setSigCargo(e.target.value)}
              placeholder="Cargo"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label className="w-full py-2.5 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            {convertingSig ? 'Convirtiendo a PNG transparente...' : 'Subir imagen de firma'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setConvertingSig(true);
                try {
                  const png = await convertSignatureToTransparentPng(file);
                  setDraft({
                    ...draft,
                    savedSignatures: [
                      ...draft.savedSignatures,
                      {
                        id: `sig-${Date.now()}`,
                        nombre: sigName.trim() || 'Inspector SSOMA',
                        cargo: sigCargo.trim() || 'Supervisor',
                        firma: png,
                      },
                    ],
                  });
                  setSigName('');
                  setSigCargo('');
                } catch (err) {
                  alert(err instanceof Error ? err.message : 'Error al procesar firma.');
                } finally {
                  setConvertingSig(false);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </section>

        {/* Respaldo completo (.json) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-orange-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Copia de seguridad (.json)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Guarda todos tus cuadernos, fotos, campamentos, riesgos y firmas en un archivo para no perder nada si cambias de celular. (La API key no se incluye por seguridad).
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onExportBackup}
              className="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Exportar respaldo
            </button>
            <label className="py-2.5 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              Restaurar respaldo
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onImportBackup(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </section>

        <p className="text-center text-[11px] text-slate-400 pt-2">
          Versión instalada: {APP_VERSION}
        </p>
      </main>
    </div>
  );
}
