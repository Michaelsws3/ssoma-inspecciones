import type {
  AiAnalysisResult,
  AiConfig,
  AiCorrectionExample,
  AiProviderId,
  RiskCatalogItem,
  StoredAudio,
  StoredImage,
} from '../types/inspection';
import { geminiAdapter } from './geminiAdapter';

export interface AiAnalyzeInput {
  image?: StoredImage;
  audio?: StoredAudio;
  noteText: string;
  campamento?: string;
  lugarFijado?: string;
  riskCatalog: RiskCatalogItem[];
  places: string[];
  recentCorrections?: AiCorrectionExample[];
}

export interface AiProviderAdapter {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  suggestedModels: string[];
  testConnection(config: AiConfig): Promise<{ ok: boolean; message: string }>;
  analyzeObservation(config: AiConfig, input: AiAnalyzeInput): Promise<AiAnalysisResult>;
}

const ADAPTERS: Record<AiProviderId, AiProviderAdapter> = {
  gemini: geminiAdapter,
};

export function getAiAdapter(provider: AiProviderId): AiProviderAdapter {
  return ADAPTERS[provider] || geminiAdapter;
}

export function listAiProviders(): AiProviderAdapter[] {
  return Object.values(ADAPTERS);
}

export function buildSsomaPrompt(input: AiAnalyzeInput): string {
  const activeRisks = input.riskCatalog
    .filter((r) => r.activo)
    .map((r) => `- [${r.categoria}] ${r.nombre}`)
    .join('\n');

  const placesList = input.places.length ? input.places.join(', ') : '(sin lugares configurados)';
  const campInfo = input.campamento ? input.campamento : '(no especificado)';
  const fixedPlace = input.lugarFijado ? input.lugarFijado : '(sin lugar fijado)';

  const correctionsBlock =
    input.recentCorrections && input.recentCorrections.length > 0
      ? `\nEJEMPLOS DE CORRECCIONES RECIENTES DEL INSPECTOR EN ESTE CUADERNO (ajusta tu criterio a estas preferencias):\n${input.recentCorrections
          .slice(-5)
          .map(
            (c, i) =>
              `${i + 1}. Campo "${c.campo}": la IA propuso "${c.propuesto}" → el inspector corrigió a "${c.corregido}"${
                c.nota ? ` (nota: "${c.nota}")` : ''
              }`
          )
          .join('\n')}\n`
      : '';

  return `Eres un inspector SSOMA con experiencia en campamentos mineros en Perú (Unidad Minera Cerro Lindo).
Analiza la foto adjunta (si existe) y la nota del inspector (texto y/o audio adjunto) y devuelve ÚNICAMENTE un objeto JSON válido con la siguiente estructura exacta:

{
  "descripcion": "string (1 a 2 frases, objetiva y técnica, solo lo que se ve o se dice; sin culpar a personas por su nombre)",
  "tipo": "Condición subestándar" | "Acto subestándar",
  "riesgoAsociado": "string (DEBE ser exactamente uno de los nombres del catálogo de abajo, o cadena vacía \"\" si ninguno calza)",
  "accionCorrectiva": "string (concreta, medible y proporcional al riesgo)",
  "plazoSugeridoDias": number (entero orientativo según gravedad: alto=1, medio=3, bajo=7),
  "gravedad": "bajo" | "medio" | "alto",
  "lugarEspecifico": "string (SOLO cambia el lugar fijado si la nota menciona otro lugar o la foto muestra con claridad uno distinto de la lista; si no, devuelve exactamente el lugar fijado: \"${fixedPlace}\")",
  "empresa": "string (solo si la nota menciona una empresa distinta; si no, \"\")",
  "responsable": "string (solo si la nota menciona un responsable; si no, \"\")",
  "revisar": boolean,
  "motivoRevision": "string (vacío si revisar=false; explica si la imagen es borrosa, no se entiende, ningún riesgo calza o si la nota contradice la foto)",
  "contradiccionNotaFoto": boolean
}

CONTEXTO DEL RECORRIDO ACTUAL:
- Campamento: ${campInfo}
- Lugar fijado actualmente por el inspector: ${fixedPlace}
- Lugares válidos de este campamento: [${placesList}]

CRITERIOS PARA "tipo" (elegir uno):
- "Condición subestándar": situación o estado físico inseguro del entorno, equipo, instalación o infraestructura.
- "Acto subestándar": acción u omisión insegura de una persona (no usar EPP, mala manipulación, no respetar señalización).
- Si la foto no muestra a nadie actuando, proponer "Condición subestándar", salvo que la nota diga lo contrario.

CATÁLOGO DE RIESGOS ASOCIADOS (elige exactamente uno de los nombres, o "" y marca revisar=true si ninguno calza):
${activeRisks}
${correctionsBlock}
REGLAS ESTRICTAS:
1. No inventes datos ni normas; no cites artículos ni números de reglamentos legales.
2. Si la imagen es borrosa o no se entiende y no hay nota suficiente, devuelve revisar=true con el motivo.
3. Si la nota contradice la foto, prevalece la nota, marca contradiccionNotaFoto=true y revisar=true explicando la contradicción en motivoRevision.
4. No atribuyas culpa a personas por su nombre en descripcion ni en accionCorrectiva.

Nota de texto del inspector: ${input.noteText.trim() ? `"${input.noteText.trim()}"` : '(sin nota de texto)'}`;
}

export function validateAiResultAgainstCatalog(
  res: AiAnalysisResult,
  input: AiAnalyzeInput
): AiAnalysisResult {
  const activeNames = new Set(
    input.riskCatalog.filter((r) => r.activo).map((r) => r.nombre.trim())
  );

  let riesgo = res.riesgoAsociado.trim();
  let revisar = res.revisar;
  let motivo = res.motivoRevision;

  if (riesgo && !activeNames.has(riesgo)) {
    // Buscar coincidencia insensible a mayúsculas/acentos
    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const match = Array.from(activeNames).find((n) => norm(n) === norm(riesgo));
    if (match) {
      riesgo = match;
    } else {
      riesgo = '';
      revisar = true;
      motivo = motivo
        ? `${motivo} El riesgo propuesto no estaba en el catálogo.`
        : 'Ningún riesgo del catálogo calzó exactamente; selecciona uno.';
    }
  }

  const lugarFinal = res.lugarEspecifico.trim() || input.lugarFijado || '';

  return {
    ...res,
    riesgoAsociado: riesgo,
    lugarEspecifico: lugarFinal,
    revisar,
    motivoRevision: motivo,
  };
}

export function addDaysIso(baseIsoDate: string, days: number): string {
  const parts = baseIsoDate.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + Math.max(0, Math.round(days)));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
