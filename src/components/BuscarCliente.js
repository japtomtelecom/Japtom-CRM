'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

// Cuadro para buscar un cliente por nombre, código o dirección y elegirlo.
export default function BuscarCliente({ ciudad, titulo, ayuda, onElegir, onCerrar }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');

  async function buscar(valor) {
    setTexto(valor);
    const t = valor.trim().replace(/[%,()]/g, ' ');
    if (t.length < 2) return setResultados([]);
    setBuscando(true);
    let q = supabase
      .from('clientes')
      .select('id, codigo, nombre, ciudad, direccion, lat, lng')
      .or(`nombre.ilike.%${t}%,codigo.ilike.%${t}%,direccion.ilike.%${t}%`)
      .order('nombre')
      .limit(8);
    if (ciudad && ciudad !== 'todas') q = q.eq('ciudad', ciudad);
    const { data, error: e } = await q;
    setBuscando(false);
    if (e) {
      setError(/lat|lng|schema cache|does not exist/i.test(e.message) ? `${e.message} — ¿Ya ejecutaste supabase/clientes_ubicacion_migracion.sql en Supabase?` : e.message);
      return setResultados([]);
    }
    setError('');
    setResultados(data || []);
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onCerrar}>
      <div className="card p-5 w-full max-w-md" style={{ maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-bold text-brand-800 mb-1">{titulo}</h2>
        {ayuda && <p className="text-sm text-brand-500 mb-3">{ayuda}</p>}
        <input className="input" autoFocus placeholder="Nombre, código o dirección…" value={texto} onChange={(e) => buscar(e.target.value)} />
        {buscando && <p className="text-xs text-brand-400 mt-2">Buscando…</p>}
        {error && <p className="text-sm mt-2" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
        {resultados.length > 0 && (
          <div className="border border-brand-100 rounded-lg mt-2" style={{ maxHeight: 280, overflowY: 'auto' }}>
            {resultados.map((c) => (
              <button key={c.id} type="button" className="block w-full text-left px-3 py-2 text-sm hover:bg-brand-50" onClick={() => onElegir(c)}>
                <strong>{c.nombre}</strong> <span className="font-mono text-xs text-brand-400">{c.codigo}</span>
                <span className="text-xs text-brand-400"> · {c.ciudad}</span>
                {c.lat != null && <span className="text-xs ml-1" style={{ color: '#0F5132' }}>· 🏠 ya ubicado</span>}
                {c.direccion && <span className="block text-xs text-brand-500">{c.direccion}</span>}
              </button>
            ))}
          </div>
        )}
        {texto.trim().length >= 2 && !buscando && resultados.length === 0 && !error && <p className="text-sm text-brand-500 mt-2">No encontré ningún cliente.</p>}
        <button type="button" className="btn-secondary w-full mt-4" onClick={onCerrar}>Cancelar</button>
      </div>
    </div>
  );
}
