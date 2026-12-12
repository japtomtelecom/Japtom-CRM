'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CENTROS } from '@/lib/ubicacion';

// Vista previa de las rutas de un KMZ antes de importarlas: las marcadas se
// ven en azul, las descartadas en gris, y la elegida de la lista en naranja.
export default function VistaPreviaRutas({ lineas, resaltada, ciudad }) {
  const contenedor = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const ultimaClave = useRef('');

  useEffect(() => {
    const m = L.map(contenedor.current, { preferCanvas: true }).setView(CENTROS[ciudad] || CENTROS['El Alto'], 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    capa.current = L.layerGroup().addTo(m);
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      capa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapa.current;
    const g = capa.current;
    if (!m || !g) return;
    g.clearLayers();
    // El encuadre se ajusta a lo marcado: un tramo descartado muy lejos no debe alejar todo el mapa.
    const limites = L.latLngBounds([]);
    const hayMarcadas = lineas.some((l) => l.sel);
    let elegida = null;
    for (const l of lineas) {
      const esElegida = l.id === resaltada;
      if (esElegida) {
        elegida = l;
        continue; // se dibuja al final para que quede encima
      }
      const pl = L.polyline(l.puntos, l.sel ? { color: l.color || '#1565C0', weight: 3, opacity: 0.9 } : { color: '#9AA5A0', weight: 2, opacity: 0.6, dashArray: '4 4' }).addTo(g);
      if (l.sel || !hayMarcadas) limites.extend(pl.getBounds());
    }
    if (elegida) {
      const pl = L.polyline(elegida.puntos, { color: '#F28A1B', weight: 6, opacity: 1 }).addTo(g);
      m.fitBounds(pl.getBounds(), { padding: [40, 40], maxZoom: 18 });
      return;
    }
    const clave = `${lineas.length}|${lineas[0]?.id}`;
    if (clave !== ultimaClave.current && limites.isValid()) {
      ultimaClave.current = clave;
      m.fitBounds(limites, { padding: [20, 20] });
    }
  }, [lineas, resaltada]);

  return <div ref={contenedor} style={{ height: '100%', minHeight: 240, borderRadius: 10, zIndex: 0 }} />;
}
