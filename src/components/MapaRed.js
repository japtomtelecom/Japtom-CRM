'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { puertosDe } from '@/lib/fibras';
import { CENTROS, enlaceMapa, enlaceRuta } from '@/lib/ubicacion';
import { formatearLargo } from '@/lib/geometria';
import { colorOcupacion, ESTILO_CABLE } from '@/lib/estilosMapa';
import { calcularEstadoServicio, ESTILOS_SERVICIO } from '@/components/EstadoServicio';

const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Forma de "pin" (alfiler de mapa): la punta es la posición real. Mide 36 de ancho en un lienzo de 56x52.
const PIN = 'M28 50 C28 50 10 32 10 20 a18 18 0 0 1 36 0 C46 32 28 50 28 50 Z';

// NAP: pin del color de su ocupación, con el símbolo de un splitter (una entrada que se
// abre en 2, 4 u 8 salidas) y, arriba a la derecha, los puertos usados.
const svgNap = (color, tipo, usados, total) => {
  const n = puertosDe(tipo);
  const paso = n === 2 ? 8 : n === 4 ? 4.6 : 2.2;
  const grosor = n === 8 ? 1.1 : 1.6;
  let ramas = '';
  for (let i = 0; i < n; i++) {
    const y = (20 + (i - (n - 1) / 2) * paso).toFixed(1);
    ramas += `<path d="M26 20 L30.5 ${y} H35.5"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="52" viewBox="0 0 56 52">
    <path d="${PIN}" fill="${color}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="28" cy="20" r="12.5" fill="#fff"/>
    <g stroke="${color}" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M19.5 20 H26"/>${ramas}
    </g>
    <circle cx="26" cy="20" r="2" fill="${color}"/>
    <g transform="translate(34,1)">
      <rect width="21" height="14" rx="7" fill="#12433A" stroke="#fff" stroke-width="1.5"/>
      <text x="10.5" y="10.4" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9" font-weight="700" fill="#fff">${usados}/${total}</text>
    </g>
  </svg>`;
};

const iconoNap = (usados, total, tipo) =>
  L.divIcon({
    className: '',
    html: svgNap(colorOcupacion(usados, total), tipo, usados, total),
    iconSize: [56, 52],
    iconAnchor: [28, 50],
    popupAnchor: [0, -46],
  });

// Nodo: pin oscuro con un símbolo según el tipo de equipo.
const GLIFO_NODO = {
  OLT: '<g fill="#fff"><rect x="15" y="10" width="26" height="6" rx="1.5"/><rect x="15" y="18" width="26" height="6" rx="1.5"/><rect x="15" y="26" width="26" height="6" rx="1.5"/></g><g fill="#12433A"><circle cx="19" cy="13" r="1.1"/><circle cx="19" cy="21" r="1.1"/><circle cx="19" cy="29" r="1.1"/></g>',
  Router: '<g stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M17 20 a15 15 0 0 1 22 0"/><path d="M21 24.5 a9.5 9.5 0 0 1 14 0"/><path d="M25 29 a4 4 0 0 1 6 0"/></g><circle cx="28" cy="33" r="2" fill="#fff"/>',
  Torre: '<g stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M28 14 L21 35 M28 14 L35 35 M24 26 H32 M22.5 31 H33.5"/></g><circle cx="28" cy="12" r="2" fill="#fff"/><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M23 8.5 a6 6 0 0 0 0 7"/><path d="M33 8.5 a6 6 0 0 1 0 7"/></g>',
  Otro: '<circle cx="28" cy="22" r="7" fill="#fff"/>',
};
const iconoNodo = (tipo) =>
  L.divIcon({
    className: '',
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="52" viewBox="0 0 56 52">
      <path d="${PIN}" fill="#12433A" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
      ${GLIFO_NODO[tipo] || GLIFO_NODO.Otro}
    </svg>`,
    iconSize: [56, 52],
    iconAnchor: [28, 50],
    popupAnchor: [0, -46],
  });

// Lugar que se está evaluando para factibilidad: pin azul con una mira.
const iconoObjetivo = () =>
  L.divIcon({
    className: '',
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="52" viewBox="0 0 56 52">
      <path d="${PIN}" fill="#1565C0" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="28" cy="20" r="12.5" fill="#fff"/>
      <g stroke="#1565C0" stroke-width="2" fill="none" stroke-linecap="round"><circle cx="28" cy="20" r="6.5"/><path d="M28 9.5 V13 M28 27 V30.5 M17.5 20 H21 M35 20 H38.5"/></g>
      <circle cx="28" cy="20" r="2" fill="#1565C0"/>
    </svg>`,
    iconSize: [56, 52],
    iconAnchor: [28, 50],
    popupAnchor: [0, -46],
  });

// Domicilio de un cliente: círculo con una casa, del color de su estado de servicio.
const iconoCliente = (estado) => {
  const color = (ESTILOS_SERVICIO[estado] || ESTILOS_SERVICIO.activo).borde;
  return L.divIcon({
    className: '',
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
      <circle cx="15" cy="15" r="13" fill="${color}" stroke="#fff" stroke-width="2.2"/>
      <path d="M15 7.5 L7 14.5 H9.6 V22 H13.2 V17.2 H16.8 V22 H20.4 V14.5 H23 Z" fill="#fff" stroke="#fff" stroke-width="0.6" stroke-linejoin="round"/>
    </svg>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
};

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

function popupCliente(c) {
  const e = ESTILOS_SERVICIO[calcularEstadoServicio({ activo: c.activo, retirado: c.estado_retiro === 'retirado', bloqueado: c.servicio_bloqueado })];
  return `<div style="min-width:200px;line-height:1.5">
    <strong style="font-size:15px">${esc(c.nombre)}</strong><br>
    <span style="font-family:monospace;color:#666">${esc(c.codigo)}</span>
    <span style="background:${e.fondo};border:1px solid ${e.borde};color:${e.texto};border-radius:999px;padding:0 8px;font-size:12px;font-weight:600;margin-left:6px">${e.icono} ${e.etiqueta}</span><br>
    ${c.telefono ? `📞 ${esc(c.telefono)}<br>` : ''}
    ${c.direccion ? `🏠 ${esc(c.direccion)}<br>` : ''}
    <a href="/clientes/${encodeURIComponent(c.codigo)}">👤 Abrir ficha</a><br>
    ${enlaces(c.lat, c.lng)}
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
  clientes,
  mostrarClientes,
  factibilidad,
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
  const capaClientes = useRef(null);
  const capaFact = useRef(null);
  const ultimaFact = useRef(null);
  const mantenerVista = useRef(null); // ciudad cuya vista guardada se restauró al abrir el mapa
  const vivo = useRef({});
  vivo.current = { ciudad, colocando, dibujando, isAdmin, editarPosiciones, clientes, mostrarClientes, onColocar, onMover, onPuntoDibujo };

  // Domicilios de clientes: solo se dibujan al acercar el mapa y los que están en pantalla,
  // para que con miles de clientes el mapa no se ponga lento.
  const dibujarClientes = () => {
    const m = mapa.current;
    const g = capaClientes.current;
    if (!m || !g) return;
    g.clearLayers();
    const v = vivo.current;
    if (!v.mostrarClientes || m.getZoom() < 15) return;
    const limites = m.getBounds().pad(0.2);
    let n = 0;
    for (const c of v.clientes || []) {
      if (c.lat == null || c.lng == null || !limites.contains([c.lat, c.lng])) continue;
      if (++n > 600) break;
      const estado = calcularEstadoServicio({ activo: c.activo, retirado: c.estado_retiro === 'retirado', bloqueado: c.servicio_bloqueado });
      const interactivo = !v.dibujando && !v.colocando;
      const mk = L.marker([c.lat, c.lng], {
        icon: iconoCliente(estado),
        draggable: !!v.isAdmin && !!v.editarPosiciones && interactivo,
        interactive: interactivo,
        title: c.nombre,
      }).addTo(g);
      if (interactivo) mk.bindPopup(popupCliente(c));
      mk.on('dragend', () => {
        const ll = mk.getLatLng();
        vivo.current.onMover('cliente', c.id, ll.lat, ll.lng);
      });
    }
  };

  // El mapa se crea una sola vez.
  useEffect(() => {
    // Mapa nuevo: nada está encuadrado todavía (en desarrollo React crea el mapa dos veces).
    ultimoEncuadre.current = '';
    ultimaFact.current = null;
    mantenerVista.current = null;
    const centro = CENTROS[ciudad] || CENTROS['El Alto'];
    // Si el usuario ya estaba mirando esta ciudad (por ejemplo, vuelve de otra pantalla), se retoma
    // exactamente la misma vista en lugar de reencuadrar todo.
    let guardada = null;
    try {
      guardada = JSON.parse(sessionStorage.getItem('mapaVista') || 'null');
    } catch {}
    const restaurar = guardada && guardada.ciudad === ciudad && Number.isFinite(guardada.lat) && Number.isFinite(guardada.lng);
    const m = L.map(contenedor.current, { preferCanvas: true }).setView(restaurar ? [guardada.lat, guardada.lng] : centro, restaurar ? guardada.zoom : 14);
    if (restaurar) mantenerVista.current = ciudad;
    m.on('moveend', () => {
      const c = m.getCenter();
      try {
        sessionStorage.setItem('mapaVista', JSON.stringify({ ciudad: vivo.current.ciudad, lat: c.lat, lng: c.lng, zoom: m.getZoom() }));
      } catch {}
      dibujarClientes();
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    capa.current = L.layerGroup().addTo(m);
    capaClientes.current = L.layerGroup().addTo(m);
    m.on('click', (e) => {
      const v = vivo.current;
      if (v.dibujando) {
        // Si se toca cerca de una NAP o un nodo, el punto se pega a él.
        let lat = e.latlng.lat;
        let lng = e.latlng.lng;
        let snap = null;
        let mejor = 24; // píxeles
        const caja = m.getContainer().getBoundingClientRect();
        for (const [clave, mk] of marcadores.current) {
          const el = mk.getElement();
          if (!el) continue;
          // distancia al centro visible del ícono (el pin tiene su punta, la posición real, más abajo)
          const r = el.getBoundingClientRect();
          const d = Math.hypot(r.left - caja.left + r.width / 2 - e.containerPoint.x, r.top - caja.top + r.height / 2 - e.containerPoint.y);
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
      capaClientes.current = null;
      capaFact.current = null;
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
        agregar(`nap:${n.id}`, 'nap', n, iconoNap(u, total, n.tipo), popupNap(n, u, total));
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
    if (mantenerVista.current && mantenerVista.current !== ciudad) mantenerVista.current = null;
    if (clave !== ultimoEncuadre.current) {
      ultimoEncuadre.current = clave;
      if (mantenerVista.current === ciudad) {
        // se conserva la vista que dejó el usuario
      } else if (limites.isValid() && cantidad > 1) m.fitBounds(limites, { padding: [50, 50], maxZoom: 17 });
      else if (limites.isValid()) m.setView(limites.getCenter(), 17);
      else m.setView(CENTROS[ciudad] || CENTROS['El Alto'], 14);
    }
  }, [naps, nodos, usados, cables, etiquetas, mostrarNaps, mostrarNodos, mostrarCables, ocultarCable, isAdmin, editarPosiciones, ciudad, dibujando, colocando]);

  // Lugar evaluado para factibilidad: su alcance, el pin y una línea hacia cada NAP cercana con su distancia.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (capaFact.current) {
      capaFact.current.remove();
      capaFact.current = null;
    }
    if (!factibilidad) {
      ultimaFact.current = null;
      return;
    }
    const { lat, lng, alcance, lineas } = factibilidad;
    const g = L.layerGroup().addTo(m);
    const circulo = L.circle([lat, lng], { radius: alcance, color: '#1565C0', weight: 2, dashArray: '6 6', fillColor: '#1565C0', fillOpacity: 0.06, interactive: false }).addTo(g);
    for (const l of lineas) {
      L.polyline([[lat, lng], [l.lat, l.lng]], { color: l.color, weight: 3.5, dashArray: '2 7', opacity: 0.95, interactive: false })
        .addTo(g)
        .bindTooltip(l.etiqueta, { permanent: true, direction: 'center', opacity: 0.95 });
    }
    L.marker([lat, lng], { icon: iconoObjetivo(), interactive: false, zIndexOffset: 1000 }).addTo(g);
    capaFact.current = g;
    if (ultimaFact.current !== factibilidad.clave) {
      ultimaFact.current = factibilidad.clave;
      const limites = circulo.getBounds();
      lineas.slice(0, 2).forEach((l) => limites.extend([l.lat, l.lng]));
      m.fitBounds(limites, { padding: [50, 50], maxZoom: 18 });
    }
  }, [factibilidad]);

  // Domicilios de clientes.
  useEffect(() => {
    dibujarClientes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes, mostrarClientes, isAdmin, editarPosiciones, dibujando, colocando]);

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
