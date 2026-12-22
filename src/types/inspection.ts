export type InspectionStatus =
  | 'Borrador'
  | 'Pendiente de IA'
  | 'Por revisar'
  | 'Exportado';

export type ObservationStatus = 'Abierto' | 'Cerrado' | 'En proceso';

export type ObservationType = 'Condición subestándar' | 'Acto subestándar';

export type InspectionTypeKey =
  | 'gerencial'
  | 'planeada'
  | 'no_planeada'
  | 'csso'
  | 'agenda_lider'
  | 'otros';

export interface StoredImage {
  dataUrl: string; // JPEG comprimido (o PNG para firmas)
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
}

export interface StoredAudio {
  dataUrl: string;
  mimeType: string;
  durationSec?: number;
}

export interface Observation {
  id: string;
  fecha: string; // YYYY-MM-DD
  empresa: string;
  lugarEspecifico: string;
  descripcion: string;
  tipo: ObservationType | '';
  riesgoAsociado: string;
  accionCorrectiva: string;
  plazoCierre: string;
  responsable: string;
  estado: ObservationStatus;
  notaTexto: string;
  notaAudio?: StoredAudio;
  fotoAntes?: StoredImage;
  fotoDespues?: StoredImage;
  // Campos preparados para Etapa 2 (IA)
  aiStatus?: 'none' | 'pending' | 'done' | 'error' | 'review';
  aiGravedad?: 'bajo' | 'medio' | 'alto' | '';
  aiMensaje?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Participant {
  id: string;
  nombres: string;
  cargo: string;
  firma?: StoredImage; // PNG transparente en Etapa 3
}

export interface Inspection {
  id: string;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  areaInspeccionada: string;
  responsableArea: string;
  responsableInspeccion: string;
  numTrabajadores: string;
  tiposInspeccion: Record<InspectionTypeKey, boolean>;
  observaciones: Observation[];
  participantes: Participant[];
  status: InspectionStatus;
  createdAt: number;
  updatedAt: number;
  exportedAt?: number;
}

export interface RiskCatalogItem {
  id: string;
  categoria: 'Seguridad y salud' | 'Higiene y saneamiento (campamento)' | 'Medio ambiente';
  nombre: string;
  activo: boolean;
}

export interface EmployerConfig {
  razonSocial: string;
  ruc: string;
  domicilio: string;
  actividadEconomica: string;
  objetivoInspeccion: string;
}

export type AiProviderId = 'gemini';

export interface AiConfig {
  provider: AiProviderId;
  apiKey: string;
  model: string;
}

export interface AiAnalysisResult {
  descripcion: string;
  tipo: ObservationType;
  riesgoAsociado: string;
  accionCorrectiva: string;
  plazoSugeridoDias: number;
  gravedad: 'bajo' | 'medio' | 'alto';
  lugarEspecifico: string;
  empresa: string;
  responsable: string;
  revisar: boolean;
  motivoRevision: string;
  contradiccionNotaFoto: boolean;
}

export interface AppConfig {
  employer: EmployerConfig;
  riskCatalog: RiskCatalogItem[];
  customPlaces: string[];
  defaultResponsableInspeccion: string;
  ai: AiConfig;
  customTemplateName?: string;
  customTemplateUpdatedAt?: number;
}
