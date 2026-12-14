'use client';

import { useEffect, useMemo, useState } from 'react';
import AppShell from '@/components/AppShell';
import EsquemaNap from '@/components/EsquemaNap';
import { PuntoServicio } from '@/components/EstadoServicio';
import { supabase } from '@/lib/supabaseClient';
import { usePerfil } from '@/lib/usePerfil';
import { useSucursalActiva } from '@/lib/useSucursalActiva';
import { useServicioBloqueado } from '@/lib/useServicioBloqueado';
import { SUCURSALES } from '@/lib/sucursales';
import { HILOS, hiloDe, puertosDe } from '@/lib/fibras';
import { traerTodo } from '@/lib/supabasePaginado';
import { formatearCoordenadas, parseCoordenadas } from '@/lib/ubicacion';

const COLOR_CIUDAD = {
  'El Alto': { fondo: '#E6EEFB', texto: '#1F4E9C' },
  Tarija: { fondo: '#FDEFD8', texto: '#8A5300' },
  Copacabana: { fondo: '#DDF3EE', texto: '#0F6E56' },
};

const ordenNatural = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true });

const coincide = (p, q) =>
  [p.etiqueta, p.clientes?.nombre, p.clientes?.codigo].some((t) => (t || '').toLowerCase().includes(q));

function mensajeError(error) {
  const texto = error?.message || String(error);
  if (/naps|nap_puertos|schema cache|does not exist/i.test(texto)) {
    return `${texto} — ¿Ya ejecutaste supabase/naps_migracion.sql en Supabase?`;
  }
  return texto;
}

