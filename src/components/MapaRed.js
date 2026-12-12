'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { puertosDe } from '@/lib/fibras';
import { CENTROS, enlaceMapa, enlaceRuta } from '@/lib/ubicacion';
import { formatearLargo } from '@/lib/geometria';

const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

const iconoNap = (usados, total) =>
  L.divIcon({
    className: '',
    html: `<div style="width:38px;height:38px;border-radius:999px;background:${colorOcupacion(usados, total)};border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45);color:#fff;font:700 12px/32px system-ui,sans-serif;text-align:center">${usados}/${total}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -19],
  });

const EMOJI_NODO = { OLT: '📡', Router: '🛜', Torre: '🗼', Otro: '📍' };
const iconoNodo = (tipo) =>
  L.divIcon({
    className: '',
    html: `<div style="width:36px;height:36px;border-radius:8px;background:#12433A;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45);font-size:18px;line-height:30px;text-align:center">${EMOJI_NODO[tipo] || '📍'}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });

const enlaces = (lat, lng) =>
  `<a href="${enlaceMapa(lat, lng)}" target="_blank" rel="noreferrer">🗺️ Abrir en Google Maps</a> · <a href="${enlaceRuta(lat, lng)}" target="_blank" rel="noreferrer">🚗 Cómo llegar</a>`;

function popupNap(n, usados, total) {
  return `<div style="min-width:190px;line-height:1.5">
    <strong style="font-size:15px">${esc(n.nombre)}</strong> <span style="color:#666">· ${esc(n.tipo)}</span><br>
    📍 ${esc(n.ciudad)} · ${usados}/${total} puertos usados<br>
    ${n.ubicacion ? `📌 ${esc(n.ubicacion)}<br>` : ''}
    <a href="/naps?q=${encodeURIComponent(n.nombre)}">🔌 Ver esquema</a><br>
    ${enlaces(n.lat, n.lng)}
  </div>`;
}

function popupNodo(n) {
  return `<div style="min-width:190px;line-height:1.5">
    <strong style="font-size:15px">${esc(n.nombre)}</strong> <span style="color:#666">· ${esc(n.tipo)}</span><br>
    📍 ${esc(n.ciudad)}<br>
    ${n.direccion ? `📌 ${esc(n.direccion)}<br>` : ''}
    ${n.notas ? `📝 ${esc(n.notas)}<br>` : ''}
    ${enlaces(n.lat, n.lng)}
  </div>`;
}

function popupCable(c, etiquetas) {
  const a = c.origen_id ? etiquetas.get(`${c.origen_tipo}:${c.origen_id}`) : null;
  const b = c.destino_id ? etiquetas.get(`${c.destino_tipo}:${c.destino_id}`) : null;
  return `<div style="min-width:190px;line-height:1.5">
    <strong style="font-size:15px">${esc(c.nombre)}</strong><br>
    〰️ ${esc(c.tipo)}${c.hilos ? ` · ${c.hilos} hilos` : ''}${c.instalacion ? ` · ${esc(c.instalacion)}` : ''}<br>
    📏 ${formatearLargo(c.longitud_m)}<br>
    ${a || b ? `🔗 ${esc(a || '—')} → ${esc(b || '—')}<br>` : ''}
    ${c.notas ? `📝 ${esc(c.notas)}<br>` : ''}
  </div>`;
}

