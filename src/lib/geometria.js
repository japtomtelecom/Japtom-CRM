// Cálculos sobre trazados: un trazado es una lista de puntos [lat, lng].
const RADIO_TIERRA_M = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;

// Distancia en metros entre dos puntos [lat, lng] (fórmula de haversine).
export function distanciaM(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function longitudM(puntos) {
  let total = 0;
  for (let i = 1; i < puntos.length; i++) total += distanciaM(puntos[i - 1], puntos[i]);
  return total;
}

export function centroide(puntos) {
  if (!puntos.length) return null;
  let la = 0;
  let lo = 0;
  for (const p of puntos) {
    la += p[0];
    lo += p[1];
  }
  return [la / puntos.length, lo / puntos.length];
}

export function formatearLargo(m) {
  if (m == null || Number.isNaN(Number(m))) return '—';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

// Redondea a 6 decimales (≈ 10 cm): suficiente para un mapa y más liviano de guardar.
export const redondear = (puntos) => puntos.map(([la, lo]) => [Number(la.toFixed(6)), Number(lo.toFixed(6))]);

// Quita puntos que casi no aportan (Douglas-Peucker). `tolM` es cuántos metros
// puede desviarse el trazado simplificado del original. Mantiene siempre los extremos.
export function simplificar(puntos, tolM = 1) {
  const n = puntos.length;
  if (n <= 2 || tolM <= 0) return puntos;
  // Proyección plana local (en metros) alrededor del primer punto.
  const lat0 = rad(puntos[0][0]);
  const xy = puntos.map(([la, lo]) => [rad(lo) * Math.cos(lat0) * RADIO_TIERRA_M, rad(la) * RADIO_TIERRA_M]);
  const mantener = new Uint8Array(n);
  mantener[0] = 1;
  mantener[n - 1] = 1;
  const pila = [[0, n - 1]];
  while (pila.length) {
    const [ini, fin] = pila.pop();
    let maxD = 0;
    let idx = -1;
    const [x1, y1] = xy[ini];
    const [x2, y2] = xy[fin];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const largo2 = dx * dx + dy * dy;
    for (let i = ini + 1; i < fin; i++) {
      const [x, y] = xy[i];
      let d;
      if (largo2 === 0) d = Math.hypot(x - x1, y - y1);
      else {
        const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / largo2));
        d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
      }
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tolM && idx > 0) {
      mantener[idx] = 1;
      pila.push([ini, idx], [idx, fin]);
    }
  }
  return puntos.filter((_, i) => mantener[i]);
}

// Distancia en metros desde un punto [lat, lng] hasta el tramo de recorrido más cercano
// de una línea (cable). Sirve para saber qué tan lejos pasa el cable más próximo.
export function distanciaAPolilineaM(punto, puntos) {
  if (!puntos || puntos.length === 0) return Infinity;
  if (puntos.length === 1) return distanciaM(punto, puntos[0]);
  const lat0 = rad(punto[0]);
  const aXY = ([la, lo]) => [rad(lo - punto[1]) * Math.cos(lat0) * RADIO_TIERRA_M, rad(la - punto[0]) * RADIO_TIERRA_M];
  let mejor = Infinity;
  let [x1, y1] = aXY(puntos[0]);
  for (let i = 1; i < puntos.length; i++) {
    const [x2, y2] = aXY(puntos[i]);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const largo2 = dx * dx + dy * dy;
    // el punto consultado es el (0, 0) de esta proyección local
    const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, (-x1 * dx - y1 * dy) / largo2));
    mejor = Math.min(mejor, Math.hypot(x1 + t * dx, y1 + t * dy));
    x1 = x2;
    y1 = y2;
  }
  return mejor;
}
