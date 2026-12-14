'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { enlaceMapa, enlaceRuta, formatearCoordenadas, parseCoordenadas } from '@/lib/ubicacion';

// Ubicación del domicilio del cliente en el mapa. La ven todos; la edita el administrador.
// Si las columnas todavía no existen en Supabase, no muestra nada.
export default function TarjetaDomicilio({ clienteId, isAdmin }) {
  const [estado, setEstado] = useState({ cargando: true, punto: null, error: null });
  const [editando, setEditando] = useState(false);
  const [coords, setCoords] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    supabase
      .from('clientes')
      .select('lat, lng')
      .eq('id', clienteId)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (vivo) setEstado({ cargando: false, punto: data && data.lat != null ? { lat: data.lat, lng: data.lng } : null, error: e });
      });
    return () => {
      vivo = false;
    };
  }, [clienteId]);

  if (estado.cargando || estado.error) return null;
  const { punto } = estado;

  function miUbicacion() {
    if (!navigator.geolocation) return setError('Este dispositivo no permite obtener la ubicación.');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setError('');
        setCoords(formatearCoordenadas(pos.coords.latitude, pos.coords.longitude));
      },
      () => setError('No se pudo obtener la ubicación. Revisa el permiso del navegador.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function guardar(nuevo) {
    setGuardando(true);
    setError('');
    const { error: e } = await supabase.from('clientes').update({ lat: nuevo ? nuevo.lat : null, lng: nuevo ? nuevo.lng : null }).eq('id', clienteId);
    setGuardando(false);
    if (e) return setError(e.message);
    setEstado({ cargando: false, punto: nuevo, error: null });
    setEditando(false);
  }

  function aceptar() {
    const p = parseCoordenadas(coords);
    if (!p) return setError('No entendí las coordenadas. Usa el formato -16.5043, -68.1627 o pega un enlace de Google Maps.');
    guardar(p);
  }

  return (
    <div className="card p-5">
      <h2 className="font-semibold text-brand-700 mb-3">🏠 Domicilio en el mapa</h2>
      {punto ? (
        <>
          <p className="text-sm text-brand-600 mb-2 font-mono">{formatearCoordenadas(punto.lat, punto.lng)}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm mb-2">
            <a href={`/mapa?cliente=${clienteId}`} className="underline text-brand-600">🗺️ Ver en el mapa</a>
            <a href={enlaceMapa(punto.lat, punto.lng)} target="_blank" rel="noreferrer" className="underline text-brand-600">Google Maps</a>
            <a href={enlaceRuta(punto.lat, punto.lng)} target="_blank" rel="noreferrer" className="underline text-brand-600">🚗 Cómo llegar</a>
          </div>
        </>
      ) : (
        <p className="text-sm text-brand-400 mb-2">Sin ubicación todavía.</p>
      )}

      {isAdmin && !editando && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a href={`/mapa?colocar=cliente:${clienteId}`} className="underline text-brand-600">📍 {punto ? 'Cambiar' : 'Ubicar'} en el mapa</a>
          <button type="button" className="underline text-brand-600" onClick={() => { setCoords(punto ? formatearCoordenadas(punto.lat, punto.lng) : ''); setEditando(true); setError(''); }}>
            Escribir coordenadas
          </button>
          {punto && (
            <button type="button" className="underline" style={{ color: '#791F1F' }} disabled={guardando} onClick={() => window.confirm('¿Quitar la ubicación del domicilio?') && guardar(null)}>
              Quitar
            </button>
          )}
        </div>
      )}

      {isAdmin && editando && (
        <div className="space-y-2">
          <input className="input" value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="-16.5043, -68.1627 o un enlace de Google Maps" autoFocus />
          <button type="button" className="text-sm underline text-brand-500" onClick={miUbicacion}>📍 Usar mi ubicación actual</button>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={guardando} onClick={aceptar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="btn-secondary" disabled={guardando} onClick={() => setEditando(false)}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <p className="text-sm mt-2" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
    </div>
  );
}
