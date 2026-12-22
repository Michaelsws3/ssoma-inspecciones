import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { InspectionEditor } from './components/InspectionEditor';
import { InspectionList } from './components/InspectionList';
import { NewNotebookModal } from './components/NewNotebookModal';
import { SettingsView } from './components/SettingsView';
import { DEFAULT_CONFIG } from './constants/defaults';
import {
  clearCustomTemplate,
  deleteInspection,
  exportBackupJson,
  getConfig,
  getStorageEstimate,
  importBackupJson,
  listInspections,
  saveConfig,
  saveCustomTemplate,
  saveInspection,
} from './services/db';
import { exportInspectionToXlsm } from './services/excelExporter';
import type { AppConfig, Inspection, InspectionTypeKey } from './types/inspection';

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
  const [showNewModal, setShowNewModal] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    usedMB: number;
    quotaMB: number;
    percent: number;
    isLow: boolean;
  } | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [exporting, setExporting] = useState(false);

  const refreshStorage = async () => {
    const info = await getStorageEstimate();
    setStorageInfo(info);
  };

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
      await refreshStorage();
    })();
  }, []);

  const activeInspection = inspections.find((i) => i.id === activeId) || null;
  const lastNotebook = inspections[0];

  const handleCreateNotebook = async (data: {
    campamento: string;
    tiposInspeccion: Record<InspectionTypeKey, boolean>;
    responsableArea: string;
    responsableInspeccion: string;
    numTrabajadores: string;
  }) => {
    const now = Date.now();
    const fecha = getLocalDateStr();
    const hora = getLocalTimeStr();
    const campCfg = config.campamentos.find((c) => c.nombre === data.campamento);

    const fresh: Inspection = {
      id: crypto.randomUUID(),
      nombre: `${data.campamento} · ${fecha}`,
      campamento: data.campamento,
      lugarActivo: campCfg?.lugares[0] || '',
      nextObsNumber: 1,
      fecha,
      hora,
      areaInspeccionada: data.campamento,
      responsableArea: data.responsableArea,
      responsableInspeccion: data.responsableInspeccion,
      numTrabajadores: data.numTrabajadores || '-',
      tiposInspeccion: data.tiposInspeccion,
      observaciones: [],
      participantes: [],
      status: 'Borrador',
      exportedFilenames: [],
      recentCorrections: [],
      createdAt: now,
      updatedAt: now,
    };

    await saveInspection(fresh);
    setInspections((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setShowNewModal(false);
    setScreen('edit');
    await refreshStorage();
  };

  const handleUpdateInspection = async (updated: Inspection) => {
    const withTimestamp = { ...updated, updatedAt: Date.now() };
    setInspections((prev) =>
      prev.map((i) => (i.id === withTimestamp.id ? withTimestamp : i))
    );
    await saveInspection(withTimestamp);
    await refreshStorage();
  };

  const handleDeleteInspection = async (id: string) => {
    await deleteInspection(id);
    setInspections((prev) => prev.filter((i) => i.id !== id));
    if (activeId === id) {
      setActiveId(null);
      setScreen('list');
    }
    await refreshStorage();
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

  const handleMoveObservation = async (obsId: string, targetNotebookId: string) => {
    if (!activeInspection) return;
    const obsToMove = activeInspection.observaciones.find((o) => o.id === obsId);
    const targetNb = inspections.find((i) => i.id === targetNotebookId);
    if (!obsToMove || !targetNb) return;

    const now = Date.now();
    const movedObs = {
      ...obsToMove,
      numero: targetNb.nextObsNumber || targetNb.observaciones.length + 1,
      updatedAt: now,
    };

    const updatedSource: Inspection = {
      ...activeInspection,
      observaciones: activeInspection.observaciones.filter((o) => o.id !== obsId),
      updatedAt: now,
    };

    const updatedTarget: Inspection = {
      ...targetNb,
      observaciones: [...targetNb.observaciones, movedObs],
      nextObsNumber: (targetNb.nextObsNumber || targetNb.observaciones.length) + 1,
      updatedAt: now,
    };

    await Promise.all([saveInspection(updatedSource), saveInspection(updatedTarget)]);
    setInspections((prev) =>
      prev.map((i) =>
        i.id === updatedSource.id
          ? updatedSource
          : i.id === updatedTarget.id
            ? updatedTarget
            : i
      )
    );
  };

  const handleExport = async (share: boolean) => {
    if (!activeInspection) return;

    const safeCamp = (activeInspection.campamento || activeInspection.areaInspeccionada || 'CerroLindo')
      .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 30);
    const baseFilename = `Inspeccion_${safeCamp}_${activeInspection.fecha || 'sin_fecha'}.xlsm`;
    const allExported = inspections.flatMap((i) => i.exportedFilenames || []);
    let suffix: string | undefined;

    if (allExported.includes(baseFilename)) {
      const entered = window.prompt(
        `Ya se exportó "${baseFilename}" hoy. Ingresa un sufijo para diferenciar este archivo:`,
        '2'
      );
      if (entered === null) return;
      suffix = entered.trim() || String(Date.now()).slice(-4);
    }

    setExporting(true);
    try {
      const { blob, filename } = await exportInspectionToXlsm(
        activeInspection,
        config,
        undefined,
        suffix
      );

      if (share && typeof navigator.share === 'function') {
        const file = new File([blob], filename, {
          type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: filename,
            text: `Reporte de inspección SSOMA — ${activeInspection.campamento}`,
            files: [file],
          });
        } else {
          downloadBlob(blob, filename);
        }
      } else {
        downloadBlob(blob, filename);
      }

      const prevNames = activeInspection.exportedFilenames || [];
      await handleUpdateInspection({
        ...activeInspection,
        status: 'Exportado',
        exportedAt: Date.now(),
        exportedFilenames: prevNames.includes(filename)
          ? prevNames
          : [...prevNames, filename],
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
          storageInfo={storageInfo}
          onNew={() => setShowNewModal(true)}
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
          otherNotebooks={inspections
            .filter((i) => i.id !== activeInspection.id)
            .map((i) => ({ id: i.id, nombre: i.nombre, campamento: i.campamento }))}
          config={config}
          isOnline={isOnline}
          exporting={exporting}
          onChange={handleUpdateInspection}
          onAddCustomPlace={handleAddCustomPlace}
          onMoveObservation={handleMoveObservation}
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
          onExportBackup={async () => {
            const json = await exportBackupJson();
            const blob = new Blob([json], { type: 'application/json' });
            downloadBlob(blob, `Respaldo_SSOMA_${getLocalDateStr()}.json`);
          }}
          onImportBackup={async (file) => {
            try {
              const text = await file.text();
              const { inspectionsCount } = await importBackupJson(text);
              const [loadedInspections, loadedConfig] = await Promise.all([
                listInspections(),
                getConfig(),
              ]);
              setInspections(loadedInspections);
              setConfig(loadedConfig);
              await refreshStorage();
              alert(`Respaldo restaurado (${inspectionsCount} cuadernos).`);
            } catch (err) {
              alert(err instanceof Error ? err.message : 'Error al restaurar respaldo.');
            }
          }}
          onBack={() => setScreen('list')}
        />
      )}

      {showNewModal && (
        <NewNotebookModal
          campamentos={config.campamentos}
          defaultResponsableInspeccion={config.defaultResponsableInspeccion}
          lastNotebook={
            lastNotebook
              ? {
                  responsableArea: lastNotebook.responsableArea,
                  responsableInspeccion: lastNotebook.responsableInspeccion,
                  numTrabajadores: lastNotebook.numTrabajadores,
                  tiposInspeccion: lastNotebook.tiposInspeccion,
                }
              : undefined
          }
          onCreate={handleCreateNotebook}
          onClose={() => setShowNewModal(false)}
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
