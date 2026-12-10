'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { puertosDe } from '@/lib/fibras';
import { CENTROS, enlaceMapa, enlaceRuta } from '@/lib/ubicacion';

const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Color de la NAP según cuántos puertos le quedan libres.
export function colorOcupacion(usados, total) {
  const libres = total - usados;
  if (libres <= 0) return '#D64545'; // llena
  if (libres / total <= 0.25) return '#E0A800'; // casi llena
  return '#2E9E5B'; // con espacio
}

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

// Mapa (OpenStreetMap + Leaflet) con las NAP y los nodos ya ubicados.
// - Los administradores pueden arrastrar un punto para corregirlo.
// - Con `colocando` activo, un toque en el mapa ubica el punto elegido.
export default function MapaRed({
  ciudad,
  naps,
  usados,
  nodos,
  mostrarNaps,
  mostrarNodos,
  isAdmin,
  colocando,
  enfocar,
  onColocar,
  onMover,
}) {
  const contenedor = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const marcadores = useRef(new Map());
  const ultimoEncuadre = useRef('');
  const vivo = useRef({ colocando, onColocar, onMover });
  vivo.current = { colocando, onColocar, onMover };

  // El mapa se crea una sola vez.
  useEffect(() => {
    const centro = CENTROS[ciudad] || CENTROS['El Alto'];
    const m = L.map(contenedor.current).setView(centro, 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    capa.current = L.layerGroup().addTo(m);
    m.on('click', (e) => {
      const v = vivo.current;
      if (v.colocando) v.onColocar(e.latlng.lat, e.latlng.lng);
    });
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      capa.current = null;
      marcadores.current = new Map();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cursor en cruz mientras se está colocando un punto.
  useEffect(() => {
    if (mapa.current) mapa.current.getContainer().style.cursor = colocando ? 'crosshair' : '';
  }, [colocando]);

  // Puntos del mapa.
  useEffect(() => {
    const m = mapa.current;
    const g = capa.current;
    if (!m || !g) return;
    g.clearLayers();
    marcadores.current = new Map();
    const puntos = [];

    const agregar = (clave, tipo, fila, icono, html) => {
      const mk = L.marker([fila.lat, fila.lng], { icon: icono, draggable: !!isAdmin, title: fila.nombre }).addTo(g);
      mk.bindPopup(html);
      mk.on('dragend', () => {
        const p = mk.getLatLng();
        vivo.current.onMover(tipo, fila.id, p.lat, p.lng);
      });
      marcadores.current.set(clave, mk);
      puntos.push([fila.lat, fila.lng]);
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

    // Se encuadra al cambiar de ciudad o la cantidad de puntos; no al arrastrar uno.
    const clave = `${ciudad}|${puntos.length}|${mostrarNaps}|${mostrarNodos}`;
    if (clave !== ultimoEncuadre.current) {
      ultimoEncuadre.current = clave;
      if (puntos.length > 1) m.fitBounds(puntos, { padding: [50, 50], maxZoom: 17 });
      else if (puntos.length === 1) m.setView(puntos[0], 17);
      else m.setView(CENTROS[ciudad] || CENTROS['El Alto'], 14);
    }

  }, [naps, nodos, usados, mostrarNaps, mostrarNodos, isAdmin, ciudad]);

  // Acercar el mapa a un punto y abrir su información.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !enfocar) return;
    const mk = marcadores.current.get(`${enfocar.tipo}:${enfocar.id}`);
    if (mk) {
      m.setView(mk.getLatLng(), 18);
      mk.openPopup();
    }
  }, [enfocar]);

  return <div ref={contenedor} style={{ height: '100%', minHeight: 420, borderRadius: 12, zIndex: 0 }} />;
}
