// Centro del mapa de cada ciudad (se usa cuando todavía no hay nada ubicado).
export const CENTROS = {
  'El Alto': [-16.5043, -68.1627],
  Tarija: [-21.5355, -64.7296],
  Copacabana: [-16.1664, -69.0866],
};

export const enlaceMapa = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
export const enlaceRuta = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
export const formatearCoordenadas = (lat, lng) => `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;

// Acepta lo que sale de Google Maps al copiar un punto o un enlace:
//   "-16.504300, -68.162700"   /   "-16.5043 -68.1627"
//   https://www.google.com/maps/@-16.5043,-68.1627,17z
//   https://www.google.com/maps/place/...!3d-16.5043!4d-68.1627
//   https://www.google.com/maps?q=-16.5043,-68.1627
// Devuelve { lat, lng } o null si no reconoce nada.
export function parseCoordenadas(texto) {
  const t = String(texto || '').trim();
  if (!t) return null;
  const n = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patrones = [
    new RegExp(`@${n},${n}`),
    new RegExp(`!3d${n}!4d${n}`),
    new RegExp(`[?&](?:q|ll|query|destination)=${n}(?:,|%2C)${n}`, 'i'),
    new RegExp(`^${n}\\s*[,;\\s]\\s*${n}$`),
  ];
  for (const re of patrones) {
    const m = re.exec(t);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}
