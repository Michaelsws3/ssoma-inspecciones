import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  Image as ImageIcon,
  Undo2,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import type { Inspection, Observation, StoredAudio } from '../types/inspection';
import { getCurrentGps } from '../utils/geo';
import { createWatermarkedBundle } from '../utils/image';

interface Props {
  inspection: Inspection;
  lugares: string[];
  defaultEmpresa: string;
  onSelectLugar: (lugar: string) => void;
  onCaptureObservation: (obs: Observation) => void;
  onUndoLast: () => void;
}

function getLocalDateStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getLocalTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatDateTimeWatermark(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} ${h}:${min}`;
}

export function QuickCaptureView({
  inspection,
  lugares,
  defaultEmpresa,
  onSelectLugar,
  onCaptureObservation,
  onUndoLast,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [camError, setCamError] = useState<string | null>(null);
  const [camReady, setCamReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('GPS listo');

  const [notaTexto, setNotaTexto] = useState('');
  const [notaAudio, setNotaAudio] = useState<StoredAudio | undefined>(undefined);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const activeLugar = inspection.lugarActivo || lugares[0] || '';

  // Iniciar cámara en vivo y pre-calentar GPS
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCamError('Tu navegador no soporta cámara en vivo. Usa el botón de cámara nativa.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCamReady(true);
        setCamError(null);
      } catch (err) {
        if (!cancelled) {
          const name = (err as Error)?.name;
          setCamError(
            name === 'NotAllowedError'
              ? 'Permiso de cámara denegado. Habilítalo en tu navegador o usa la cámara nativa.'
              : 'No se pudo abrir la cámara en vivo. Usa la cámara nativa.'
          );
        }
      }
    })();

    // Pre-calentar GPS en segundo plano
    getCurrentGps(3000).then(({ coords, error }) => {
      if (coords) setGpsStatus(`GPS: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`);
      else setGpsStatus(error || 'GPS no disponible');
    });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const showSavedFlash = (obsNum: number) => {
    setFlashMsg(`Obs. ${String(obsNum).padStart(2, '0')} guardada`);
    setTimeout(() => setFlashMsg(null), 1800);
  };

  const finalizeObservation = async (
    source: Blob | HTMLVideoElement,
    fromGallery: boolean
  ) => {
    setCapturing(true);
    try {
      const obsNum = inspection.nextObsNumber || inspection.observaciones.length + 1;
      const { coords, error } = await getCurrentGps(2500);
      if (coords) setGpsStatus(`GPS: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`);
      else if (error) setGpsStatus(error);

      let agregarDatosEnGaleria = true;
      if (fromGallery) {
        agregarDatosEnGaleria = window.confirm(
          'Esta foto es de galería (se marcará "SIN MARCA DE AGUA ORIGINAL"). ¿Deseas agregar también fecha, campamento y lugar del cuaderno?'
        );
      }

      const bundle = await createWatermarkedBundle(source, {
        fechaHora: formatDateTimeWatermark(),
        campamento: inspection.campamento,
        lugar: activeLugar,
        obsNumero: obsNum,
        gps: coords,
        sinMarcaOriginal: fromGallery,
        agregarDatosEnGaleria,
      });

      const now = Date.now();
      const obs: Observation = {
        id: crypto.randomUUID(),
        numero: obsNum,
        fecha: getLocalDateStr(),
        hora: getLocalTimeStr(),
        empresa: defaultEmpresa || 'NEXA',
        lugarEspecifico: activeLugar,
        lugarFijado: activeLugar,
        descripcion: '',
        tipo: '',
        riesgoAsociado: '',
        accionCorrectiva: '',
        plazoCierre: '',
        responsable: '',
        estado: 'Abierto',
        workflowStatus: 'Capturada',
        notaTexto: notaTexto.trim(),
        notaAudio,
        fotoOriginal: bundle.fotoOriginal,
        fotoMarcada: bundle.fotoMarcada,
        fotoAntes: bundle.fotoMarcada,
        miniatura: bundle.miniatura,
        sinMarcaOriginal: fromGallery,
        gps: coords,
        aiStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      onCaptureObservation(obs);
      setNotaTexto('');
      setNotaAudio(undefined);
      showSavedFlash(obsNum);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al guardar la captura.');
    } finally {
      setCapturing(false);
    }
  };

  const handleLiveCapture = async () => {
    if (!videoRef.current || !camReady || capturing) return;
    await finalizeObservation(videoRef.current, false);
  };

  const handleFileCapture = async (file: File | undefined, fromGallery: boolean) => {
    if (!file || capturing) return;
    await finalizeObservation(file, fromGallery);
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (recording) return;
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            setNotaAudio({
              dataUrl: reader.result,
              mimeType: blob.type,
              durationSec: recordSecs,
            });
          }
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSecs(0);

      let secs = 0;
      timerRef.current = window.setInterval(() => {
        secs += 1;
        setRecordSecs(secs);
        if (secs >= 15) {
          stopRecording();
        }
      }, 1000);
    } catch {
      setMicError('Permiso de micrófono denegado o no disponible.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Visor de cámara */}
      <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 aspect-[4/3] flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${camReady ? 'block' : 'hidden'}`}
        />

        {!camReady && (
          <div className="p-5 text-center space-y-3 text-slate-200">
            <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-xs leading-relaxed">
              {camError || 'Iniciando cámara...'}
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-bold cursor-pointer">
              <Camera className="w-4 h-4" />
              Abrir cámara del celular
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFileCapture(e.target.files?.[0], false);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}

        {/* Indicadores superiores sobre el visor */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
          <span className="px-2.5 py-1 rounded-full bg-slate-950/75 text-white text-[11px] font-bold">
            Obs. {String(inspection.nextObsNumber || 1).padStart(2, '0')}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-950/75 text-slate-200 text-[10px] font-medium">
            {gpsStatus}
          </span>
        </div>

        {/* Confirmación instantánea al guardar */}
        {flashMsg && (
          <div className="absolute inset-0 bg-emerald-600/35 flex items-center justify-center pointer-events-none">
            <div className="bg-emerald-700 text-white px-4 py-2.5 rounded-2xl font-bold text-sm flex items-center gap-2 shadow-lg">
              <CheckCircle2 className="w-5 h-5" />
              {flashMsg}
            </div>
          </div>
        )}
      </div>

      {/* Fila deslizable de lugares fijados */}
      <div className="space-y-1">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-orange-600" />
            Lugar fijado ({inspection.campamento})
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1.5 -mx-1 px-1">
          {lugares.map((lug) => {
            const active = activeLugar === lug;
            return (
              <button
                key={lug}
                type="button"
                onClick={() => onSelectLugar(lug)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition shrink-0 ${
                  active
                    ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 active:bg-slate-100'
                }`}
              >
                {lug}
              </button>
            );
          })}
        </div>
      </div>

      {/* Controles principales: Micrófono (mantener presionado), Disparo grande, Galería */}
      <div className="grid grid-cols-4 gap-2.5 items-center">
        <button
          type="button"
          onPointerDown={startRecording}
          onPointerUp={stopRecording}
          onPointerLeave={stopRecording}
          onPointerCancel={stopRecording}
          className={`py-4 rounded-2xl border flex flex-col items-center justify-center gap-1 text-[11px] font-bold select-none transition ${
            recording
              ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
              : notaAudio
                ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                : 'bg-white text-slate-700 border-slate-300 active:bg-slate-100'
          }`}
        >
          <Mic className="w-5 h-5" />
          {recording ? `${recordSecs}s / 15s` : notaAudio ? 'Audio listo' : 'Mantener voz'}
        </button>

        <button
          type="button"
          disabled={!camReady || capturing}
          onClick={handleLiveCapture}
          className="col-span-2 py-4 rounded-2xl bg-orange-600 hover:bg-orange-700 active:scale-95 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition"
        >
          <Camera className="w-6 h-6" />
          {capturing ? 'Guardando...' : 'Capturar'}
        </button>

        <label className="py-4 rounded-2xl border border-slate-300 bg-white text-slate-700 flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer active:bg-slate-100">
          <ImageIcon className="w-5 h-5" />
          Galería
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFileCapture(e.target.files?.[0], true);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {micError && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {micError}
        </p>
      )}

      {notaAudio && (
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-2">
          <audio controls src={notaAudio.dataUrl} className="h-8 flex-1" />
          <button
            type="button"
            onClick={() => setNotaAudio(undefined)}
            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
            aria-label="Descartar audio"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Nota corta opcional */}
      <input
        type="text"
        value={notaTexto}
        onChange={(e) => setNotaTexto(e.target.value)}
        placeholder="Nota rápida opcional (antes de tomar la foto)..."
        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
      />

      {/* Contador y Deshacer última */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl px-4 py-2.5">
        <span className="text-xs font-bold text-slate-700">
          Total en cuaderno: {inspection.observaciones.length}{' '}
          {inspection.observaciones.length === 1 ? 'observación' : 'observaciones'}
        </span>
        {inspection.observaciones.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('¿Deshacer la última observación capturada?')) {
                onUndoLast();
              }
            }}
            className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-xl flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Deshacer última
          </button>
        )}
      </div>
    </div>
  );
}
