export type InspectionStatus =
  | 'Borrador'
  | 'Pendiente de IA'
  | 'Por revisar'
  | 'Exportado';

export type ObservationWorkflowStatus =
  | 'Capturada'
  | 'Interpretando'
  | 'Por revisar'
  | 'Aprobada';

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
  dataUrl: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
}

export interface StoredAudio {
  dataUrl: string;
  mimeType: string;
  durationSec?: number;
}

export interface GpsCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface Observation {
  id: string;
  numero: number; // Correlativo dentro del cuaderno (1, 2, 3...)
  fecha: string; // YYYY-MM-DD
  hora?: string; // HH:mm
  empresa: string;
  lugarEspecifico: string;
  lugarFijado?: string;
  descripcion: string;
  tipo: ObservationType | '';
  riesgoAsociado: string;
  accionCorrectiva: string;
  plazoCierre: string;
  responsable: string;
  estado: ObservationStatus;
  workflowStatus: ObservationWorkflowStatus;
  notaTexto: string;
  notaAudio?: StoredAudio;
  fotoAntes?: StoredImage; // Compatibilidad / referencia principal (marcada)
  fotoOriginal?: StoredImage; // Sin marca de agua
  fotoMarcada?: StoredImage; // Con marca de agua (la que va al Excel)
  miniatura?: string; // JPEG liviano para listas
  sinMarcaOriginal?: boolean; // True si vino de galería
  gps?: GpsCoords | null;
  fotoDespues?: StoredImage;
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
  firma?: StoredImage;
}

export interface AiCorrectionExample {
  campo: 'tipo' | 'riesgoAsociado' | 'lugarEspecifico';
  propuesto: string;
  corregido: string;
  nota?: string;
}

export interface Inspection {
  id: string;
  nombre: string;
  campamento: string;
  lugarActivo?: string;
  nextObsNumber: number;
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
  exportedFilenames?: string[];
  recentCorrections?: AiCorrectionExample[];
  createdAt: number;
  updatedAt: number;
  exportedAt?: number;
}

export interface CampamentoConfig {
  id: string;
  nombre: string;
  lugares: string[];
}

export interface SavedSignature {
  id: string;
  nombre: string;
  cargo: string;
  firma: StoredImage; // PNG transparente
}

export interface RiskCatalogItem {
  id: string;
  categoria: 'Seguridad y salud' | 'Higiene y saneamiento' | 'Medio ambiente';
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
  defaultEmpresa: string;
  campamentos: CampamentoConfig[];
  riskCatalog: RiskCatalogItem[];
  customPlaces: string[];
  defaultResponsableInspeccion: string;
  savedSignatures: SavedSignature[];
  ai: AiConfig;
  customTemplateName?: string;
  customTemplateUpdatedAt?: number;
}
