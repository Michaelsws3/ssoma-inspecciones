import { useState, useRef } from 'react';
import {
  Camera,
  Image as ImageIcon,
  X,
  Check,
  Trash2,
  Mic,
  Square,
  Sparkles,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { addDaysIso, getAiAdapter } from '../services/aiProvider';
import type {
  AiConfig,
  AiCorrectionExample,
  Observation,
  ObservationStatus,
  ObservationType,
  RiskCatalogItem,
  StoredImage,
} from '../types/inspection';
import { compressImageFile, createWatermarkedBundle } from '../utils/image';

interface Props {
  initial?: Observation;
  defaultFecha: string;
  campamento: string;
  campLugares: string[];
  riskCatalog: RiskCatalogItem[];
  customPlaces: string[];
  recentCorrections?: AiCorrectionExample[];
  aiConfig: AiConfig;
  isOnline: boolean;
  onSave: (
    obs: Observation,
    newCustomPlace?: string,
    newCorrections?: AiCorrectionExample[]
  ) => void;
  onClose: () => void;
}

export function ObservationModal({
  initial,
  defaultFecha,
  campamento,
  campLugares,
  riskCatalog,
  customPlaces,
  recentCorrections,
  aiConfig,
  isOnline,
  onSave,
  onClose,
}: Props) {
  const allPlaces = Array.from(new Set([...campLugares, ...customPlaces]));
  const initialIsCustom =
    Boolean(initial?.lugarEspecifico) && !allPlaces.includes(initial!.lugarEspecifico);

  const [fecha, setFecha] = useState(initial?.fecha || defaultFecha);
  const [empresa, setEmpresa] = useState(initial?.empresa || '');
  const [lugarSelect, setLugarSelect] = useState(
    initialIsCustom ? '__OTRO__' : initial?.lugarEspecifico || ''
  );
  const [lugarManual, setLugarManual] = useState(
    initialIsCustom ? initial?.lugarEspecifico || '' : ''
  );
  const [saveNewPlace, setSaveNewPlace] = useState(false);

  const [descripcion, setDescripcion] = useState(initial?.descripcion || '');
  const [tipo, setTipo] = useState<ObservationType | ''>(initial?.tipo || '');
  const [riesgoAsociado, setRiesgoAsociado] = useState(initial?.riesgoAsociado || '');
  const [accionCorrectiva, setAccionCorrectiva] = useState(initial?.accionCorrectiva || '');
  const [plazoCierre, setPlazoCierre] = useState(initial?.plazoCierre || '');
  const [responsable, setResponsable] = useState(initial?.responsable || '');
  const [estado, setEstado] = useState<ObservationStatus>(initial?.estado || 'Abierto');
  const [notaTexto, setNotaTexto] = useState(initial?.notaTexto || '');
  const [notaAudio, setNotaAudio] = useState(initial?.notaAudio);
  const [fotoAntes, setFotoAntes] = useState<StoredImage | undefined>(initial?.fotoAntes);
  const [fotoDespues, setFotoDespues] = useState<StoredImage | undefined>(initial?.fotoDespues);

  const [aiStatus, setAiStatus] = useState<Observation['aiStatus']>(initial?.aiStatus || 'none');
  const [aiGravedad, setAiGravedad] = useState<Observation['aiGravedad']>(
    initial?.aiGravedad || ''
  );
  const [aiMensaje, setAiMensaje] = useState<string>(initial?.aiMensaje || '');
  const [analyzing, setAnalyzing] = useState(false);

  const [compressing, setCompressing] = useState<'antes' | 'despues' | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const activeRisks = riskCatalog.filter((r) => r.activo);
  const categories = [
    'Seguridad y salud',
    'Higiene y saneamiento',
    'Medio ambiente',
  ] as const;

  const handlePhoto = async (file: File | undefined, target: 'antes' | 'despues') => {
    if (!file) return;
    setCompressing(target);
    try {
      if (target === 'antes') {
        const compressed = await compressImageFile(file, 1024, 0.72);
        setFotoAntes(compressed);
      } else {
        const now = new Date();
        const fechaHora = `${String(now.getDate()).padStart(2, '0')}/${String(
          now.getMonth() + 1
        ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(
          2,
          '0'
        )}:${String(now.getMinutes()).padStart(2, '0')}`;
        const lugarFinal =
          lugarSelect === '__OTRO__' ? lugarManual.trim() : lugarSelect.trim();
        const bundle = await createWatermarkedBundle(file, {
          fechaHora,
          campamento,
          lugar: lugarFinal,
          obsNumero: initial?.numero || 1,
          gps: null,
          labelPrefix: 'DESPUÉS • ',
        });
        setFotoDespues(bundle.fotoMarcada);
        if (estado !== 'Cerrado') {
          setEstado('Cerrado');
        }
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al procesar la imagen.');
    } finally {
      setCompressing(null);
    }
  };

  const toggleRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            setNotaAudio({
              dataUrl: reader.result,
              mimeType: blob.type,
            });
          }
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      alert('No se pudo acceder al micrófono. Verifica los permisos del navegador.');
    }
  };

  const handleAnalyzeAi = async () => {
    if (!isOnline) {
      setAiStatus('pending');
      setAiMensaje('Sin señal: marcada como Pendiente de IA para interpretar al volver la conexión.');
      return;
    }
    setAnalyzing(true);
    try {
      const adapter = getAiAdapter(aiConfig.provider);
      const res = await adapter.analyzeObservation(aiConfig, {
        image: initial?.fotoOriginal || fotoAntes,
        audio: notaAudio,
        noteText: notaTexto,
        campamento,
        lugarFijado:
          initial?.lugarFijado ||
          (lugarSelect === '__OTRO__' ? lugarManual.trim() : lugarSelect.trim()),
        riskCatalog,
        places: allPlaces,
        recentCorrections,
      });

      if (res.descripcion) setDescripcion(res.descripcion);
      if (res.tipo) setTipo(res.tipo);
      setRiesgoAsociado(res.riesgoAsociado || '');
      if (res.accionCorrectiva) setAccionCorrectiva(res.accionCorrectiva);
      if (res.plazoSugeridoDias > 0) {
        setPlazoCierre(addDaysIso(fecha, res.plazoSugeridoDias));
      }
      if (res.lugarEspecifico) {
        if (allPlaces.includes(res.lugarEspecifico)) {
          setLugarSelect(res.lugarEspecifico);
        } else {
          setLugarSelect('__OTRO__');
          setLugarManual(res.lugarEspecifico);
        }
      }
      if (res.empresa) setEmpresa(res.empresa);
      if (res.responsable) setResponsable(res.responsable);

      setAiGravedad(res.gravedad);
      const needsReview = res.revisar || res.contradiccionNotaFoto || !res.riesgoAsociado;
      setAiStatus(needsReview ? 'review' : 'done');

      const msgs: string[] = [];
      if (res.contradiccionNotaFoto) {
        msgs.push('Aviso: la nota contradice la foto; prevaleció la nota.');
      }
      if (res.motivoRevision) {
        msgs.push(res.motivoRevision);
      } else if (!res.riesgoAsociado) {
        msgs.push('Ningún riesgo del catálogo calzó exactamente; selecciona uno manualmente.');
      }
      setAiMensaje(msgs.join(' '));
    } catch (err) {
      setAiStatus('error');
      setAiMensaje(err instanceof Error ? err.message : 'Error al analizar con IA.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = (approve = false) => {
    const lugarFinal =
      lugarSelect === '__OTRO__' ? lugarManual.trim() : lugarSelect.trim();

    // Detectar correcciones del usuario respecto a lo que propuso la IA
    const newCorrections: AiCorrectionExample[] = [];
    if (initial && (initial.aiStatus === 'done' || initial.aiStatus === 'review')) {
      if (initial.tipo && tipo && initial.tipo !== tipo) {
        newCorrections.push({
          campo: 'tipo',
          propuesto: initial.tipo,
          corregido: tipo,
          nota: notaTexto.trim() || undefined,
        });
      }
      if (initial.riesgoAsociado !== riesgoAsociado && riesgoAsociado) {
        newCorrections.push({
          campo: 'riesgoAsociado',
          propuesto: initial.riesgoAsociado || '(vacío)',
          corregido: riesgoAsociado,
          nota: notaTexto.trim() || undefined,
        });
      }
      if (initial.lugarEspecifico && lugarFinal && initial.lugarEspecifico !== lugarFinal) {
        newCorrections.push({
          campo: 'lugarEspecifico',
          propuesto: initial.lugarEspecifico,
          corregido: lugarFinal,
          nota: notaTexto.trim() || undefined,
        });
      }
    }

    const now = Date.now();
    const obs: Observation = {
      id: initial?.id || crypto.randomUUID(),
      numero: initial?.numero || 1,
      fecha,
      hora: initial?.hora,
      empresa: empresa.trim(),
      lugarEspecifico: lugarFinal,
      lugarFijado: initial?.lugarFijado || lugarFinal,
      descripcion: descripcion.trim(),
      tipo,
      riesgoAsociado,
      accionCorrectiva: accionCorrectiva.trim(),
      plazoCierre: plazoCierre.trim(),
      responsable: responsable.trim(),
      estado,
      workflowStatus: approve
        ? 'Aprobada'
        : initial?.workflowStatus === 'Aprobada'
          ? 'Aprobada'
          : aiStatus === 'done' || aiStatus === 'review'
            ? 'Por revisar'
            : initial?.workflowStatus || 'Capturada',
      notaTexto: notaTexto.trim(),
      notaAudio,
      fotoAntes,
      fotoOriginal: initial?.fotoOriginal || fotoAntes,
      fotoMarcada: initial?.fotoMarcada || fotoAntes,
      miniatura: initial?.miniatura,
      sinMarcaOriginal: initial?.sinMarcaOriginal,
      gps: initial?.gps,
      fotoDespues,
      aiStatus,
      aiGravedad,
      aiMensaje: aiMensaje || undefined,
      createdAt: initial?.createdAt || now,
      updatedAt: now,
    };

    onSave(
      obs,
      lugarSelect === '__OTRO__' && saveNewPlace && lugarFinal ? lugarFinal : undefined,
      newCorrections.length ? newCorrections : undefined
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-xl max-h-[94dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="font-bold text-slate-900 text-base">
            {initial ? 'Editar Observación' : 'Nueva Observación'}
          </h2>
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
          {/* Evidencia ANTES */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Evidencia del hallazgo (ANTES)
            </label>
            {fotoAntes ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={fotoAntes.dataUrl}
                  alt="Evidencia antes"
                  className="w-full max-h-56 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setFotoAntes(undefined)}
                  className="absolute top-2 right-2 p-2 rounded-full bg-slate-900/75 text-white"
                  aria-label="Quitar foto antes"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl border-2 border-dashed border-orange-300 bg-orange-50 text-orange-800 font-medium text-sm cursor-pointer active:scale-95 transition">
                  <Camera className="w-5 h-5" />
                  {compressing === 'antes' ? 'Procesando...' : 'Tomar foto'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handlePhoto(e.target.files?.[0], 'antes')}
                  />
                </label>
                <label className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-700 font-medium text-sm cursor-pointer active:scale-95 transition">
                  <ImageIcon className="w-5 h-5" />
                  Galería
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhoto(e.target.files?.[0], 'antes')}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Nota de campo (texto + voz) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-800">
                Nota de campo (texto o voz)
              </label>
              <button
                type="button"
                onClick={toggleRecording}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                  recording
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {recording ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" /> Detener audio
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" /> Grabar voz
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={2}
              value={notaTexto}
              onChange={(e) => setNotaTexto(e.target.value)}
              placeholder="Ej: Falta tapa en caja eléctrica del comedor de Antena..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            {notaAudio && (
              <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-2">
                <audio controls src={notaAudio.dataUrl} className="h-8 flex-1" />
                <button
                  type="button"
                  onClick={() => setNotaAudio(undefined)}
                  className="p-1.5 text-rose-600 hover:bg-rose-100 rounded-lg"
                  aria-label="Eliminar audio"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Acción de IA */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={analyzing}
                onClick={handleAnalyzeAi}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-orange-400" />
                {analyzing
                  ? 'Analizando...'
                  : isOnline
                    ? 'Analizar con IA'
                    : 'Marcar Pendiente de IA'}
              </button>
              {aiStatus !== 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    setAiStatus('pending');
                    setAiMensaje('Marcada como Pendiente de IA.');
                  }}
                  className="py-2.5 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1"
                >
                  <Clock className="w-3.5 h-3.5" />
                  Para después
                </button>
              )}
            </div>

            {aiGravedad && (
              <div className="text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 inline-block">
                Gravedad sugerida (uso interno):{' '}
                <span className="uppercase">{aiGravedad}</span>
              </div>
            )}

            {aiMensaje && (
              <div
                className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 border ${
                  aiStatus === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : aiStatus === 'review'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiMensaje}</span>
              </div>
            )}
          </div>

          <hr className="border-slate-200" />

          {/* Campos del Excel */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha</label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Empresa</label>
              <input
                type="text"
                value={empresa}
                onChange={(e) => setEmpresa(e.target.value)}
                placeholder="Ej: Sodexo / Nexa / ..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Lugar Específico
            </label>
            <select
              value={lugarSelect}
              onChange={(e) => setLugarSelect(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">-- Seleccionar campamento --</option>
              {allPlaces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="__OTRO__">Otro (escribir manualmente)</option>
            </select>
            {lugarSelect === '__OTRO__' && (
              <div className="mt-2 space-y-2">
                <input
                  type="text"
                  value={lugarManual}
                  onChange={(e) => setLugarManual(e.target.value)}
                  placeholder="Escribe el lugar específico..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={saveNewPlace}
                    onChange={(e) => setSaveNewPlace(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600"
                  />
                  Guardar este lugar en mi lista para futuras inspecciones
                </label>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Descripción del Hallazgo
            </label>
            <textarea
              rows={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Descripción objetiva y técnica del hallazgo..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo</label>
            <div className="grid grid-cols-2 gap-2">
              {(['Condición subestándar', 'Acto subestándar'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setTipo(tipo === opt ? '' : opt)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition ${
                    tipo === opt
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Riesgo Crítico Asociado SSO / MA
            </label>
            <select
              value={riesgoAsociado}
              onChange={(e) => setRiesgoAsociado(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">-- Seleccionar riesgo --</option>
              {categories.map((cat) => {
                const items = activeRisks.filter((r) => r.categoria === cat);
                if (!items.length) return null;
                return (
                  <optgroup key={cat} label={cat}>
                    {items.map((r) => (
                      <option key={r.id} value={r.nombre}>
                        {r.nombre}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Acción Correctiva
            </label>
            <textarea
              rows={2}
              value={accionCorrectiva}
              onChange={(e) => setAccionCorrectiva(e.target.value)}
              placeholder="Acción concreta, medible y proporcional al riesgo..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Plazo de Cierre
              </label>
              <input
                type="date"
                value={plazoCierre}
                onChange={(e) => setPlazoCierre(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Estado</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as ObservationStatus)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
              >
                <option value="Abierto">Abierto</option>
                <option value="En proceso">En proceso</option>
                <option value="Cerrado">Cerrado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Responsable del levantamiento
            </label>
            <input
              type="text"
              value={responsable}
              onChange={(e) => setResponsable(e.target.value)}
              placeholder="Nombre o cargo del responsable"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          {/* Evidencia DESPUÉS */}
          <div className="space-y-2 pt-1">
            <label className="block text-sm font-semibold text-slate-800">
              Evidencia de la Acción Correctiva (DESPUÉS) — Opcional
            </label>
            {fotoDespues ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={fotoDespues.dataUrl}
                  alt="Evidencia después"
                  className="w-full max-h-56 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setFotoDespues(undefined)}
                  className="absolute top-2 right-2 p-2 rounded-full bg-slate-900/75 text-white"
                  aria-label="Quitar foto después"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-dashed border-emerald-400 bg-emerald-50 text-emerald-800 font-medium text-xs cursor-pointer">
                  <Camera className="w-4 h-4" />
                  {compressing === 'despues' ? 'Procesando...' : 'Foto después'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handlePhoto(e.target.files?.[0], 'despues')}
                  />
                </label>
                <label className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-700 font-medium text-xs cursor-pointer">
                  <ImageIcon className="w-4 h-4" />
                  Galería
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhoto(e.target.files?.[0], 'despues')}
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="py-3 px-4 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="flex-1 py-3 px-3 rounded-xl border border-orange-600 bg-white text-orange-700 font-semibold text-xs"
          >
            Guardar
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="flex-1 py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            Aprobar
          </button>
        </div>
      </div>
    </div>
  );
}
