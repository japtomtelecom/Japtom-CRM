// Exportación de la red a un archivo de Google Earth (.kmz = .kml comprimido).
import { calcularEstadoServicio, ESTILOS_SERVICIO } from '@/components/EstadoServicio';
import { colorOcupacion, ESTILO_CABLE } from '@/lib/estilosMapa';
import { puertosDe } from '@/lib/fibras';
import { formatearLargo } from '@/lib/geometria';

const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// "#RRGGBB" → "ffBBGGRR" (así guarda los colores KML: alfa, azul, verde, rojo)
export function colorKml(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? `ff${m[3]}${m[2]}${m[1]}`.toLowerCase() : 'ffffffff';
}

const ICONO_CIRCULO = 'http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png';
const ICONO_CUADRO = 'http://maps.google.com/mapfiles/kml/shapes/placemark_square.png';
const ICONO_CASA = 'http://maps.google.com/mapfiles/kml/shapes/homegardenbusiness.png';

const estiloPunto = (id, icono, color, escala = 1.1) =>
  `<Style id="${id}"><IconStyle><color>${colorKml(color)}</color><scale>${escala}</scale><Icon><href>${icono}</href></Icon></IconStyle></Style>`;

const coords = (p) => `${p[1]},${p[0]},0`;
const descripcion = (lineas) => `<description><![CDATA[${lineas.filter(Boolean).join('<br>')}]]></description>`;

// Construye el texto KML. `datos` = { naps, usados (Map), nodos, cables, clientes, etiquetas (Map) }.
export function construirKml({ titulo, incluir, naps = [], usados = new Map(), nodos = [], cables = [], clientes = [], etiquetas = new Map() }) {
  const estilos = [];
  const carpetas = [];
  const estilosCable = new Set();

  const estiloCable = (c) => {
    const base = ESTILO_CABLE[c.tipo] || ESTILO_CABLE['Distribución'];
    const color = c.color || base.color;
    const id = `cable-${color.replace('#', '').toLowerCase()}-${base.weight}`;
    if (!estilosCable.has(id)) {
      estilosCable.add(id);
      estilos.push(`<Style id="${id}"><LineStyle><color>${colorKml(color)}</color><width>${base.weight}</width></LineStyle></Style>`);
    }
    return id;
  };

  if (incluir.nodos && nodos.some((n) => n.lat != null)) {
    estilos.push(estiloPunto('nodo', ICONO_CUADRO, '#12433A', 1.2));
    const marcas = nodos
      .filter((n) => n.lat != null)
      .map(
        (n) => `<Placemark><name>${esc(n.nombre)}</name>${descripcion([`${esc(n.tipo)} · ${esc(n.ciudad)}`, n.direccion && `📌 ${esc(n.direccion)}`, n.notas && `📝 ${esc(n.notas)}`])}<styleUrl>#nodo</styleUrl><Point><coordinates>${n.lng},${n.lat},0</coordinates></Point></Placemark>`
      );
    carpetas.push(`<Folder><name>Nodos (${marcas.length})</name>${marcas.join('')}</Folder>`);
  }

  if (incluir.naps && naps.some((n) => n.lat != null)) {
    const marcas = [];
    for (const n of naps.filter((x) => x.lat != null)) {
      const total = puertosDe(n.tipo);
      const u = usados.get(n.id) || 0;
      const color = colorOcupacion(u, total);
      const id = `nap-${color.replace('#', '').toLowerCase()}`;
      if (!estilos.some((e) => e.includes(`id="${id}"`))) estilos.push(estiloPunto(id, ICONO_CIRCULO, color));
      marcas.push(
        `<Placemark><name>${esc(n.nombre)} (${u}/${total})</name>${descripcion([`${esc(n.tipo)} · ${esc(n.ciudad)}`, `${u}/${total} puertos usados`, n.ubicacion && `📌 ${esc(n.ubicacion)}`, n.notas && `📝 ${esc(n.notas)}`])}<styleUrl>#${id}</styleUrl><Point><coordinates>${n.lng},${n.lat},0</coordinates></Point></Placemark>`
      );
    }
    carpetas.push(`<Folder><name>NAPs (${marcas.length})</name>${marcas.join('')}</Folder>`);
  }

  if (incluir.cables && cables.length) {
    const porTipo = new Map();
    for (const c of cables) {
      if (!Array.isArray(c.puntos) || c.puntos.length < 2) continue;
      const a = c.origen_id ? etiquetas.get(`${c.origen_tipo}:${c.origen_id}`) : null;
      const b = c.destino_id ? etiquetas.get(`${c.destino_tipo}:${c.destino_id}`) : null;
      const marca = `<Placemark><name>${esc(c.nombre)}</name>${descripcion([
        `${esc(c.tipo)}${c.hilos ? ` · ${c.hilos} hilos` : ''}${c.instalacion ? ` · ${esc(c.instalacion)}` : ''}`,
        `📏 ${formatearLargo(c.longitud_m)} · ${esc(c.ciudad)}`,
        (a || b) && `🔗 ${esc(a || '—')} → ${esc(b || '—')}`,
        c.notas && `📝 ${esc(c.notas)}`,
      ])}<styleUrl>#${estiloCable(c)}</styleUrl><LineString><tessellate>1</tessellate><coordinates>${c.puntos.map(coords).join(' ')}</coordinates></LineString></Placemark>`;
      if (!porTipo.has(c.tipo)) porTipo.set(c.tipo, []);
      porTipo.get(c.tipo).push(marca);
    }
    const sub = [...porTipo.entries()].map(([tipo, ms]) => `<Folder><name>${esc(tipo)} (${ms.length})</name>${ms.join('')}</Folder>`);
    if (sub.length) carpetas.push(`<Folder><name>Cables</name>${sub.join('')}</Folder>`);
  }

  if (incluir.clientes && clientes.some((c) => c.lat != null)) {
    for (const [clave, est] of Object.entries(ESTILOS_SERVICIO)) estilos.push(estiloPunto(`cli-${clave}`, ICONO_CASA, est.borde, 0.9));
    const marcas = clientes
      .filter((c) => c.lat != null)
      .map((c) => {
        const estado = calcularEstadoServicio({ activo: c.activo, retirado: c.estado_retiro === 'retirado', bloqueado: c.servicio_bloqueado });
        return `<Placemark><name>${esc(c.nombre)} (${esc(c.codigo)})</name>${descripcion([
          `Servicio: ${ESTILOS_SERVICIO[estado].etiqueta}`,
          c.telefono && `📞 ${esc(c.telefono)}`,
          c.direccion && `🏠 ${esc(c.direccion)}`,
        ])}<styleUrl>#cli-${estado}</styleUrl><Point><coordinates>${c.lng},${c.lat},0</coordinates></Point></Placemark>`;
      });
    carpetas.push(`<Folder><name>Clientes (${marcas.length})</name>${marcas.join('')}</Folder>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(titulo)}</name>${estilos.join('')}${carpetas.join('')}</Document></kml>`;
}

// Empaqueta el KML en un .kmz y lo descarga.
export async function descargarKmz(nombreArchivo, kml) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  zip.file('doc.kml', kml);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo.endsWith('.kmz') ? nombreArchivo : `${nombreArchivo}.kmz`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
