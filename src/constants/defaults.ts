import type {
  AppConfig,
  CampamentoConfig,
  InspectionTypeKey,
  RiskCatalogItem,
} from '../types/inspection';

export const APP_VERSION = 'v2.2.0-b';

export const DEFAULT_CAMP_LUGARES: string[] = [
  'Comedor',
  'Cocina',
  'Dormitorios',
  'SS.HH.',
  'Lavandería',
  'Tópico',
  'Oficinas',
  'Almacén',
  'Estacionamiento',
];

export const DEFAULT_CAMPAMENTOS: CampamentoConfig[] = [
  { id: 'camp-antena', nombre: 'ANTENA', lugares: [...DEFAULT_CAMP_LUGARES] },
  { id: 'camp-lomas', nombre: 'LOMAS', lugares: [...DEFAULT_CAMP_LUGARES] },
  { id: 'camp-golf', nombre: 'GOLF', lugares: [...DEFAULT_CAMP_LUGARES] },
  { id: 'camp-dinet', nombre: 'DINET / CCOI/ PAHUAYPITE', lugares: [...DEFAULT_CAMP_LUGARES] },
  { id: 'camp-iglu', nombre: 'IGLÚ MONUMENTAL / KM57', lugares: [...DEFAULT_CAMP_LUGARES] },
];

export const DEFAULT_PLACES: string[] = DEFAULT_CAMPAMENTOS.map((c) => c.nombre);

export const INSPECTION_TYPE_LABELS: { key: InspectionTypeKey; label: string }[] = [
  { key: 'gerencial', label: 'Inspección Gerencial' },
  { key: 'planeada', label: 'Inspección Planeada' },
  { key: 'no_planeada', label: 'Inspección No Planeada' },
  { key: 'csso', label: 'Inspección del CSSO' },
  { key: 'agenda_lider', label: 'Agenda Líder' },
  { key: 'otros', label: 'Otros' },
];

export const DEFAULT_INSPECTION_TYPES: Record<InspectionTypeKey, boolean> = {
  gerencial: false,
  planeada: false,
  no_planeada: true,
  csso: false,
  agenda_lider: false,
  otros: false,
};

export const DEFAULT_RISK_CATALOG: RiskCatalogItem[] = [
  // Seguridad y salud (11)
  { id: 'ss-1', categoria: 'Seguridad y salud', nombre: 'Caída a distinto nivel', activo: true },
  {
    id: 'ss-2',
    categoria: 'Seguridad y salud',
    nombre: 'Caída al mismo nivel (resbalones, tropiezos, orden y limpieza)',
    activo: true,
  },
  { id: 'ss-3', categoria: 'Seguridad y salud', nombre: 'Contacto eléctrico', activo: true },
  { id: 'ss-4', categoria: 'Seguridad y salud', nombre: 'Incendio o explosión', activo: true },
  { id: 'ss-5', categoria: 'Seguridad y salud', nombre: 'Golpes, atrapamiento o cortes', activo: true },
  { id: 'ss-6', categoria: 'Seguridad y salud', nombre: 'Riesgo ergonómico', activo: true },
  {
    id: 'ss-7',
    categoria: 'Seguridad y salud',
    nombre: 'Exposición a sustancias químicas',
    activo: true,
  },
  {
    id: 'ss-8',
    categoria: 'Seguridad y salud',
    nombre: 'Riesgo vehicular o de tránsito',
    activo: true,
  },
  { id: 'ss-9', categoria: 'Seguridad y salud', nombre: 'Falta o mal uso de EPP', activo: true },
  {
    id: 'ss-10',
    categoria: 'Seguridad y salud',
    nombre: 'Señalización deficiente o ausente',
    activo: true,
  },
  {
    id: 'ss-11',
    categoria: 'Seguridad y salud',
    nombre: 'Vías de evacuación obstruidas o equipos de emergencia deficientes',
    activo: true,
  },

  // Higiene y saneamiento (4)
  {
    id: 'hs-1',
    categoria: 'Higiene y saneamiento',
    nombre: 'Higiene de alimentos y cocina',
    activo: true,
  },
  {
    id: 'hs-2',
    categoria: 'Higiene y saneamiento',
    nombre: 'Saneamiento de servicios higiénicos, dormitorios o lavandería',
    activo: true,
  },
  { id: 'hs-3', categoria: 'Higiene y saneamiento', nombre: 'Agua de consumo', activo: true },
  { id: 'hs-4', categoria: 'Higiene y saneamiento', nombre: 'Plagas o vectores', activo: true },

  // Medio ambiente (4)
  {
    id: 'ma-1',
    categoria: 'Medio ambiente',
    nombre: 'Manejo inadecuado de residuos',
    activo: true,
  },
  {
    id: 'ma-2',
    categoria: 'Medio ambiente',
    nombre: 'Derrame o fuga de sustancias',
    activo: true,
  },
  {
    id: 'ma-3',
    categoria: 'Medio ambiente',
    nombre: 'Almacenamiento inadecuado de sustancias o combustibles',
    activo: true,
  },
  {
    id: 'ma-4',
    categoria: 'Medio ambiente',
    nombre: 'Afectación a flora, fauna o suelo',
    activo: true,
  },
];

export const DEFAULT_CONFIG: AppConfig = {
  employer: {
    razonSocial: 'Nexa Resources Perú S.A.A.',
    ruc: '20100110513',
    domicilio: 'Av. Circunvalación del Club G N° 170, Santiago de Surco - Lima',
    actividadEconomica: 'Minería',
    objetivoInspeccion:
      'Verificar el cumplimiento de los compromisos ambientales establecidos en los instrumentos de gestión ambiental (IGAs) aprobados así como en las disposiciones legales y en las normas internas de la Unidad Minera Cerro Lindo.',
  },
  defaultEmpresa: 'NEXA',
  campamentos: DEFAULT_CAMPAMENTOS,
  riskCatalog: DEFAULT_RISK_CATALOG,
  customPlaces: [],
  defaultResponsableInspeccion: '',
  savedSignatures: [],
  ai: {
    provider: 'gemini',
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
  },
};
