import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_CONFIG } from '../constants/defaults';
import type { AppConfig, Inspection } from '../types/inspection';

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

export async function listInspections(): Promise<Inspection[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('inspections', 'by-updated');
  return all.reverse();
}

export async function getInspection(id: string): Promise<Inspection | undefined> {
  const db = await getDB();
  return db.get('inspections', id);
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
  return {
    ...DEFAULT_CONFIG,
    ...stored,
    employer: {
      ...DEFAULT_CONFIG.employer,
      ...(stored.employer || {}),
    },
    ai: {
      ...DEFAULT_CONFIG.ai,
      ...(stored.ai || {}),
      model:
        !stored.ai?.model || stored.ai.model === 'gemini-2.5-flash'
          ? 'gemini-3.5-flash-lite'
          : stored.ai.model,
    },
    riskCatalog: stored.riskCatalog?.length ? stored.riskCatalog : DEFAULT_CONFIG.riskCatalog,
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

export async function getCustomTemplate(): Promise<{ name: string; buffer: ArrayBuffer; updatedAt: number } | undefined> {
  const db = await getDB();
  return db.get('templates', 'active');
}

export async function clearCustomTemplate(): Promise<void> {
  const db = await getDB();
  await db.delete('templates', 'active');
}
