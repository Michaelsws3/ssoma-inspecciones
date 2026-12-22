import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { InspectionEditor } from './components/InspectionEditor';
import { InspectionList } from './components/InspectionList';
import { SettingsView } from './components/SettingsView';
import { DEFAULT_CONFIG, DEFAULT_INSPECTION_TYPES } from './constants/defaults';
import {
  clearCustomTemplate,
  deleteInspection,
  getConfig,
  listInspections,
  saveConfig,
  saveCustomTemplate,
  saveInspection,
} from './services/db';
import { exportInspectionToXlsm } from './services/excelExporter';
import type { AppConfig, Inspection } from './types/inspection';

type Screen = 'list' | 'edit' | 'settings';

function getLocalDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTimeStr(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function App() {
  const [screen, setScreen] = useState<Screen>('list');
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    (async () => {
      const [loadedInspections, loadedConfig] = await Promise.all([
        listInspections(),
        getConfig(),
      ]);
      setInspections(loadedInspections);
      setConfig(loadedConfig);
    })();
  }, []);

  const activeInspection = inspections.find((i) => i.id === activeId) || null;

  const handleNewInspection = async () => {
    const now = Date.now();
    const fresh: Inspection = {
      id: crypto.randomUUID(),
      fecha: getLocalDateStr(),
      hora: getLocalTimeStr(),
      areaInspeccionada: '',
      responsableArea: '',
      responsableInspeccion: config.defaultResponsableInspeccion || '',
      numTrabajadores: '-',
      tiposInspeccion: { ...DEFAULT_INSPECTION_TYPES },
      observaciones: [],
      participantes: [],
      status: 'Borrador',
      createdAt: now,
      updatedAt: now,
    };
    await saveInspection(fresh);
    setInspections((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setScreen('edit');
  };

  const handleUpdateInspection = async (updated: Inspection) => {
    const withTimestamp = { ...updated, updatedAt: Date.now() };
    setInspections((prev) =>
      prev.map((i) => (i.id === withTimestamp.id ? withTimestamp : i))
    );
    await saveInspection(withTimestamp);
  };

  const handleDeleteInspection = async (id: string) => {
    await deleteInspection(id);
    setInspections((prev) => prev.filter((i) => i.id !== id));
    if (activeId === id) {
      setActiveId(null);
      setScreen('list');
    }
  };

  const handleSaveConfig = async (next: AppConfig) => {
    setConfig(next);
    await saveConfig(next);
  };

  const handleAddCustomPlace = async (place: string) => {
    if (config.customPlaces.includes(place)) return;
    const next: AppConfig = {
      ...config,
      customPlaces: [...config.customPlaces, place],
    };
    await handleSaveConfig(next);
  };

  const handleUploadTemplate = async (file: File) => {
    const buffer = await file.arrayBuffer();
    await saveCustomTemplate(file.name, buffer);
    await handleSaveConfig({
      ...config,
      customTemplateName: file.name,
      customTemplateUpdatedAt: Date.now(),
    });
    alert('Plantilla actualizada correctamente.');
  };

  const handleResetTemplate = async () => {
    await clearCustomTemplate();
    await handleSaveConfig({
      ...config,
      customTemplateName: undefined,
      customTemplateUpdatedAt: undefined,
    });
    alert('Se restauró la plantilla oficial integrada.');
  };

  const handleExport = async (share: boolean) => {
    if (!activeInspection) return;
    setExporting(true);
    try {
      const { blob, filename } = await exportInspectionToXlsm(activeInspection, config);

      if (share && typeof navigator.share === 'function') {
        const file = new File([blob], filename, {
          type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: filename,
            text: `Reporte de inspección SSOMA — ${activeInspection.areaInspeccionada || 'Cerro Lindo'}`,
            files: [file],
          });
        } else {
          downloadBlob(blob, filename);
        }
      } else {
        downloadBlob(blob, filename);
      }

      await handleUpdateInspection({
        ...activeInspection,
        status: 'Exportado',
        exportedAt: Date.now(),
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        alert(err instanceof Error ? err.message : 'Error al exportar el archivo Excel.');
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {!isOnline && (
        <div className="bg-amber-500 text-slate-950 text-xs font-semibold px-3 py-1.5 flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5" />
          Sin señal — Todo se guarda localmente en tu dispositivo
        </div>
      )}

      {screen === 'list' && (
        <InspectionList
          inspections={inspections}
          onNew={handleNewInspection}
          onSelect={(id) => {
            setActiveId(id);
            setScreen('edit');
          }}
          onDelete={handleDeleteInspection}
          onOpenSettings={() => setScreen('settings')}
        />
      )}

      {screen === 'edit' && activeInspection && (
        <InspectionEditor
          inspection={activeInspection}
          config={config}
          isOnline={isOnline}
          exporting={exporting}
          onChange={handleUpdateInspection}
          onAddCustomPlace={handleAddCustomPlace}
          onExport={handleExport}
          onBack={() => setScreen('list')}
        />
      )}

      {screen === 'settings' && (
        <SettingsView
          config={config}
          onSaveConfig={handleSaveConfig}
          onUploadTemplate={handleUploadTemplate}
          onResetTemplate={handleResetTemplate}
          onBack={() => setScreen('list')}
        />
      )}
    </div>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default App;
