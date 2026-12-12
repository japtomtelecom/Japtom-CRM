// Lectura de rutas desde archivos de Google Earth / Google My Maps (.kmz y .kml).
// Devuelve las líneas (recorridos de cable) y los puntos (marcadores) encontrados,
// con el nombre de la carpeta en la que estaban, para poder ordenarlas después.

// Interpreta el texto de un KML. Usa DOMParser, así que corre en el navegador.
export function parsearKml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un KML válido.');

  const textoDe = (el, etiqueta) => {
    for (const h of el.children) if (h.tagName === etiqueta) return (h.textContent || '').trim();
    return '';
  };
  const carpetaDe = (el) => {
    const partes = [];
    for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) {
      if (p.tagName === 'Folder' || p.tagName === 'Document') {
        const n = textoDe(p, 'name');
        if (n) partes.unshift(n);
      }
    }
    return partes.join(' / ');
  };
  const valido = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  // KML guarda "lng,lat,alt" separados por espacios o saltos de línea.
  const leerCoordenadas = (txt) =>
    (txt || '')
      .trim()
      .split(/\s+/)
      .map((t) => t.split(','))
      .map(([lo, la]) => [Number(la), Number(lo)])
      .filter(([la, lo]) => valido(la, lo));

  // Colores de línea definidos en el archivo (Google Earth los guarda como aabbggrr).
  // El blanco puro es el valor por defecto de Google Earth y no se ve en el mapa: se ignora.
  const aHex = (c) => {
    const m = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec((c || '').trim());
    if (!m) return null;
    const hex = `#${m[4]}${m[3]}${m[2]}`.toLowerCase();
    return hex === '#ffffff' ? null : hex;
  };
  const colorDeEstilo = (st) => {
    const ls = st.getElementsByTagName('LineStyle')[0];
    return ls ? aHex(textoDe(ls, 'color')) : null;
  };
  const estilos = new Map();
  for (const st of Array.from(doc.getElementsByTagName('Style'))) {
    const id = st.getAttribute('id');
    const c = colorDeEstilo(st);
    if (id && c) estilos.set(id, c);
  }
  for (const sm of Array.from(doc.getElementsByTagName('StyleMap'))) {
    const id = sm.getAttribute('id');
    for (const par of Array.from(sm.getElementsByTagName('Pair'))) {
      if (textoDe(par, 'key') !== 'normal') continue;
      const ref = textoDe(par, 'styleUrl').split('#').pop();
      if (id && estilos.has(ref)) estilos.set(id, estilos.get(ref));
    }
  }
  const colorDeMarca = (marca) => {
    for (const h of marca.children) if (h.tagName === 'Style') return colorDeEstilo(h);
    const ref = textoDe(marca, 'styleUrl').split('#').pop();
    return estilos.get(ref) || null;
  };

  const lineas = [];
  const puntos = [];
  for (const marca of Array.from(doc.getElementsByTagName('Placemark'))) {
    const color = colorDeMarca(marca);
    const nombre = textoDe(marca, 'name') || 'Sin nombre';
    const carpeta = carpetaDe(marca);

    const trozos = [];
    for (const ls of Array.from(marca.getElementsByTagName('LineString'))) {
      const c = ls.getElementsByTagName('coordinates')[0];
      if (c) trozos.push(leerCoordenadas(c.textContent));
    }
    // Recorridos grabados con GPS (extensión gx de Google Earth).
    for (const tr of Array.from(marca.getElementsByTagName('gx:Track'))) {
      const pts = Array.from(tr.getElementsByTagName('gx:coord'))
        .map((e) => (e.textContent || '').trim().split(/\s+/))
        .map(([lo, la]) => [Number(la), Number(lo)])
        .filter(([la, lo]) => valido(la, lo));
      trozos.push(pts);
    }
    trozos.forEach((pts, i) => {
      if (pts.length >= 2) {
        lineas.push({ nombre: trozos.length > 1 ? `${nombre} (${i + 1})` : nombre, carpeta, puntos: pts, color });
      }
    });

    for (const pt of Array.from(marca.getElementsByTagName('Point'))) {
      const c = pt.getElementsByTagName('coordinates')[0];
      const arr = c ? leerCoordenadas(c.textContent) : [];
      if (arr[0]) puntos.push({ nombre, carpeta, lat: arr[0][0], lng: arr[0][1] });
    }
  }
  return { lineas, puntos };
}

// Lee un archivo subido por el usuario: .kml, o .kmz (un zip que contiene el .kml).
export async function leerArchivoRutas(archivo) {
  const nombre = (archivo.name || '').toLowerCase();
  if (nombre.endsWith('.kml')) return parsearKml(await archivo.text());
  if (!nombre.endsWith('.kmz') && !nombre.endsWith('.zip')) throw new Error('Sube un archivo .kmz o .kml.');

  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await archivo.arrayBuffer());
  const kmls = Object.values(zip.files).filter((f) => !f.dir && f.name.toLowerCase().endsWith('.kml'));
  if (!kmls.length) throw new Error('El KMZ no contiene ningún archivo .kml.');

  const total = { lineas: [], puntos: [] };
  for (const f of kmls) {
    const r = parsearKml(await f.async('string'));
    total.lineas.push(...r.lineas);
    total.puntos.push(...r.puntos);
  }
  return total;
}
