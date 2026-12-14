// Estilos del mapa que también usa la exportación a KMZ. Sin Leaflet: así se puede
// importar desde cualquier parte, incluido el servidor.

// Color de la NAP según cuántos puertos le quedan libres.
export function colorOcupacion(usados, total) {
  const libres = total - usados;
  if (libres <= 0) return '#D64545'; // llena
  if (libres / total <= 0.25) return '#E0A800'; // casi llena
  return '#2E9E5B'; // con espacio
}

// Estilo de línea de cada tipo de cable.
export const ESTILO_CABLE = {
  Troncal: { color: '#C62828', weight: 5 },
  'Distribución': { color: '#1565C0', weight: 3.5 },
  Acometida: { color: '#7B8794', weight: 2.2 },
};
