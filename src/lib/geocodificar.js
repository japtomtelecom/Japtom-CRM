import { CENTROS, parseCoordenadas } from '@/lib/ubicacion';

// Busca un lugar o dirección en OpenStreetMap (Nominatim). El servicio es gratuito pero
// para uso moderado: se llama solo cuando el usuario pulsa Buscar.
// En Bolivia muchas calles y números no están cargados, por eso también se aceptan
// coordenadas y enlaces de Google Maps (ver parseCoordenadas).
export async function buscarLugares(texto, ciudad) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', texto);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '6');
  url.searchParams.set('countrycodes', 'bo');
  url.searchParams.set('accept-language', 'es');
  const centro = CENTROS[ciudad];
  if (centro) {
    // Prioriza lo que está cerca de la ciudad elegida, sin excluir el resto.
    const [lat, lng] = centro;
    url.searchParams.set('viewbox', `${lng - 0.3},${lat + 0.3},${lng + 0.3},${lat - 0.3}`);
  }
  const r = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('El servicio de búsqueda no respondió. Prueba con coordenadas o marcando el lugar en el mapa.');
  const datos = await r.json();
  return datos.map((d) => ({ nombre: d.display_name, lat: Number(d.lat), lng: Number(d.lon) }));
}

// Interpreta lo que escribió el usuario: coordenadas / enlace largo de Google Maps, o un texto a buscar.
export function interpretarBusqueda(texto) {
  const t = (texto || '').trim();
  if (!t) return { tipo: 'vacio' };
  const punto = parseCoordenadas(t);
  if (punto) return { tipo: 'coordenadas', ...punto };
  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(t)) return { tipo: 'enlace-corto' };
  return { tipo: 'texto', texto: t };
}
