import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_CAMPAMENTOS, DEFAULT_CONFIG } from '../constants/defaults';
import type {
  AppConfig,
  Inspection,
  Observation,
  ObservationWorkflowStatus,
  RiskCatalogItem,
} from '../types/inspection';

interface SsomaDB extends DBSchema {
  inspections: {
    key: string;
    value: Inspection;
    indexes: { 'by-updated': number };
  };
  config: {
    key: string;
    value: AppConfig;
  };
  templates: {
    key: string;
    value: {
      id: string;
      name: string;
      buffer: ArrayBuffer;
      updatedAt: number;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<SsomaDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<SsomaDB>('ssoma-cl-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('inspections')) {
          const store = db.createObjectStore('inspections', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('config')) {
          db.createObjectStore('config');
        }
        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

function inferCampamento(raw: Partial<Inspection>): string {
  if (raw.campamento) return raw.campamento;
  const hay = `${raw.areaInspeccionada || ''} ${raw.observaciones?.[0]?.lugarEspecifico || ''}`.toUpperCase();
  for (const camp of DEFAULT_CAMPAMENTOS) {
    if (hay.includes(camp.nombre.split(' ')[0])) {
      return camp.nombre;
    }
  }
  return DEFAULT_CAMPAMENTOS[0].nombre;
}

export function migrateInspection(raw: Partial<Inspection>): {
  migrated: Inspection;
  changed: boolean;
} {
  let changed = false;
  const campamento = raw.campamento || inferCampamento(raw);
  if (!raw.campamento) changed = true;

  const nombre =
    raw.nombre ||
    raw.areaInspeccionada?.trim() ||
    `${campamento} · ${raw.fecha || 'Sin fecha'}`;
  if (!raw.nombre) changed = true;

  const rawObs = Array.isArray(raw.observaciones) ? raw.observaciones : [];
  const observaciones: Observation[] = rawObs.map((o, idx) => {
    const numero = typeof o.numero === 'number' ? o.numero : idx + 1;
    let workflowStatus: ObservationWorkflowStatus = o.workflowStatus;
    if (!workflowStatus) {
      changed = true;
      if (raw.status === 'Exportado') workflowStatus = 'Aprobada';
      else if (o.aiStatus === 'done' || o.aiStatus === 'review') workflowStatus = 'Por revisar';
      else workflowStatus = 'Capturada';
    }
    return {
      ...o,
      numero,
      workflowStatus,
      fotoMarcada: o.fotoMarcada || o.fotoAntes,
      fotoOriginal: o.fotoOriginal || o.fotoAntes,
    };
  });

  const nextObsNumber =
    typeof raw.nextObsNumber === 'number'
      ? Math.max(raw.nextObsNumber, observaciones.length + 1)
      : observaciones.length + 1;
  if (typeof raw.nextObsNumber !== 'number') changed = true;

  const migrated: Inspection = {
    id: raw.id || crypto.randomUUID(),
    nombre,
    campamento,
    lugarActivo: raw.lugarActivo,
    nextObsNumber,
    fecha: raw.fecha || '',
    hora: raw.hora || '',
    areaInspeccionada: raw.areaInspeccionada || campamento,
    responsableArea: raw.responsableArea || '',
    responsableInspeccion: raw.responsableInspeccion || '',
    numTrabajadores: raw.numTrabajadores || '-',
    tiposInspeccion: raw.tiposInspeccion || { ...DEFAULT_CONFIG.employer && {
      gerencial: false,
      planeada: false,
      no_planeada: true,
      csso: false,
      agenda_lider: false,
      otros: false,
    } },
    observaciones,
    participantes: Array.isArray(raw.participantes) ? raw.participantes : [],
    status: raw.status || 'Borrador',
    exportedFilenames: raw.exportedFilenames || [],
    recentCorrections: raw.recentCorrections || [],
    createdAt: raw.createdAt || Date.now(),
    updatedAt: raw.updatedAt || Date.now(),
    exportedAt: raw.exportedAt,
  };

  return { migrated, changed };
}

export async function listInspections(): Promise<Inspection[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('inspections', 'by-updated');
  const results: Inspection[] = [];
  for (const raw of all.reverse()) {
    const { migrated, changed } = migrateInspection(raw);
    if (changed) {
      await db.put('inspections', migrated);
    }
    results.push(migrated);
  }
  return results;
}

export async function getInspection(id: string): Promise<Inspection | undefined> {
  const db = await getDB();
  const raw = await db.get('inspections', id);
  if (!raw) return undefined;
  const { migrated, changed } = migrateInspection(raw);
  if (changed) await db.put('inspections', migrated);
  return migrated;
}

export async function saveInspection(inspection: Inspection): Promise<void> {
  const db = await getDB();
  await db.put('inspections', {
    ...inspection,
    updatedAt: Date.now(),
  });
}

export async function deleteInspection(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('inspections', id);
}

export async function getConfig(): Promise<AppConfig> {
  const db = await getDB();
  const stored = await db.get('config', 'main');
  if (!stored) {
    return structuredClone(DEFAULT_CONFIG);
  }

  // Migrar categoría antigua "Higiene y saneamiento (campamento)" si existiera
  const riskCatalog: RiskCatalogItem[] = (
    stored.riskCatalog?.length ? stored.riskCatalog : DEFAULT_CONFIG.riskCatalog
  ).map((r) => ({
    ...r,
    categoria:
      (r.categoria as string) === 'Higiene y saneamiento (campamento)'
        ? 'Higiene y saneamiento'
        : r.categoria,
  }));

  return {
    ...DEFAULT_CONFIG,
    ...stored,
    employer: {
      ...DEFAULT_CONFIG.employer,
      ...(stored.employer || {}),
    },
    defaultEmpresa: stored.defaultEmpresa ?? DEFAULT_CONFIG.defaultEmpresa,
    campamentos: stored.campamentos?.length
      ? stored.campamentos
      : structuredClone(DEFAULT_CONFIG.campamentos),
    savedSignatures: stored.savedSignatures || [],
    ai: {
      ...DEFAULT_CONFIG.ai,
      ...(stored.ai || {}),
      model:
        !stored.ai?.model || stored.ai.model === 'gemini-2.5-flash'
          ? 'gemini-3.5-flash-lite'
          : stored.ai.model,
    },
    riskCatalog,
    customPlaces: stored.customPlaces || [],
  };
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const db = await getDB();
  await db.put('config', config, 'main');
}

export async function saveCustomTemplate(name: string, buffer: ArrayBuffer): Promise<void> {
  const db = await getDB();
  await db.put('templates', {
    id: 'active',
    name,
    buffer,
    updatedAt: Date.now(),
  });
}

export async function getCustomTemplate(): Promise<
  { name: string; buffer: ArrayBuffer; updatedAt: number } | undefined
> {
  const db = await getDB();
  return db.get('templates', 'active');
}

export async function clearCustomTemplate(): Promise<void> {
  const db = await getDB();
  await db.delete('templates', 'active');
}

export async function getStorageEstimate(): Promise<{
  usedMB: number;
  quotaMB: number;
  percent: number;
  isLow: boolean;
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    if (!quota) return null;
    const usedMB = Math.round((usage / (1024 * 1024)) * 10) / 10;
    const quotaMB = Math.round(quota / (1024 * 1024));
    const percent = Math.round((usage / quota) * 100);
    return {
      usedMB,
      quotaMB,
      percent,
      isLow: percent >= 80,
    };
  } catch {
    return null;
  }
}

export async function exportBackupJson(): Promise<string> {
  const [inspections, config] = await Promise.all([listInspections(), getConfig()]);
  const safeConfig: AppConfig = {
    ...config,
    ai: {
      ...config.ai,
      apiKey: '', // Nunca exportar la API key en respaldos
    },
  };
  return JSON.stringify(
    {
      schema: 'ssoma-cl-backup-v1',
      exportedAt: new Date().toISOString(),
      config: safeConfig,
      inspections,
    },
    null,
    2
  );
}

export async function importBackupJson(jsonText: string): Promise<{
  inspectionsCount: number;
}> {
  const data = JSON.parse(jsonText);
  if (data?.schema !== 'ssoma-cl-backup-v1' || !Array.isArray(data.inspections)) {
    throw new Error('El archivo no es un respaldo válido de SSOMA Cerro Lindo.');
  }
  const db = await getDB();
  const currentConfig = await getConfig();

  if (data.config) {
    await saveConfig({
      ...currentConfig,
      ...data.config,
      ai: {
        ...currentConfig.ai,
        ...(data.config.ai || {}),
        // Conservar la API key local si ya estaba configurada
        apiKey: currentConfig.ai.apiKey || '',
      },
    });
  }

  let count = 0;
  for (const raw of data.inspections) {
    const { migrated } = migrateInspection(raw);
    await db.put('inspections', migrated);
    count++;
  }

  return { inspectionsCount: count };
}
