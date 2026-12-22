import type { GpsCoords } from '../types/inspection';

let lastKnownCoords: GpsCoords | null = null;
let lastKnownAt = 0;

export async function getCurrentGps(timeoutMs = 3500): Promise<{
  coords: GpsCoords | null;
  error?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { coords: null, error: 'GPS no soportado en este navegador' };
  }

  // Usar caché reciente (últimos 45 s) si ya tenemos lectura fresca para no frenar la captura
  if (lastKnownCoords && Date.now() - lastKnownAt < 45_000) {
    return { coords: lastKnownCoords };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GpsCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        };
        lastKnownCoords = coords;
        lastKnownAt = Date.now();
        resolve({ coords });
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Permiso de ubicación denegado'
            : 'GPS no disponible';
        resolve({ coords: lastKnownCoords, error: msg });
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 60_000,
      }
    );
  });
}