// Mapa (OpenStreetMap + Leaflet) con las NAP, los nodos y los cables.
// - Los administradores pueden arrastrar un punto para corregirlo.
// - Con `colocando` activo, un toque en el mapa ubica el punto elegido.
// - Con `dibujando` activo, cada toque agrega un punto del cable; si se toca
//   cerca de una NAP o un nodo, el punto se pega a él.
export default function MapaRed({
  ciudad,
  naps,
  usados,
  nodos,
  cables,
  etiquetas,
  mostrarNaps,
  mostrarNodos,
  mostrarCables,
  ocultarCable,
  isAdmin,
  editarPosiciones,
  colocando,
  dibujando,
  borrador,
  enfocar,
  onColocar,
  onMover,
  onPuntoDibujo,
}) {
  const contenedor = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const capaBorrador = useRef(null);
  const marcadores = useRef(new Map());
  const lineasMapa = useRef(new Map());
  const ultimoEncuadre = useRef('');
  const vivo = useRef({ colocando, dibujando, onColocar, onMover, onPuntoDibujo });
  vivo.current = { colocando, dibujando, onColocar, onMover, onPuntoDibujo };

  // El mapa se crea una sola vez.
  useEffect(() => {
    const centro = CENTROS[ciudad] || CENTROS['El Alto'];
    const m = L.map(contenedor.current, { preferCanvas: true }).setView(centro, 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    capa.current = L.layerGroup().addTo(m);
    m.on('click', (e) => {
      const v = vivo.current;
      if (v.dibujando) {
        // Si se toca cerca de una NAP o un nodo, el punto se pega a él.
        let lat = e.latlng.lat;
        let lng = e.latlng.lng;
        let snap = null;
        let mejor = 24; // píxeles
        for (const [clave, mk] of marcadores.current) {
          const d = m.latLngToContainerPoint(mk.getLatLng()).distanceTo(e.containerPoint);
          if (d < mejor) {
            mejor = d;
            const ll = mk.getLatLng();
            lat = ll.lat;
            lng = ll.lng;
            const [tipo, id] = clave.split(':');
            snap = { tipo, id };
          }
        }
        v.onPuntoDibujo?.(lat, lng, snap);
        return;
      }
      if (v.colocando) v.onColocar(e.latlng.lat, e.latlng.lng);
    });
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      capa.current = null;
      capaBorrador.current = null;
      marcadores.current = new Map();
      lineasMapa.current = new Map();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cursor en cruz mientras se coloca o se dibuja.
  useEffect(() => {
    if (mapa.current) mapa.current.getContainer().style.cursor = colocando || dibujando ? 'crosshair' : '';
  }, [colocando, dibujando]);

  // Cables, NAP y nodos.
  useEffect(() => {
    const m = mapa.current;
    const g = capa.current;
    if (!m || !g) return;
    g.clearLayers();
    marcadores.current = new Map();
    lineasMapa.current = new Map();
    const limites = L.latLngBounds([]);
    let cantidad = 0;

    if (mostrarCables) {
      for (const c of cables || []) {
        if (!Array.isArray(c.puntos) || c.puntos.length < 2 || c.id === ocultarCable) continue; // el que se está continuando se ve como borrador
        const est = ESTILO_CABLE[c.tipo] || ESTILO_CABLE['Distribución'];
        const pl = L.polyline(c.puntos, { ...est, color: c.color || est.color, opacity: 0.85, interactive: !dibujando && !colocando }).addTo(g);
        if (!dibujando && !colocando) pl.bindPopup(popupCable(c, etiquetas || new Map()), { closeButton: true });
        lineasMapa.current.set(c.id, pl);
        limites.extend(pl.getBounds());
        cantidad++;
      }
    }

    const agregar = (clave, tipo, fila, icono, html) => {
      const mk = L.marker([fila.lat, fila.lng], {
        icon: icono,
        draggable: !!isAdmin && !!editarPosiciones && !dibujando, // por defecto los puntos quedan fijos
        title: fila.nombre,
        bubblingMouseEvents: true, // un toque sobre el punto también cuenta como toque en el mapa (para pegar el cable)
      }).addTo(g);
      if (!dibujando) mk.bindPopup(html);
      mk.on('dragend', () => {
        const p = mk.getLatLng();
        vivo.current.onMover(tipo, fila.id, p.lat, p.lng);
      });
      marcadores.current.set(clave, mk);
      limites.extend(mk.getLatLng());
      cantidad++;
    };

    if (mostrarNaps) {
      for (const n of naps) {
        if (n.lat == null || n.lng == null) continue;
        const total = puertosDe(n.tipo);
        const u = usados.get(n.id) || 0;
        agregar(`nap:${n.id}`, 'nap', n, iconoNap(u, total), popupNap(n, u, total));
      }
    }
    if (mostrarNodos) {
      for (const n of nodos) {
        if (n.lat == null || n.lng == null) continue;
        agregar(`nodo:${n.id}`, 'nodo', n, iconoNodo(n.tipo), popupNodo(n));
      }
    }

    // Se encuadra al cambiar de ciudad o de cantidad de elementos; no al arrastrar uno.
    const clave = `${ciudad}|${cantidad}|${mostrarNaps}|${mostrarNodos}|${mostrarCables}`;
    if (clave !== ultimoEncuadre.current) {
      ultimoEncuadre.current = clave;
      if (limites.isValid() && cantidad > 1) m.fitBounds(limites, { padding: [50, 50], maxZoom: 17 });
      else if (limites.isValid()) m.setView(limites.getCenter(), 17);
      else m.setView(CENTROS[ciudad] || CENTROS['El Alto'], 14);
    }
  }, [naps, nodos, usados, cables, etiquetas, mostrarNaps, mostrarNodos, mostrarCables, ocultarCable, isAdmin, editarPosiciones, ciudad, dibujando, colocando]);

  // Acercar el mapa a un punto o cable y abrir su información.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !enfocar) return;
    if (enfocar.tipo === 'punto') {
      m.setView([enfocar.lat, enfocar.lng], Math.max(m.getZoom(), 17));
      return;
    }
    if (enfocar.tipo === 'cable') {
      const pl = lineasMapa.current.get(enfocar.id);
      if (pl) {
        m.fitBounds(pl.getBounds(), { padding: [60, 60], maxZoom: 18 });
        pl.openPopup(pl.getBounds().getCenter());
      }
      return;
    }
    const mk = marcadores.current.get(`${enfocar.tipo}:${enfocar.id}`);
    if (mk) {
      m.setView(mk.getLatLng(), 18);
      mk.openPopup();
    }
  }, [enfocar]);

  // Cable que se está dibujando.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (capaBorrador.current) {
      capaBorrador.current.remove();
      capaBorrador.current = null;
    }
    if (!borrador || borrador.length === 0) return;
    const g = L.layerGroup().addTo(m);
    if (borrador.length > 1) L.polyline(borrador, { color: '#F28A1B', weight: 4, dashArray: '8 6', interactive: false }).addTo(g);
    borrador.forEach((p, i) =>
      L.circleMarker(p, {
        radius: i === 0 || i === borrador.length - 1 ? 7 : 4,
        color: '#fff',
        weight: 2,
        fillColor: '#F28A1B',
        fillOpacity: 1,
        interactive: false,
      }).addTo(g)
    );
    capaBorrador.current = g;
  }, [borrador]);

  return <div ref={contenedor} style={{ height: '100%', minHeight: 420, borderRadius: 12, zIndex: 0 }} />;
}
