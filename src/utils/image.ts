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
