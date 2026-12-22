import type { AppConfig, Inspection, Observation } from '../types/inspection';
import { addDaysIso, getAiAdapter } from './aiProvider';

export interface QueueProgress {
  current: number;
  total: number;
  obsNumero: number;
  statusText: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('quota') ||
    msg.includes('rate') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

async function analyzeWithRetry(
  fn: () => ReturnType<ReturnType<typeof getAiAdapter>['analyzeObservation']>,
  maxRetries = 3
) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt > maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const backoffMs = 1500 * Math.pow(2, attempt - 1); // 1.5s, 3s, 6s
      await sleep(backoffMs);
    }
  }
}

export async function processPendingObservationsQueue(params: {
  inspection: Inspection;
  config: AppConfig;
  campLugares: string[];
  onProgress: (progress: QueueProgress) => void;
  onSaveStep: (updatedInspection: Inspection) => Promise<void> | void;
}): Promise<Inspection> {
  const { inspection, config, campLugares, onProgress, onSaveStep } = params;
  const adapter = getAiAdapter(config.ai.provider);

  const pendingIndices = inspection.observaciones
    .map((o, idx) => ({ o, idx }))
    .filter(({ o }) => o.aiStatus === 'pending' || o.aiStatus === 'error')
    .map(({ idx }) => idx);

  const total = pendingIndices.length;
  let currentInspection = { ...inspection, observaciones: [...inspection.observaciones] };

  for (let step = 0; step < total; step++) {
    const idx = pendingIndices[step];
    const obs = currentInspection.observaciones[idx];

    onProgress({
      current: step + 1,
      total,
      obsNumero: obs.numero,
      statusText: `Interpretando Obs. ${String(obs.numero).padStart(2, '0')} (${step + 1}/${total})...`,
    });

    // Marcar como "Interpretando"
    currentInspection.observaciones[idx] = {
      ...obs,
      workflowStatus: 'Interpretando',
    };
    await onSaveStep({ ...currentInspection });

    try {
      const res = await analyzeWithRetry(() =>
        adapter.analyzeObservation(config.ai, {
          image: obs.fotoOriginal || obs.fotoMarcada || obs.fotoAntes,
          audio: obs.notaAudio,
          noteText: obs.notaTexto,
          campamento: currentInspection.campamento,
          lugarFijado: obs.lugarFijado || obs.lugarEspecifico,
          riskCatalog: config.riskCatalog,
          places: campLugares,
          recentCorrections: currentInspection.recentCorrections,
        })
      );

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

      const updatedObs: Observation = {
        ...obs,
        descripcion: res.descripcion || obs.descripcion,
        tipo: res.tipo || obs.tipo,
        riesgoAsociado: res.riesgoAsociado || obs.riesgoAsociado,
        accionCorrectiva: res.accionCorrectiva || obs.accionCorrectiva,
        plazoCierre:
          res.plazoSugeridoDias > 0
            ? addDaysIso(obs.fecha || currentInspection.fecha, res.plazoSugeridoDias)
            : obs.plazoCierre,
        lugarEspecifico: res.lugarEspecifico || obs.lugarEspecifico,
        empresa: res.empresa || obs.empresa,
        responsable: res.responsable || obs.responsable,
        aiGravedad: res.gravedad,
        aiStatus: needsReview ? 'review' : 'done',
        workflowStatus: 'Por revisar',
        aiMensaje: msgs.join(' ') || undefined,
        updatedAt: Date.now(),
      };

      currentInspection.observaciones[idx] = updatedObs;
    } catch (err) {
      currentInspection.observaciones[idx] = {
        ...obs,
        aiStatus: 'error',
        workflowStatus: 'Por revisar',
        aiMensaje: err instanceof Error ? err.message : 'Error al interpretar con IA.',
        updatedAt: Date.now(),
      };
    }

    const stillPending = currentInspection.observaciones.some(
      (o) => o.aiStatus === 'pending' || o.aiStatus === 'error'
    );
    currentInspection = {
      ...currentInspection,
      status: stillPending ? 'Pendiente de IA' : 'Por revisar',
    };
    await onSaveStep({ ...currentInspection });

    // Respetar límites de la API entre solicitudes
    if (step < total - 1) {
      await sleep(600);
    }
  }

  return currentInspection;
}
