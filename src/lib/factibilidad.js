import { hiloDe, puertosDe } from '@/lib/fibras';
import { distanciaAPolilineaM, distanciaM } from '@/lib/geometria';

// Primer puerto libre de una NAP (el de menor número) y el color de su hilo.
export function primerPuertoLibre(nap, ocupados) {
  const total = puertosDe(nap.tipo);
  for (let p = 1; p <= total; p++) {
    if (!ocupados?.has(p)) return { puerto: p, hilo: hiloDe(p) };
  }
  return null;
}

// Evalúa si un lugar (lat, lng) tiene factibilidad de servicio.
//  - factible:   hay una NAP con puerto libre dentro del alcance de la acometida.
//  - llena:      hay NAP dentro del alcance, pero ninguna con puerto libre.
//  - extension:  no hay NAP en el alcance; la más cercana con espacio está a menos de 3 veces el alcance.
//  - no:         todo está más lejos.
// Las distancias son en línea recta; el recorrido real del cable será algo mayor.
export function evaluarFactibilidad({ lat, lng, naps, ocupados, cables, alcance }) {
  const punto = [lat, lng];
  const candidatas = (naps || [])
    .filter((n) => n.lat != null && n.lng != null)
    .map((n) => {
      const total = puertosDe(n.tipo);
      const usados = ocupados?.get(n.id)?.size || 0;
      return {
        nap: n,
        distancia: distanciaM(punto, [n.lat, n.lng]),
        total,
        libres: Math.max(0, total - usados),
        libre: primerPuertoLibre(n, ocupados?.get(n.id)),
      };
    })
    .sort((a, b) => a.distancia - b.distancia);

  let cable = null;
  for (const c of cables || []) {
    if (!Array.isArray(c.puntos) || c.puntos.length < 2) continue;
    const d = distanciaAPolilineaM(punto, c.puntos);
    if (!cable || d < cable.distancia) cable = { cable: c, distancia: d };
  }

  const masCercana = candidatas[0] || null;
  const conEspacio = candidatas.find((c) => c.libres > 0) || null;

  let veredicto;
  if (!candidatas.length) veredicto = 'sin-datos';
  else if (conEspacio && conEspacio.distancia <= alcance) veredicto = 'factible';
  else if (masCercana.distancia <= alcance) veredicto = 'llena'; // hay NAP en el alcance, pero ninguna con puerto libre
  else if (conEspacio && conEspacio.distancia <= alcance * 3) veredicto = 'extension';
  else veredicto = 'no';

  return { veredicto, candidatas, masCercana, conEspacio, cable, alcance };
}
