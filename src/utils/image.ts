import type { StoredImage } from '../types/inspection';

/**
 * Comprime una imagen en el navegador (máx. 1024px, JPEG 0.72) para ahorrar
 * espacio en IndexedDB y mantener liviano el archivo .xlsm exportado.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.72
): Promise<StoredImage> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(bitmapUrl);
    let { width, height } = img;

    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo para comprimir la imagen.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return {
      dataUrl,
      width,
      height,
      mimeType: 'image/jpeg',
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = src;
  });
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Convierte una imagen de firma (con fondo blanco/claro) a PNG con fondo transparente.
 */
export async function convertSignatureToTransparentPng(
  file: File,
  maxWidth = 500
): Promise<StoredImage> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(bitmapUrl);
    let { width, height } = img;
    if (width > maxWidth) {
      height = Math.round((height * maxWidth) / width);
      width = maxWidth;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen de firma.');

    ctx.drawImage(img, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // Si el píxel es claro (fondo papel), hacerlo transparente
      if (r > 210 && g > 210 && b > 210) {
        d[i + 3] = 0;
      } else {
        // Suavizar transparencia en bordes grises y oscurecer el trazo
        const lum = (r + g + b) / 3;
        if (lum > 160) {
          d[i + 3] = Math.round(((210 - lum) / 50) * 255);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
      mimeType: 'image/png',
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export interface WatermarkMetadata {
  fechaHora: string;
  campamento: string;
  lugar: string;
  obsNumero: number;
  gps?: { lat: number; lng: number } | null;
  sinMarcaOriginal?: boolean;
  agregarDatosEnGaleria?: boolean;
  labelPrefix?: string;
}

/**
 * Genera:
 * 1) fotoOriginal (JPEG comprimido máx 1024px sin marca)
 * 2) fotoMarcada (JPEG con marca de agua grabada en esquina inferior izquierda)
 * 3) miniatura (JPEG 240px para listas rápidas)
 */
export async function createWatermarkedBundle(
  source: Blob | HTMLVideoElement,
  meta: WatermarkMetadata,
  maxDimension = 1024,
  quality = 0.75
): Promise<{
  fotoOriginal: StoredImage;
  fotoMarcada: StoredImage;
  miniatura: string;
}> {
  let srcW = 0;
  let srcH = 0;
  let drawSource: CanvasImageSource;
  let objectUrl: string | null = null;

  if (source instanceof HTMLVideoElement) {
    srcW = source.videoWidth || 1280;
    srcH = source.videoHeight || 720;
    drawSource = source;
  } else {
    objectUrl = URL.createObjectURL(source);
    const img = await loadImage(objectUrl);
    srcW = img.width;
    srcH = img.height;
    drawSource = img;
  }

  try {
    let width = srcW;
    let height = srcH;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    // 1. Original comprimida
    const origCanvas = document.createElement('canvas');
    origCanvas.width = width;
    origCanvas.height = height;
    const origCtx = origCanvas.getContext('2d');
    if (!origCtx) throw new Error('No se pudo inicializar el lienzo.');
    origCtx.fillStyle = '#FFFFFF';
    origCtx.fillRect(0, 0, width, height);
    origCtx.drawImage(drawSource, 0, 0, width, height);

    const fotoOriginal: StoredImage = {
      dataUrl: origCanvas.toDataURL('image/jpeg', quality),
      width,
      height,
      mimeType: 'image/jpeg',
    };

    // 2. Con marca de agua en esquina inferior izquierda
    const markCanvas = document.createElement('canvas');
    markCanvas.width = width;
    markCanvas.height = height;
    const ctx = markCanvas.getContext('2d')!;
    ctx.drawImage(origCanvas, 0, 0);

    const obsLabel = `${meta.labelPrefix || ''}Obs. ${String(meta.obsNumero).padStart(2, '0')}`;
    const gpsText = meta.gps
      ? `GPS: ${meta.gps.lat.toFixed(5)}, ${meta.gps.lng.toFixed(5)}`
      : 'GPS no disponible';

    const lines: string[] = [];
    if (meta.sinMarcaOriginal) {
      lines.push('SIN MARCA DE AGUA ORIGINAL (GALERÍA)');
      if (meta.agregarDatosEnGaleria !== false) {
        lines.push(`${obsLabel} • ${meta.fechaHora}`);
        lines.push(`${meta.campamento}${meta.lugar ? ' · ' + meta.lugar : ''}`);
      }
    } else {
      lines.push(`${obsLabel} • ${meta.fechaHora}`);
      lines.push(`${meta.campamento}${meta.lugar ? ' · ' + meta.lugar : ''}`);
      lines.push(gpsText);
    }

    const fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.026));
    const lineHeight = Math.round(fontSize * 1.35);
    const padX = Math.round(fontSize * 0.75);
    const padY = Math.round(fontSize * 0.55);
    ctx.font = `bold ${fontSize}px system-ui, -apple-system, sans-serif`;

    const maxTextW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(width - 20, maxTextW + padX * 2);
    const boxH = lines.length * lineHeight + padY * 2;
    const margin = Math.max(10, Math.round(width * 0.018));
    const boxX = margin;
    const boxY = height - boxH - margin;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 8);
    ctx.fill();

    ctx.fillStyle = meta.sinMarcaOriginal ? '#FCD34D' : '#FFFFFF';
    lines.forEach((line, idx) => {
      if (meta.sinMarcaOriginal && idx > 0) ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        line,
        boxX + padX,
        boxY + padY + fontSize + idx * lineHeight - 2,
        boxW - padX * 2
      );
    });

    const fotoMarcada: StoredImage = {
      dataUrl: markCanvas.toDataURL('image/jpeg', quality),
      width,
      height,
      mimeType: 'image/jpeg',
    };

    // 3. Miniatura ligera (240px)
    const thumbMax = 240;
    const thumbScale = Math.min(thumbMax / width, thumbMax / height, 1);
    const tw = Math.round(width * thumbScale);
    const th = Math.round(height * thumbScale);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    thumbCanvas.getContext('2d')!.drawImage(markCanvas, 0, 0, tw, th);
    const miniatura = thumbCanvas.toDataURL('image/jpeg', 0.65);

    return { fotoOriginal, fotoMarcada, miniatura };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
