'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import AppShell from '@/components/AppShell';
import { supabase } from '@/lib/supabaseClient';
import { usePerfil } from '@/lib/usePerfil';
import { useSucursalActiva } from '@/lib/useSucursalActiva';
import { SUCURSALES } from '@/lib/sucursales';
import { traerTodo } from '@/lib/supabasePaginado';
import { formatearCoordenadas, parseCoordenadas } from '@/lib/ubicacion';

const MapaRed = dynamic(() => import('@/components/MapaRed'), {
  ssr: false,
  loading: () => <div className="card p-6 text-center text-brand-500">Cargando mapa…</div>,
});

const TIPOS_NODO = ['OLT', 'Router', 'Torre', 'Otro'];
const EMOJI_NODO = { OLT: '📡', Router: '🛜', Torre: '🗼', Otro: '📍' };
const ordenNatural = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true });

function mensajeError(error) {
  const texto = error?.message || String(error);
  if (/nodos|lat|lng|schema cache|does not exist/i.test(texto)) {
    return `${texto} — ¿Ya ejecutaste supabase/mapa_migracion.sql en Supabase?`;
  }
  return texto;
}

function Fondo({ onCerrar, children }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onCerrar}>
      <div className="card p-5 w-full max-w-md" style={{ maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// ---------- Crear o editar un nodo ----------
function ModalNodo({ nodo, ciudadInicial, onCerrar, onGuardado }) {
  const [nombre, setNombre] = useState(nodo?.nombre || '');
  const [ciudad, setCiudad] = useState(nodo?.ciudad || ciudadInicial);
  const [tipo, setTipo] = useState(nodo?.tipo || 'OLT');
  const [direccion, setDireccion] = useState(nodo?.direccion || '');
  const [notas, setNotas] = useState(nodo?.notas || '');
  const [coords, setCoords] = useState(nodo?.lat != null ? formatearCoordenadas(nodo.lat, nodo.lng) : '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  function usarMiUbicacion() {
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

  async function guardar() {
    if (!nombre.trim()) return setError('El nodo necesita un nombre.');
    let punto = null;
    if (coords.trim()) {
      punto = parseCoordenadas(coords);
      if (!punto) return setError('No entendí las coordenadas. Usa el formato -16.5043, -68.1627 o pega un enlace de Google Maps.');
    }
    setGuardando(true);
    setError('');
    const fila = {
      nombre: nombre.trim(),
      ciudad,
      tipo,
      direccion: direccion.trim() || null,
      notas: notas.trim() || null,
      lat: punto ? punto.lat : null,
      lng: punto ? punto.lng : null,
    };
    const consulta = nodo
      ? supabase.from('nodos').update(fila).eq('id', nodo.id).select().single()
      : supabase.from('nodos').insert(fila).select().single();
    const { data, error: e } = await consulta;
    setGuardando(false);
    if (e) return setError(/duplicate|unique/i.test(e.message) ? `Ya existe un nodo llamado “${fila.nombre}” en ${ciudad}.` : mensajeError(e));
    onGuardado(data, !nodo);
  }

  async function eliminar() {
    if (!window.confirm(`¿Eliminar el nodo ${nodo.nombre}? Esto no se puede deshacer.`)) return;
    setGuardando(true);
    const { error: e } = await supabase.from('nodos').delete().eq('id', nodo.id);
    setGuardando(false);
    if (e) return setError(mensajeError(e));
    onGuardado({ ...nodo, eliminado: true }, false);
  }

  return (
    <Fondo onCerrar={onCerrar}>
      <h2 className="font-display text-lg font-bold text-brand-800 mb-1">{nodo ? `Editar ${nodo.nombre}` : 'Nuevo nodo'}</h2>
      <p className="text-sm text-brand-500 mb-4">Un nodo es un punto de la red con equipos: una OLT, un router, una torre…</p>
      <div className="space-y-3">
        <div>
          <label className="label">Nombre</label>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Nodo Central" autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Ciudad</label>
            <select className="input" value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
              {SUCURSALES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Tipo</label>
            <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {TIPOS_NODO.map((t) => (
                <option key={t} value={t}>{EMOJI_NODO[t]} {t}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label">Dirección o referencia</label>
          <input className="input" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
        </div>
        <div>
          <label className="label">Coordenadas (opcional: también se pueden marcar en el mapa)</label>
          <input className="input" value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="-16.5043, -68.1627 o un enlace de Google Maps" />
          <button type="button" className="text-sm underline text-brand-500 mt-1" onClick={usarMiUbicacion}>
            📍 Usar mi ubicación actual
          </button>
        </div>
        <div>
          <label className="label">Notas</label>
          <textarea className="input" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm mt-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
      <div className="space-y-2 mt-4">
        <button type="button" className="btn-primary w-full" disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : nodo ? 'Guardar cambios' : 'Crear nodo'}
        </button>
        <button type="button" className="btn-secondary w-full" disabled={guardando} onClick={onCerrar}>Cancelar</button>
        {nodo && (
          <button type="button" className="w-full text-sm underline" style={{ color: '#791F1F' }} disabled={guardando} onClick={eliminar}>
            🗑️ Eliminar este nodo
          </button>
        )}
      </div>
    </Fondo>
  );
}

// ---------- Pantalla ----------
export default function MapaPage() {
  const { isAdmin } = usePerfil();
  const { sucursalActiva, esFija } = useSucursalActiva();

  const [ciudad, setCiudad] = useState('todas');
  const [naps, setNaps] = useState([]);
  const [nodos, setNodos] = useState([]);
  const [usados, setUsados] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [mostrarNaps, setMostrarNaps] = useState(true);
  const [mostrarNodos, setMostrarNodos] = useState(true);
  const [colocando, setColocando] = useState(null); // { tipo, id, nombre }
  const [enfocar, setEnfocar] = useState(null);
  const [modalNodo, setModalNodo] = useState(null); // { nodo }

  const pendiente = useRef(null); // acción que viene en el enlace (?nap=… / ?colocar=…)
  const arrancoPorUrl = useRef(false);

  // Enlaces desde NAPs: /mapa?nap=ID  o  /mapa?colocar=nap:ID
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const nap = sp.get('nap');
    const colocar = sp.get('colocar');
    if (!nap && !colocar) return;
    arrancoPorUrl.current = true;
    const [tipo, id] = colocar ? colocar.split(':') : ['nap', nap];
    pendiente.current = { modo: colocar ? 'colocar' : 'enfocar', tipo: tipo === 'nodo' ? 'nodo' : 'nap', id };
    supabase
      .from(tipo === 'nodo' ? 'nodos' : 'naps')
      .select('ciudad')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.ciudad) setCiudad(data.ciudad);
        else setCiudad('todas');
      });
  }, []);

  useEffect(() => {
    if (arrancoPorUrl.current || !sucursalActiva) return;
    setCiudad(sucursalActiva === 'Todas' ? 'todas' : sucursalActiva);
  }, [sucursalActiva]);

  async function cargar() {
    setLoading(true);
    const filtrar = ciudad !== 'todas';
    let qn = supabase.from('naps').select('id, nombre, ciudad, tipo, ubicacion, lat, lng');
    let qd = supabase.from('nodos').select('*');
    if (filtrar) {
      qn = qn.eq('ciudad', ciudad);
      qd = qd.eq('ciudad', ciudad);
    }
    const [rn, rd] = await Promise.all([qn, qd]);
    if (rn.error || rd.error) {
      setMsg('No se pudo cargar el mapa: ' + mensajeError(rn.error || rd.error));
      setNaps([]);
      setNodos([]);
      setLoading(false);
      return;
    }
    const listaNaps = (rn.data || []).sort(ordenNatural);
    const listaNodos = (rd.data || []).sort(ordenNatural);
    setNaps(listaNaps);
    setNodos(listaNodos);

    const { data: filas } = await traerTodo(() => {
      let q = supabase.from('nap_puertos').select('nap_id, naps!inner(ciudad)').order('id');
      if (filtrar) q = q.eq('naps.ciudad', ciudad);
      return q;
    });
    const cuenta = new Map();
    for (const f of filas || []) cuenta.set(f.nap_id, (cuenta.get(f.nap_id) || 0) + 1);
    setUsados(cuenta);
    setLoading(false);

    const acc = pendiente.current;
    if (acc) {
      pendiente.current = null;
      const fila = (acc.tipo === 'nap' ? listaNaps : listaNodos).find((x) => x.id === acc.id);
      if (fila) {
        if (acc.modo === 'colocar') {
          setColocando({ tipo: acc.tipo, id: fila.id, nombre: fila.nombre });
        } else if (fila.lat != null) {
          setEnfocar({ tipo: acc.tipo, id: fila.id });
        }
      }
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ciudad]);

  // El enfoque es de una sola vez: se suelta enseguida para no volver a centrar el mapa.
  useEffect(() => {
    if (!enfocar) return;
    const t = setTimeout(() => setEnfocar(null), 1500);
    return () => clearTimeout(t);
  }, [enfocar]);

  const cambiarLocal = (tipo, id, parche) => {
    const aplicar = (lista) => lista.map((x) => (x.id === id ? { ...x, ...parche } : x));
    if (tipo === 'nap') setNaps(aplicar);
    else setNodos(aplicar);
  };

  async function colocarAqui(lat, lng) {
    if (!colocando) return;
    const c = colocando;
    const { error } = await supabase.from(c.tipo === 'nap' ? 'naps' : 'nodos').update({ lat, lng }).eq('id', c.id);
    if (error) return setMsg('No se pudo guardar la ubicación: ' + mensajeError(error));
    cambiarLocal(c.tipo, c.id, { lat, lng });
    setColocando(null);
    setEnfocar({ tipo: c.tipo, id: c.id });
    setMsg(`✅ ${c.nombre} quedó ubicada en el mapa. Si no es el punto exacto, arrástrala.`);
  }

  async function moverPunto(tipo, id, lat, lng) {
    const { error } = await supabase.from(tipo === 'nap' ? 'naps' : 'nodos').update({ lat, lng }).eq('id', id);
    if (error) {
      setMsg('No se pudo guardar la nueva posición: ' + mensajeError(error));
      return cargar();
    }
    cambiarLocal(tipo, id, { lat, lng });
    setMsg('✅ Ubicación actualizada.');
  }

  function nodoGuardado(nodo, esNuevo) {
    setModalNodo(null);
    if (nodo.eliminado) {
      setNodos((prev) => prev.filter((n) => n.id !== nodo.id));
      return setMsg(`🗑️ ${nodo.nombre} eliminado.`);
    }
    if (ciudad !== 'todas' && nodo.ciudad !== ciudad) setCiudad(nodo.ciudad);
    else cargar();
    if (esNuevo && nodo.lat == null) {
      setColocando({ tipo: 'nodo', id: nodo.id, nombre: nodo.nombre });
      setMsg(`Nodo ${nodo.nombre} creado. Toca el mapa donde está.`);
    } else {
      setMsg(`✅ ${nodo.nombre} guardado.`);
    }
  }

  const sinUbicar = [
    ...naps.filter((n) => n.lat == null).map((n) => ({ ...n, tipoFila: 'nap' })),
    ...nodos.filter((n) => n.lat == null).map((n) => ({ ...n, tipoFila: 'nodo' })),
  ];
  const napsUbicadas = naps.filter((n) => n.lat != null).length;
  const nodosUbicados = nodos.filter((n) => n.lat != null).length;

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h1 className="font-display text-2xl font-bold text-brand-800">🗺️ Mapa de la red</h1>
        {esFija ? (
          <span className="text-sm text-brand-500">📍 Sucursal: {ciudad}</span>
        ) : (
          <select className="input md:max-w-[200px]" value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
            <option value="todas">Todas las ciudades</option>
            {SUCURSALES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-brand-500 mb-4">
        Las NAP muestran sus puertos usados y cambian de color según el espacio que les queda. Toca un punto para ver su información.
      </p>

      <div className="card p-4 mb-4">
        <div className="flex flex-wrap gap-4 items-center">
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" checked={mostrarNaps} onChange={(e) => setMostrarNaps(e.target.checked)} /> 🔌 NAP ({napsUbicadas})
          </label>
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" checked={mostrarNodos} onChange={(e) => setMostrarNodos(e.target.checked)} /> 📡 Nodos ({nodosUbicados})
          </label>
          {isAdmin && (
            <button type="button" className="btn-primary" onClick={() => setModalNodo({ nodo: null })}>
              ➕ Nodo
            </button>
          )}
          <div className="flex flex-wrap gap-3 text-xs text-brand-500 md:ml-auto items-center">
            {[
              ['#2E9E5B', 'Con espacio'],
              ['#E0A800', 'Casi llena'],
              ['#D64545', 'Llena'],
            ].map(([c, t]) => (
              <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 12, height: 12, borderRadius: 999, background: c }} /> {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {msg && <p className="text-sm mb-3 text-brand-700">{msg}</p>}

      {colocando && (
        <div className="card p-3 mb-3 flex flex-wrap items-center justify-between gap-2" style={{ background: '#FFF4D6', border: '2px solid #E0A800' }}>
          <span className="text-sm font-semibold">📍 Toca el mapa donde está {colocando.nombre}</span>
          <button type="button" className="btn-secondary" onClick={() => setColocando(null)}>Cancelar</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="card p-2" style={{ height: '68vh', minHeight: 440 }}>
          {loading && naps.length === 0 && nodos.length === 0 ? (
            <p className="p-6 text-center text-brand-500">Cargando…</p>
          ) : (
            <MapaRed
              ciudad={ciudad}
              naps={naps}
              usados={usados}
              nodos={nodos}
              mostrarNaps={mostrarNaps}
              mostrarNodos={mostrarNodos}
              isAdmin={isAdmin}
              colocando={!!colocando}
              enfocar={enfocar}
              onColocar={colocarAqui}
              onMover={moverPunto}
            />
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-4">
            <h2 className="font-display font-bold text-brand-800 mb-2">Sin ubicación ({sinUbicar.length})</h2>
            {sinUbicar.length === 0 ? (
              <p className="text-sm text-brand-500">Todo está ubicado en el mapa. 🎉</p>
            ) : (
              <div className="space-y-2">
                {sinUbicar.map((f) => (
                  <div key={`${f.tipoFila}-${f.id}`} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {f.tipoFila === 'nap' ? '🔌' : EMOJI_NODO[f.tipo] || '📍'} <strong>{f.nombre}</strong>
                      <span className="text-brand-400"> · {f.ciudad}</span>
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '2px 10px' }}
                        onClick={() => setColocando({ tipo: f.tipoFila, id: f.id, nombre: f.nombre })}
                      >
                        📍 Ubicar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4">
            <h2 className="font-display font-bold text-brand-800 mb-2">Nodos ({nodos.length})</h2>
            {nodos.length === 0 ? (
              <p className="text-sm text-brand-500">{isAdmin ? 'Crea el primero con ➕ Nodo.' : 'Todavía no hay nodos registrados.'}</p>
            ) : (
              <div className="space-y-2">
                {nodos.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-2 text-sm">
                    <button
                      type="button"
                      className="text-left"
                      onClick={() => n.lat != null && setEnfocar({ tipo: 'nodo', id: n.id })}
                      title={n.lat != null ? 'Ver en el mapa' : 'Sin ubicación'}
                    >
                      {EMOJI_NODO[n.tipo] || '📍'} <strong>{n.nombre}</strong>
                      <span className="text-brand-400"> · {n.ciudad}</span>
                    </button>
                    {isAdmin && (
                      <button type="button" className="btn-secondary" style={{ padding: '2px 10px' }} onClick={() => setModalNodo({ nodo: n })}>
                        ✏️
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <p className="text-xs text-brand-400">
              Para corregir la posición de una NAP o un nodo, arrastra su punto en el mapa.
            </p>
          )}
        </div>
      </div>

      {modalNodo && (
        <ModalNodo
          key={modalNodo.nodo?.id || 'nuevo'}
          nodo={modalNodo.nodo}
          ciudadInicial={ciudad !== 'todas' ? ciudad : SUCURSALES[0]}
          onCerrar={() => setModalNodo(null)}
          onGuardado={nodoGuardado}
        />
      )}
    </AppShell>
  );
}
