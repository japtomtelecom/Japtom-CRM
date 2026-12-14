'use client';

import { useState } from 'react';
import { construirKml, descargarKmz } from '@/lib/exportarKml';
import { formatearLargo } from '@/lib/geometria';

// Cuadro para exportar lo que se ve en el mapa a un archivo KMZ (Google Earth / Google My Maps).
export default function ExportarRed({ ciudad, datos, onCerrar }) {
  const napsUbicadas = datos.naps.filter((n) => n.lat != null).length;
  const nodosUbicados = datos.nodos.filter((n) => n.lat != null).length;
  const largo = datos.cables.reduce((s, c) => s + (Number(c.longitud_m) || 0), 0);
  const [incluir, setIncluir] = useState({ naps: true, nodos: true, cables: true, clientes: false });
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  const opciones = [
    ['naps', `🔌 NAP ubicadas (${napsUbicadas})`, napsUbicadas],
    ['nodos', `📡 Nodos ubicados (${nodosUbicados})`, nodosUbicados],
    ['cables', `〰️ Cables (${datos.cables.length} · ${formatearLargo(largo)})`, datos.cables.length],
    ['clientes', `🏠 Domicilios de clientes (${datos.clientes.length}) — datos personales`, datos.clientes.length],
  ];
  const algo = opciones.some(([k, , n]) => incluir[k] && n > 0);

  async function exportar() {
    setError('');
    setHecho('');
    setTrabajando(true);
    try {
      const nombreCiudad = ciudad === 'todas' ? 'Todas las ciudades' : ciudad;
      const kml = construirKml({ titulo: `Japtom Telecom — ${nombreCiudad}`, incluir, ...datos });
      const fecha = new Date().toISOString().slice(0, 10);
      const archivo = `red-${nombreCiudad.toLowerCase().replace(/\s+/g, '-')}-${fecha}.kmz`;
      await descargarKmz(archivo, kml);
      setHecho(`✅ Se descargó ${archivo}. Ábrelo con Google Earth, o súbelo a Google My Maps.`);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onCerrar}>
      <div className="card p-5 w-full max-w-md" style={{ maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-bold text-brand-800 mb-1">📤 Exportar a KMZ</h2>
        <p className="text-sm text-brand-500 mb-4">
          Se exporta lo que tienes cargado en el mapa: <strong>{ciudad === 'todas' ? 'todas las ciudades' : ciudad}</strong>. Para otra ciudad, cámbiala arriba.
        </p>
        <div className="space-y-2 mb-4">
          {opciones.map(([clave, texto, n]) => (
            <label key={clave} className="flex items-center gap-2 text-sm" style={{ opacity: n ? 1 : 0.5 }}>
              <input type="checkbox" checked={incluir[clave] && n > 0} disabled={!n} onChange={(e) => setIncluir({ ...incluir, [clave]: e.target.checked })} />
              {texto}
            </label>
          ))}
        </div>
        {incluir.clientes && datos.clientes.length > 0 && (
          <p className="text-xs mb-3" style={{ color: '#7A4F01' }}>
            ⚠️ El archivo incluirá nombre, teléfono y dirección de los clientes. Compártelo solo con quien corresponda.
          </p>
        )}
        {error && <p className="text-sm mb-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
        {hecho && <p className="text-sm mb-3" style={{ color: '#0F5132' }}>{hecho}</p>}
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" disabled={trabajando || !algo} onClick={exportar}>
            {trabajando ? 'Preparando…' : 'Exportar KMZ'}
          </button>
          <button type="button" className="btn-secondary w-full" onClick={onCerrar}>{hecho ? 'Cerrar' : 'Cancelar'}</button>
        </div>
      </div>
    </div>
  );
}
