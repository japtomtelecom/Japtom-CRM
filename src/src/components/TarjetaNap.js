'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { hiloDe, puertosDe } from '@/lib/fibras';
import { enlaceRuta } from '@/lib/ubicacion';

// Parte visual: en qué NAP y puerto está el cliente, con el color de su hilo.
export function VistaNap({ fila, isAdmin }) {
  const nap = fila?.naps;

  if (!nap) {
    return (
      <div className="card p-5">
        <h2 className="font-semibold text-brand-700 mb-3">🔌 NAP</h2>
        <p className="text-sm text-brand-400">Sin NAP asignada.</p>
        {isAdmin && (
          <a href="/naps" className="text-sm underline text-brand-600">
            Asignarlo en NAPs
          </a>
        )}
      </div>
    );
  }

  const hilo = hiloDe(fila.puerto);
  return (
    <div className="card p-5">
      <h2 className="font-semibold text-brand-700 mb-3">🔌 NAP</h2>
      <div className="flex items-center gap-3 mb-3">
        <span
          style={{
            flexShrink: 0,
            width: 40,
            height: 40,
            borderRadius: 999,
            background: hilo.hex,
            color: hilo.texto,
            border: hilo.hex === '#FFFFFF' ? '1.5px solid #BFC8C4' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 18,
          }}
        >
          {fila.puerto}
        </span>
        <div>
          <p className="font-bold text-brand-800">
            {nap.nombre} <span className="font-normal text-brand-500 text-sm">· {nap.tipo} · {nap.ciudad}</span>
          </p>
          <p className="text-sm text-brand-600">
            Puerto {fila.puerto} de {puertosDe(nap.tipo)} · hilo <strong>{hilo.nombre}</strong>
            {fila.estado === 'reservado' && ' · reservado'}
            {fila.estado === 'danado' && ' · ⚠️ dañado'}
          </p>
        </div>
      </div>

      {nap.ubicacion && <p className="text-sm text-brand-500 mb-3">📌 {nap.ubicacion}</p>}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a href={`/naps?q=${encodeURIComponent(nap.nombre)}`} className="underline text-brand-600">
          Ver esquema
        </a>
        {nap.lat != null && (
          <>
            <a href={`/mapa?nap=${nap.id}`} className="underline text-brand-600">
              🗺️ Ver en el mapa
            </a>
            <a href={enlaceRuta(nap.lat, nap.lng)} target="_blank" rel="noreferrer" className="underline text-brand-600">
              🚗 Cómo llegar
            </a>
          </>
        )}
      </div>
    </div>
  );
}

// Consulta en qué NAP está el cliente. Si las tablas de NAPs todavía no
// existen en Supabase, simplemente no muestra nada.
export default function TarjetaNap({ clienteId, isAdmin }) {
  const [estado, setEstado] = useState({ cargando: true, fila: null, error: null });

  useEffect(() => {
    let vivo = true;
    supabase
      .from('nap_puertos')
      .select('puerto, estado, naps(id, nombre, ciudad, tipo, ubicacion, lat, lng)')
      .eq('cliente_id', clienteId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (vivo) setEstado({ cargando: false, fila: data, error });
      });
    return () => {
      vivo = false;
    };
  }, [clienteId]);

  if (estado.cargando || estado.error) return null;
  return <VistaNap fila={estado.fila} isAdmin={isAdmin} />;
}
