import type { AiAnalysisResult, AiConfig } from '../types/inspection';
import {
  buildSsomaPrompt,
  validateAiResultAgainstCatalog,
  type AiAnalyzeInput,
  type AiProviderAdapter,
} from './aiProvider';

function extractBase64AndMime(dataUrl: string, fallbackMime: string) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (m) {
    return { mimeType: m[1].split(';')[0], data: m[2] };
  }
  return { mimeType: fallbackMime, data: dataUrl.split(',')[1] || '' };
}

function parseJsonResponse(raw: string): AiAnalysisResult {
  let text = raw.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  const parsed = JSON.parse(text);
  return {
    descripcion: typeof parsed.descripcion === 'string' ? parsed.descripcion : '',
    tipo:
      parsed.tipo === 'Acto subestándar' || parsed.tipo === 'Condición subestándar'
        ? parsed.tipo
        : 'Condición subestándar',
    riesgoAsociado: typeof parsed.riesgoAsociado === 'string' ? parsed.riesgoAsociado : '',
    accionCorrectiva:
      typeof parsed.accionCorrectiva === 'string' ? parsed.accionCorrectiva : '',
    plazoSugeridoDias:
      typeof parsed.plazoSugeridoDias === 'number' && parsed.plazoSugeridoDias >= 0
        ? parsed.plazoSugeridoDias
        : 3,
    gravedad:
      parsed.gravedad === 'bajo' || parsed.gravedad === 'medio' || parsed.gravedad === 'alto'
        ? parsed.gravedad
        : 'medio',
    lugarEspecifico:
      typeof parsed.lugarEspecifico === 'string' ? parsed.lugarEspecifico : '',
    empresa: typeof parsed.empresa === 'string' ? parsed.empresa : '',
    responsable: typeof parsed.responsable === 'string' ? parsed.responsable : '',
    revisar: Boolean(parsed.revisar),
    motivoRevision: typeof parsed.motivoRevision === 'string' ? parsed.motivoRevision : '',
    contradiccionNotaFoto: Boolean(parsed.contradiccionNotaFoto),
  };
}

export const geminiAdapter: AiProviderAdapter = {
  id: 'gemini',
  label: 'Google Gemini',
  defaultModel: 'gemini-3.5-flash-lite',
  suggestedModels: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-pro'],

  async testConnection(config: AiConfig) {
    if (!config.apiKey.trim()) {
      return { ok: false, message: 'Ingresa tu API key primero.' };
    }
    const model = config.model.trim() || this.defaultModel;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}?key=${encodeURIComponent(config.apiKey.trim())}`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        const msg = errBody?.error?.message || `Error HTTP ${resp.status}`;
        return { ok: false, message: msg };
      }
      const data = await resp.json();
      return {
        ok: true,
        message: `Conexión exitosa (${data.displayName || model}).`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? `Sin conexión o error de red: ${err.message}`
            : 'Error de red al probar conexión.',
      };
    }
  },

  async analyzeObservation(
    config: AiConfig,
    input: AiAnalyzeInput
  ): Promise<AiAnalysisResult> {
    if (!config.apiKey.trim()) {
      throw new Error('Configura tu API key de Gemini en Configuración antes de analizar.');
    }
    if (!input.image && !input.audio && !input.noteText.trim()) {
      throw new Error('Agrega al menos una foto o una nota (texto o voz) para analizar.');
    }

    const model = config.model.trim() || this.defaultModel;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

    const parts: Array<
      | { text: string }
      | { inline_data: { mime_type: string; data: string } }
    > = [{ text: buildSsomaPrompt(input) }];

    if (input.image) {
      const img = extractBase64AndMime(input.image.dataUrl, input.image.mimeType);
      parts.push({
        inline_data: { mime_type: img.mimeType, data: img.data },
      });
    }

    if (input.audio) {
      const aud = extractBase64AndMime(input.audio.dataUrl, input.audio.mimeType || 'audio/webm');
      parts.push({
        inline_data: { mime_type: aud.mimeType, data: aud.data },
      });
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      const msg = errBody?.error?.message || `Error de Gemini (HTTP ${resp.status})`;
      throw new Error(msg);
    }

    const data = await resp.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini no devolvió contenido en la respuesta.');
    }

    return validateAiResultAgainstCatalog(parseJsonResponse(rawText), input);
  },
};