function Fondo({ onCerrar, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.45)' }}
      onClick={onCerrar}
    >
      <div
        className="card p-5 w-full max-w-md"
        style={{ maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

// ---------- Cuadro de un puerto: asignar cliente / nombre, reservar, liberar ----------
function ModalPuerto({ nap, puerto, fila, todosLosPuertos, napsPorId, bloqueados, isAdmin, onCerrar, onGuardado }) {
  const hilo = hiloDe(puerto);
  const [modo, setModo] = useState(fila?.cliente_id || !fila?.etiqueta ? 'cliente' : 'texto');
  const [clienteSel, setClienteSel] = useState(fila?.clientes || null);
  const [busq, setBusq] = useState('');
  const [resultados, setResultados] = useState([]);
  const [etiqueta, setEtiqueta] = useState(fila?.etiqueta || '');
  const [estado, setEstado] = useState(fila?.estado || 'ocupado');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // ¿Dónde está ya cada cliente? Para avisar que se va a mover.
  const dondeEsta = useMemo(() => {
    const m = new Map();
    for (const p of todosLosPuertos) {
      if (p.cliente_id) m.set(p.cliente_id, `${napsPorId.get(p.nap_id)?.nombre || 'otra NAP'} · puerto ${p.puerto}`);
    }
    return m;
  }, [todosLosPuertos, napsPorId]);

  async function buscar(texto) {
    setBusq(texto);
    const t = texto.trim().replace(/[%,()]/g, ' ');
    if (t.length < 2) {
      setResultados([]);
      return;
    }
    const { data } = await supabase
      .from('clientes')
      .select('id, codigo, nombre, ciudad, activo, estado_retiro')
      .eq('ciudad', nap.ciudad)
      .or(`nombre.ilike.%${t}%,codigo.ilike.%${t}%`)
      .order('nombre')
      .limit(8);
    setResultados(data || []);
  }

  async function guardar() {
    setError('');
    if (modo === 'cliente' && !clienteSel) return setError('Elige un cliente de la lista.');
    if (modo === 'texto' && !etiqueta.trim()) return setError('Escribe un nombre.');
    setGuardando(true);
    try {
      const clienteId = modo === 'cliente' ? clienteSel.id : null;
      if (clienteId) {
        // Un cliente solo puede estar en un puerto: se saca de donde estaba.
        const { error: e0 } = await supabase.from('nap_puertos').delete().eq('cliente_id', clienteId);
        if (e0) throw e0;
      }
      const { error: e1 } = await supabase.from('nap_puertos').upsert(
        { nap_id: nap.id, puerto, cliente_id: clienteId, etiqueta: modo === 'texto' ? etiqueta.trim() : null, estado },
        { onConflict: 'nap_id,puerto' }
      );
      if (e1) throw e1;
      onGuardado(`✅ ${nap.nombre} · puerto ${puerto} (${hilo.nombre}) guardado.`);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  async function liberar() {
    setGuardando(true);
    setError('');
    const { error: e } = await supabase.from('nap_puertos').delete().eq('nap_id', nap.id).eq('puerto', puerto);
    setGuardando(false);
    if (e) return setError(mensajeError(e));
    onGuardado(`✅ ${nap.nombre} · puerto ${puerto} (${hilo.nombre}) liberado.`);
  }

  const cabecera = (
    <div className="flex items-center gap-3 mb-4">
      <span
        style={{
          width: 38,
          height: 38,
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
        {puerto}
      </span>
      <div>
        <h2 className="font-display text-lg font-bold text-brand-800">
          {nap.nombre} · puerto {puerto}
        </h2>
        <p className="text-sm text-brand-500">Hilo {hilo.nombre} · {nap.ciudad}</p>
      </div>
    </div>
  );

  if (!isAdmin) {
    const cliente = fila?.clientes;
    return (
      <Fondo onCerrar={onCerrar}>
        {cabecera}
        <p className="text-sm mb-4">
          {!fila ? 'Puerto libre.' : cliente ? `${cliente.nombre} (${cliente.codigo})` : fila.etiqueta}
          {fila && fila.estado !== 'ocupado' && ` · ${fila.estado === 'reservado' ? 'Reservado' : 'Dañado'}`}
        </p>
        <button type="button" className="btn-secondary w-full" onClick={onCerrar}>
          Cerrar
        </button>
      </Fondo>
    );
  }

  return (
    <Fondo onCerrar={onCerrar}>
      {cabecera}

      <div className="flex gap-2 mb-3">
        {[
          ['cliente', '👤 Cliente del CRM'],
          ['texto', '✏️ Escribir nombre'],
        ].map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            className={modo === valor ? 'btn-primary flex-1' : 'btn-secondary flex-1'}
            onClick={() => setModo(valor)}
          >
            {texto}
          </button>
        ))}
      </div>

      {modo === 'cliente' ? (
        <div className="mb-3">
          {clienteSel ? (
            <div className="flex items-center justify-between rounded-lg p-3" style={{ background: '#F5F7F6' }}>
              <span className="text-sm">
                <PuntoServicio activo={clienteSel.activo} retirado={clienteSel.estado_retiro === 'retirado'} bloqueado={bloqueados.has(clienteSel.id)} />
                <strong>{clienteSel.nombre}</strong>{' '}
                <span className="font-mono text-xs text-brand-400">{clienteSel.codigo}</span>
                {dondeEsta.has(clienteSel.id) && (clienteSel.id !== fila?.cliente_id) && (
                  <span className="block text-xs mt-1" style={{ color: '#8A5300' }}>
                    Está en {dondeEsta.get(clienteSel.id)}: se moverá aquí.
                  </span>
                )}
              </span>
              <button type="button" className="text-sm underline text-brand-500" onClick={() => setClienteSel(null)}>
                Cambiar
              </button>
            </div>
          ) : (
            <>
              <label className="label">Buscar cliente de {nap.ciudad}</label>
              <input className="input" placeholder="Nombre o código…" value={busq} onChange={(e) => buscar(e.target.value)} autoFocus />
              {resultados.length > 0 && (
                <div className="border border-brand-100 rounded-lg mt-1 max-h-48 overflow-y-auto">
                  {resultados.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        setClienteSel(c);
                        setResultados([]);
                      }}
                      className="block w-full text-left px-3 py-2 text-sm hover:bg-brand-50"
                    >
                      <PuntoServicio activo={c.activo} retirado={c.estado_retiro === 'retirado'} bloqueado={bloqueados.has(c.id)} />
                      {c.nombre} <span className="text-brand-400 font-mono text-xs">({c.codigo})</span>
                      {dondeEsta.has(c.id) && <span className="text-xs ml-1" style={{ color: '#8A5300' }}>· ya en {dondeEsta.get(c.id)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="mb-3">
          <label className="label">Nombre (para quien no está en el CRM, o un apunte como “reserva”)</label>
          <input className="input" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Ej. Tienda doña Rosa" />
        </div>
      )}

      <div className="mb-3">
        <label className="label">Estado del puerto</label>
        <div className="flex gap-2">
          {[
            ['ocupado', 'Ocupado'],
            ['reservado', '🟡 Reservado'],
            ['danado', '⚠️ Dañado'],
          ].map(([valor, texto]) => (
            <button key={valor} type="button" className={estado === valor ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setEstado(valor)}>
              {texto}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm mb-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}

      <div className="space-y-2">
        <button type="button" className="btn-primary w-full" disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        {fila && (
          <button type="button" className="btn-secondary w-full" disabled={guardando} onClick={liberar}>
            🔓 Dejar el puerto libre
          </button>
        )}
        <button type="button" className="btn-secondary w-full" disabled={guardando} onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </Fondo>
  );
}

// ---------- Cuadro para editar los datos de una NAP o eliminarla ----------
function ModalNap({ nap, cantidadUsados, onCerrar, onGuardado, onEliminada }) {
  const [nombre, setNombre] = useState(nap.nombre);
  const [ubicacion, setUbicacion] = useState(nap.ubicacion || '');
  const [hiloEntrada, setHiloEntrada] = useState(nap.hilo_entrada || '');
  const [notas, setNotas] = useState(nap.notas || '');
  const [coords, setCoords] = useState(nap.lat != null ? formatearCoordenadas(nap.lat, nap.lng) : '');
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
    if (!nombre.trim()) return setError('La NAP necesita un nombre.');
    let punto = null;
    if (coords.trim()) {
      punto = parseCoordenadas(coords);
      if (!punto) return setError('No entendí las coordenadas. Usa el formato -16.5043, -68.1627 o pega un enlace de Google Maps.');
    }
    setGuardando(true);
    setError('');
    const { error: e } = await supabase
      .from('naps')
      .update({
        nombre: nombre.trim(),
        ubicacion: ubicacion.trim() || null,
        hilo_entrada: hiloEntrada ? Number(hiloEntrada) : null,
        notas: notas.trim() || null,
        lat: punto ? punto.lat : null,
        lng: punto ? punto.lng : null,
      })
      .eq('id', nap.id);
    setGuardando(false);
    if (e) {
      return setError(/duplicate|unique/i.test(e.message) ? `Ya existe otra NAP llamada “${nombre.trim()}” en ${nap.ciudad}.` : mensajeError(e));
    }
    onGuardado(`✅ ${nombre.trim()} actualizada.`);
  }

  async function eliminar() {
    const aviso = cantidadUsados
      ? `¿Eliminar ${nap.nombre}? Se liberarán sus ${cantidadUsados} puerto(s) asignados. Esto no se puede deshacer.`
      : `¿Eliminar ${nap.nombre}? Esto no se puede deshacer.`;
    if (!window.confirm(aviso)) return;
    setGuardando(true);
    const { error: e } = await supabase.from('naps').delete().eq('id', nap.id);
    setGuardando(false);
    if (e) return setError(mensajeError(e));
    onEliminada(`🗑️ ${nap.nombre} eliminada.`);
  }

  return (
    <Fondo onCerrar={onCerrar}>
      <h2 className="font-display text-lg font-bold text-brand-800 mb-1">Editar {nap.nombre}</h2>
      <p className="text-sm text-brand-500 mb-4">{nap.ciudad} · splitter {nap.tipo}</p>

      <div className="space-y-3">
        <div>
          <label className="label">Nombre</label>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <div>
          <label className="label">Ubicación (calle, poste, referencia)</label>
          <input className="input" value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} placeholder="Ej. Poste frente a la plaza" />
        </div>
        <div>
          <label className="label">Hilo de entrada (el que alimenta la NAP)</label>
          <select className="input" value={hiloEntrada} onChange={(e) => setHiloEntrada(e.target.value)}>
            <option value="">Sin indicar</option>
            {HILOS.map((h) => (
              <option key={h.n} value={h.n}>
                {h.n} · {h.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Coordenadas (también se pueden marcar en 🗺️ Mapa)</label>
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
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button type="button" className="btn-secondary w-full" disabled={guardando} onClick={onCerrar}>
          Cancelar
        </button>
        <button type="button" className="w-full text-sm underline" style={{ color: '#791F1F' }} disabled={guardando} onClick={eliminar}>
          🗑️ Eliminar esta NAP
        </button>
      </div>
    </Fondo>
  );
}

// ---------- Pantalla ----------
export default function NapsPage() {
  const { isAdmin } = usePerfil();
  const { sucursalActiva, esFija, elegir } = useSucursalActiva();
  const { bloqueados } = useServicioBloqueado();

  const [naps, setNaps] = useState([]);
  const [puertos, setPuertos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [ciudadFiltro, setCiudadFiltro] = useState('todas');
  const [ciudadNueva, setCiudadNueva] = useState(SUCURSALES[0]);
  const [busqueda, setBusqueda] = useState('');
  const [creando, setCreando] = useState(false);
  const [modalPuerto, setModalPuerto] = useState(null); // { nap, puerto }
  const [modalNap, setModalNap] = useState(null);

  // Enlace desde el mapa: /naps?q=NAP-01
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) setBusqueda(q);
  }, []);

  useEffect(() => {
    if (!sucursalActiva) return;
    setCiudadFiltro(sucursalActiva === 'Todas' ? 'todas' : sucursalActiva);
    if (sucursalActiva !== 'Todas') setCiudadNueva(sucursalActiva);
  }, [sucursalActiva]);

  async function cargar() {
    setLoading(true);
    let q = supabase.from('naps').select('*');
    if (ciudadFiltro !== 'todas') q = q.eq('ciudad', ciudadFiltro);
    const { data, error } = await q;
    if (error) {
      setMsg('No se pudieron cargar las NAP: ' + mensajeError(error));
      setNaps([]);
      setPuertos([]);
      setLoading(false);
      return;
    }
    const lista = (data || []).sort(ordenNatural);
    setNaps(lista);
    if (lista.length) {
      const { data: p } = await traerTodo(() => {
        let qp = supabase
          .from('nap_puertos')
          .select('*, clientes(id, codigo, nombre, activo, estado_retiro), naps!inner(ciudad)')
          .order('id');
        if (ciudadFiltro !== 'todas') qp = qp.eq('naps.ciudad', ciudadFiltro);
        return qp;
      });
      setPuertos(p || []);
    } else {
      setPuertos([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ciudadFiltro]);

  const ciudadParaCrear = ciudadFiltro !== 'todas' ? ciudadFiltro : ciudadNueva;

  // Un clic: crea la NAP con el siguiente número libre de la ciudad (NAP-01, NAP-02…).
  async function crearNap(tipo) {
    setCreando(true);
    setMsg('');
    try {
      const { data: existentes, error: e0 } = await supabase.from('naps').select('nombre').eq('ciudad', ciudadParaCrear);
      if (e0) throw e0;
      let max = 0;
      for (const e of existentes || []) {
        const m = /(\d+)\s*$/.exec(e.nombre);
        if (m) max = Math.max(max, Number(m[1]));
      }
      const nombre = `NAP-${String(max + 1).padStart(2, '0')}`;
      const { error: e1 } = await supabase.from('naps').insert({ nombre, ciudad: ciudadParaCrear, tipo });
      if (e1) throw e1;
      setMsg(`✅ ${nombre} (${tipo}) creada en ${ciudadParaCrear}. Toca un puerto para asignar un cliente, o ✏️ para poner su ubicación.`);
      await cargar();
    } catch (e) {
      setMsg('No se pudo crear la NAP: ' + mensajeError(e));
    } finally {
      setCreando(false);
    }
  }

  const q = busqueda.trim().toLowerCase();
  const puertosPorNap = useMemo(() => {
    const m = new Map();
    for (const p of puertos) {
      if (!m.has(p.nap_id)) m.set(p.nap_id, []);
      m.get(p.nap_id).push(p);
    }
    return m;
  }, [puertos]);
  const napsPorId = useMemo(() => new Map(naps.map((n) => [n.id, n])), [naps]);

  const napsVisibles = naps.filter((nap) => {
    if (!q) return true;
    if ([nap.nombre, nap.ubicacion, nap.notas].some((t) => (t || '').toLowerCase().includes(q))) return true;
    return (puertosPorNap.get(nap.id) || []).some((p) => coincide(p, q));
  });

  const totalPuertos = napsVisibles.reduce((s, n) => s + puertosDe(n.tipo), 0);
  const totalUsados = napsVisibles.reduce((s, n) => s + (puertosPorNap.get(n.id) || []).length, 0);

  const filaModal = modalPuerto
    ? (puertosPorNap.get(modalPuerto.nap.id) || []).find((p) => p.puerto === modalPuerto.puerto)
    : null;

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h1 className="font-display text-2xl font-bold text-brand-800">🔌 NAPs</h1>
        {esFija ? (
          <span className="text-sm text-brand-500">📍 Sucursal: {ciudadFiltro}</span>
        ) : (
          <select className="input md:max-w-[200px]" value={ciudadFiltro} onChange={(e) => { setCiudadFiltro(e.target.value); elegir(e.target.value === 'todas' ? 'Todas' : e.target.value); }}>
            <option value="todas">Todas las ciudades</option>
            {SUCURSALES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-brand-500 mb-4">
        Cada puerto del splitter usa el hilo de su color. Toca un puerto para ver o asignar quién está conectado.
      </p>

      <div className="card p-4 mb-4">
        <div className="flex flex-wrap gap-2 items-center">
          {isAdmin && (
            <>
              {ciudadFiltro === 'todas' && (
                <select className="input md:max-w-[170px]" value={ciudadNueva} onChange={(e) => setCiudadNueva(e.target.value)} title="Ciudad de la NAP nueva">
                  {SUCURSALES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="btn-primary" disabled={creando} onClick={() => crearNap('1x2')}>
                ➕ NAP 1x2
              </button>
              <button type="button" className="btn-primary" disabled={creando} onClick={() => crearNap('1x4')}>
                ➕ NAP 1x4
              </button>
              <button type="button" className="btn-primary" disabled={creando} onClick={() => crearNap('1x8')}>
                ➕ NAP 1x8
              </button>
              <span className="text-xs text-brand-400">en {ciudadParaCrear}</span>
            </>
          )}
          <input
            className="input md:max-w-[300px] md:ml-auto"
            placeholder="🔎 Buscar NAP o cliente…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2 items-center mt-3">
          <span className="text-xs text-brand-500">Colores de hilo:</span>
          {HILOS.slice(0, 8).map((h) => (
            <span
              key={h.n}
              className="text-xs"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              title={`Puerto ${h.n}`}
            >
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  background: h.hex,
                  color: h.texto,
                  border: h.hex === '#FFFFFF' ? '1px solid #BFC8C4' : 'none',
                  fontSize: 10,
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {h.n}
              </span>
              {h.nombre}
            </span>
          ))}
        </div>
      </div>

      {msg && <p className="text-sm mb-4 text-brand-700">{msg}</p>}

      {!loading && naps.length > 0 && (
        <p className="text-sm text-brand-500 mb-3">
          {napsVisibles.length} NAP · {totalUsados} de {totalPuertos} puertos usados · {totalPuertos - totalUsados} libres
        </p>
      )}

      {loading ? (
        <p className="text-brand-500">Cargando…</p>
      ) : napsVisibles.length === 0 ? (
        <div className="card p-6 text-center text-brand-500">
          {naps.length === 0
            ? isAdmin
              ? 'Todavía no hay NAP en esta ciudad. Crea la primera con ➕ NAP 1x2, 1x4 o 1x8.'
              : 'Todavía no hay NAP registradas en esta ciudad.'
            : 'Ninguna NAP coincide con la búsqueda.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {napsVisibles.map((nap) => {
            const filas = puertosPorNap.get(nap.id) || [];
            const total = puertosDe(nap.tipo);
            const color = COLOR_CIUDAD[nap.ciudad] || COLOR_CIUDAD['El Alto'];
            const resaltados = q ? new Set(filas.filter((p) => coincide(p, q)).map((p) => p.puerto)) : null;
            const entrada = nap.hilo_entrada ? hiloDe(nap.hilo_entrada) : null;
            return (
              <div key={nap.id} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-brand-800">{nap.nombre}</h2>
                    <span style={{ background: color.fondo, color: color.texto, padding: '2px 9px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                      📍 {nap.ciudad}
                    </span>
                    <span className="text-xs font-semibold text-brand-600" style={{ background: '#EEF3F1', padding: '2px 8px', borderRadius: 999 }}>
                      {nap.tipo}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-brand-500">
                      {filas.length}/{total} usados
                    </span>
                    {isAdmin && (
                      <button type="button" className="btn-secondary" style={{ padding: '2px 10px' }} onClick={() => setModalNap(nap)} title="Editar datos de la NAP">
                        ✏️
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs mb-2">
                  {nap.lat != null ? (
                    <a href={`/mapa?nap=${nap.id}`} className="underline text-brand-600">🗺️ Ver en el mapa</a>
                  ) : isAdmin ? (
                    <a href={`/mapa?colocar=nap:${nap.id}`} className="underline text-brand-600">📍 Ubicar en el mapa</a>
                  ) : (
                    <span className="text-brand-400">Sin ubicación en el mapa</span>
                  )}
                </p>

                {(nap.ubicacion || entrada || nap.notas) && (
                  <div className="text-xs text-brand-500 mb-3 space-y-1">
                    {nap.ubicacion && <p>📌 {nap.ubicacion}</p>}
                    {entrada && (
                      <p>
                        ⤵️ Entrada: hilo{' '}
                        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 999, background: entrada.hex, border: '1px solid #9AA5A0', verticalAlign: 'middle' }} />{' '}
                        {entrada.nombre}
                      </p>
                    )}
                    {nap.notas && <p>📝 {nap.notas}</p>}
                  </div>
                )}

                <EsquemaNap
                  nap={nap}
                  puertos={filas}
                  bloqueados={bloqueados}
                  resaltados={resaltados}
                  onPuerto={(puerto) => setModalPuerto({ nap, puerto })}
                />
              </div>
            );
          })}
        </div>
      )}

      {modalPuerto && (
        <ModalPuerto
          key={`${modalPuerto.nap.id}-${modalPuerto.puerto}`}
          nap={modalPuerto.nap}
          puerto={modalPuerto.puerto}
          fila={filaModal}
          todosLosPuertos={puertos}
          napsPorId={napsPorId}
          bloqueados={bloqueados}
          isAdmin={isAdmin}
          onCerrar={() => setModalPuerto(null)}
          onGuardado={async (m) => {
            setModalPuerto(null);
            setMsg(m);
            await cargar();
          }}
        />
      )}

      {modalNap && (
        <ModalNap
          key={modalNap.id}
          nap={modalNap}
          cantidadUsados={(puertosPorNap.get(modalNap.id) || []).length}
          onCerrar={() => setModalNap(null)}
          onGuardado={async (m) => {
            setModalNap(null);
            setMsg(m);
            await cargar();
          }}
          onEliminada={async (m) => {
            setModalNap(null);
            setMsg(m);
            await cargar();
          }}
        />
      )}
    </AppShell>
  );
}
