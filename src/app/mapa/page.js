'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import AppShell from '@/components/AppShell';
import { supabase } from '@/lib/supabaseClient';
import { usePerfil } from '@/lib/usePerfil';
import { useSucursalActiva } from '@/lib/useSucursalActiva';
import { SUCURSALES } from '@/lib/sucursales';
import { traerTodo } from '@/lib/supabasePaginado';
import { formatearCoordenadas, parseCoordenadas } from '@/lib/ubicacion';
import { formatearLargo, longitudM, redondear } from '@/lib/geometria';
import ImportarCables from '@/components/ImportarCables';
import BuscarCliente from '@/components/BuscarCliente';
import ExportarRed from '@/components/ExportarRed';
import PanelFactibilidad, { calcularResultado, lineasDeResultado } from '@/components/PanelFactibilidad';

const MapaRed = dynamic(() => import('@/components/MapaRed'), {
  ssr: false,
  loading: () => <div className="card p-6 text-center text-brand-500">Cargando mapa…</div>,
});

const TIPOS_NODO = ['OLT', 'Router', 'Torre', 'Otro'];
const EMOJI_NODO = { OLT: '📡', Router: '🛜', Torre: '🗼', Otro: '📍' };
const TABLA = { nap: 'naps', nodo: 'nodos', cliente: 'clientes' };
const COLUMNAS_CLIENTE = 'id, codigo, nombre, telefono, direccion, ciudad, activo, estado_retiro, servicio_bloqueado, lat, lng';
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

// ---------- Guardar o editar un cable ----------
const TIPOS_CABLE = ['Troncal', 'Distribución', 'Acometida'];
const COLOR_CABLE = { Troncal: '#C62828', 'Distribución': '#1565C0', Acometida: '#7B8794' };
const OPCIONES_HILOS = [2, 4, 6, 8, 12, 24, 36, 48, 72, 96, 144];
const PALETA_CABLE = ['#C62828', '#E65100', '#F9A825', '#2E7D32', '#00838F', '#1565C0', '#6A1B9A', '#AD1457', '#6D4C41', '#455A64', '#000000'];

function ModalCable({ cable, nuevo, trazado, ciudadInicial, etiquetas, onCerrar, onGuardado, onContinuar }) {
  // `trazado` es el recorrido ampliado de un cable ya guardado (al continuarlo).
  const puntos = trazado ? trazado.puntos : cable ? cable.puntos : nuevo.puntos;
  const largo = trazado ? longitudM(puntos) : cable ? Number(cable.longitud_m) : longitudM(puntos);
  const origen = trazado ? trazado.origen : cable ? (cable.origen_id ? { tipo: cable.origen_tipo, id: cable.origen_id } : null) : nuevo.origen;
  const destino = trazado ? trazado.destino : cable ? (cable.destino_id ? { tipo: cable.destino_tipo, id: cable.destino_id } : null) : nuevo.destino;
  const nombreDe = (x) => (x ? etiquetas.get(`${x.tipo}:${x.id}`) : null);
  const sugerido = nombreDe(origen) && nombreDe(destino) ? `${nombreDe(origen)} → ${nombreDe(destino)}` : '';

  const [nombre, setNombre] = useState(cable?.nombre || sugerido);
  const [ciudad, setCiudad] = useState(cable?.ciudad || ciudadInicial);
  const [tipo, setTipo] = useState(cable?.tipo || 'Distribución');
  const [hilos, setHilos] = useState(cable?.hilos ?? '');
  const [instalacion, setInstalacion] = useState(cable?.instalacion || '');
  const [notas, setNotas] = useState(cable?.notas || '');
  const [color, setColor] = useState(cable?.color || ''); // vacío = el color del tipo
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    if (!nombre.trim()) return setError('El cable necesita un nombre.');
    setGuardando(true);
    setError('');
    const base = {
      nombre: nombre.trim(),
      ciudad,
      tipo,
      hilos: hilos ? Number(hilos) : null,
      instalacion: instalacion || null,
      notas: notas.trim() || null,
      color: color || null,
    };
    const fila =
      cable && !trazado
        ? base
        : {
            ...base,
            puntos: redondear(puntos),
            longitud_m: Math.round(largo * 10) / 10,
            origen_tipo: origen?.tipo || null,
            origen_id: origen?.id || null,
            destino_tipo: destino?.tipo || null,
            destino_id: destino?.id || null,
          };
    const consulta = cable ? supabase.from('cables').update(fila).eq('id', cable.id) : supabase.from('cables').insert(fila);
    const { error: e } = await consulta;
    setGuardando(false);
    if (e) {
      return setError(
        /relation|cables|schema cache|does not exist/i.test(e.message)
          ? `${e.message} — ¿Ya ejecutaste supabase/cables_migracion.sql en Supabase?`
          : e.message
      );
    }
    onGuardado(`✅ Cable ${fila.nombre} guardado (${formatearLargo(largo)}).`);
  }

  async function eliminar() {
    if (!window.confirm(`¿Eliminar el cable ${cable.nombre}? Esto no se puede deshacer.`)) return;
    setGuardando(true);
    const { error: e } = await supabase.from('cables').delete().eq('id', cable.id);
    setGuardando(false);
    if (e) return setError(e.message);
    onGuardado(`🗑️ Cable ${cable.nombre} eliminado.`);
  }

  return (
    <Fondo onCerrar={onCerrar}>
      <h2 className="font-display text-lg font-bold text-brand-800 mb-1">{cable ? (trazado ? `Guardar ${cable.nombre} con el trazado ampliado` : `Editar ${cable.nombre}`) : 'Nuevo cable'}</h2>
      <p className="text-sm text-brand-500 mb-4">
        📏 {formatearLargo(largo)} · {puntos.length} puntos
        {(origen || destino) && ` · 🔗 ${nombreDe(origen) || '—'} → ${nombreDe(destino) || '—'}`}
      </p>
      {cable && !trazado && onContinuar && (
        <div className="rounded-lg p-3 mb-4" style={{ background: '#F5F7F6' }}>
          <p className="text-sm font-semibold text-brand-700 mb-2">〰️ Continuar este cable en el mapa</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => onContinuar(cable, false)}>
              ➕ Desde el final
            </button>
            <button type="button" className="btn-secondary" onClick={() => onContinuar(cable, true)}>
              ➕ Desde el inicio
            </button>
          </div>
        </div>
      )}
      <div className="space-y-3">
        <div>
          <label className="label">Nombre</label>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Troncal Av. Principal" autoFocus={!onContinuar} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Ciudad</label>
            <select className="input" value={ciudad} onChange={(e) => setCiudad(e.target.value)} disabled={!!cable}>
              {SUCURSALES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Tipo</label>
            <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)} style={{ borderLeft: `5px solid ${COLOR_CABLE[tipo]}` }}>
              {TIPOS_CABLE.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Cantidad de hilos</label>
            <select className="input" value={hilos} onChange={(e) => setHilos(e.target.value)}>
              <option value="">Sin indicar</option>
              {OPCIONES_HILOS.map((h) => (
                <option key={h} value={h}>{h}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Instalación</label>
            <select className="input" value={instalacion} onChange={(e) => setInstalacion(e.target.value)}>
              <option value="">Sin indicar</option>
              <option value="Aéreo">Aéreo</option>
              <option value="Subterráneo">Subterráneo</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">Color del trazado</label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setColor('')}
              className={color ? 'btn-secondary' : 'btn-primary'}
              style={{ padding: '2px 10px', fontSize: 13 }}
              title={`El color de ${tipo}`}
            >
              Automático
            </button>
            {PALETA_CABLE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                style={{ width: 28, height: 28, borderRadius: 999, background: c, border: color.toLowerCase() === c.toLowerCase() ? '3px solid #123' : '2px solid #fff', boxShadow: '0 0 0 1px #9AA5A0', cursor: 'pointer' }}
              />
            ))}
            <input
              type="color"
              value={color || COLOR_CABLE[tipo]}
              onChange={(e) => setColor(e.target.value)}
              title="Otro color"
              style={{ width: 36, height: 30, padding: 0, border: '1px solid #CFE3DC', borderRadius: 6 }}
            />
          </div>
          <div style={{ marginTop: 8, height: 6, borderRadius: 3, background: color || COLOR_CABLE[tipo] }} />
        </div>
        <div>
          <label className="label">Notas</label>
          <textarea className="input" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm mt-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
      <div className="space-y-2 mt-4">
        <button type="button" className="btn-primary w-full" disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : cable ? 'Guardar cambios' : 'Guardar cable'}
        </button>
        <button type="button" className="btn-secondary w-full" disabled={guardando} onClick={onCerrar}>
          {cable && !trazado ? 'Cancelar' : 'Volver al mapa (sigues dibujando)'}
        </button>
        {cable && !trazado && (
          <button type="button" className="w-full text-sm underline" style={{ color: '#791F1F' }} disabled={guardando} onClick={eliminar}>
            🗑️ Eliminar este cable
          </button>
        )}
      </div>
    </Fondo>
  );
}

// ---------- Pantalla ----------
export default function MapaPage() {
  const { isAdmin } = usePerfil();
  const { sucursalActiva, esFija, elegir } = useSucursalActiva();

  const [ciudad, setCiudad] = useState('todas');
  const [naps, setNaps] = useState([]);
  const [nodos, setNodos] = useState([]);
  const [usados, setUsados] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [mostrarNaps, setMostrarNaps] = useState(true);
  const [mostrarNodos, setMostrarNodos] = useState(true);
  const [colocando, setColocando] = useState(null); // { tipo, id, nombre }
  const [editarPosiciones, setEditarPosiciones] = useState(false); // por defecto las NAP y nodos quedan fijos
  const [ultimoMovimiento, setUltimoMovimiento] = useState(null); // { tipo, id, nombre, antes: { lat, lng } }
  const [enfocar, setEnfocar] = useState(null);
  const [modalNodo, setModalNodo] = useState(null); // { nodo }
  const [cables, setCables] = useState([]);
  const [mostrarCables, setMostrarCables] = useState(true);
  const [dibujo, setDibujo] = useState(null); // { puntos: [[lat,lng]], snaps: [null | {tipo,id}] }
  const [modalCable, setModalCable] = useState(null); // { cable } para editar, { nuevo } al terminar de dibujar
  const [importando, setImportando] = useState(false);
  const [filtroCable, setFiltroCable] = useState('');
  const [colorLote, setColorLote] = useState('#E65100');
  const [clientesMapa, setClientesMapa] = useState([]);
  const [mostrarClientes, setMostrarClientes] = useState(true);
  const [ocupados, setOcupados] = useState(new Map()); // nap_id → Set de puertos ocupados
  const [verFact, setVerFact] = useState(false);
  const [fact, setFact] = useState(null); // { lat, lng, nombre, clave }
  const [marcandoFact, setMarcandoFact] = useState(false);
  const [alcance, setAlcanceEstado] = useState(200);
  const [modalCliente, setModalCliente] = useState(null); // { modo: 'ubicar' | 'guardarPunto' }
  const [exportando, setExportando] = useState(false);

  // El alcance de acometida se recuerda en este navegador.
  useEffect(() => {
    const g = Number(localStorage.getItem('alcanceAcometida'));
    if (g >= 30 && g <= 2000) setAlcanceEstado(g);
  }, []);
  const setAlcance = (v) => {
    setAlcanceEstado(v);
    try {
      localStorage.setItem('alcanceAcometida', String(v));
    } catch {}
  };

  const pendiente = useRef(null); // acción que viene en el enlace (?nap=… / ?colocar=…)
  const arrancoPorUrl = useRef(false);

  // Enlaces desde NAPs: /mapa?nap=ID  o  /mapa?colocar=nap:ID
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const nap = sp.get('nap');
    const cli = sp.get('cliente');
    const colocar = sp.get('colocar');
    if (!nap && !cli && !colocar) return;
    arrancoPorUrl.current = true;
    const [tipoUrl, id] = colocar ? colocar.split(':') : cli ? ['cliente', cli] : ['nap', nap];
    const tipo = tipoUrl === 'nodo' || tipoUrl === 'cliente' ? tipoUrl : 'nap';
    pendiente.current = { modo: colocar ? 'colocar' : 'enfocar', tipo, id };
    supabase
      .from(TABLA[tipo])
      .select(tipo === 'cliente' ? 'ciudad, nombre' : 'ciudad')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.nombre) pendiente.current = { ...pendiente.current, nombre: data.nombre };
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
      let q = supabase.from('nap_puertos').select('nap_id, puerto, naps!inner(ciudad)').order('id');
      if (filtrar) q = q.eq('naps.ciudad', ciudad);
      return q;
    });
    const cuenta = new Map();
    const mapaOcupados = new Map();
    for (const f of filas || []) {
      cuenta.set(f.nap_id, (cuenta.get(f.nap_id) || 0) + 1);
      if (!mapaOcupados.has(f.nap_id)) mapaOcupados.set(f.nap_id, new Set());
      mapaOcupados.get(f.nap_id).add(f.puerto);
    }
    setUsados(cuenta);
    setOcupados(mapaOcupados);

    // Los cables no impiden usar el mapa si todavía no se creó su tabla.
    const rc = await traerTodo(() => {
      let q = supabase.from('cables').select('*').order('id');
      if (filtrar) q = q.eq('ciudad', ciudad);
      return q;
    });
    setCables(rc.error ? [] : (rc.data || []).sort(ordenNatural));
    const listaClientes = await cargarClientes(filtrar);
    setLoading(false);

    const acc = pendiente.current;
    if (acc) {
      pendiente.current = null;
      if (acc.tipo === 'cliente') {
        const fila = listaClientes.find((x) => x.id === acc.id);
        if (acc.modo === 'colocar') setColocando({ tipo: 'cliente', id: acc.id, nombre: acc.nombre || fila?.nombre || 'el cliente' });
        else if (fila) setEnfocar({ tipo: 'punto', lat: fila.lat, lng: fila.lng });
      } else {
        const fila = (acc.tipo === 'nap' ? listaNaps : listaNodos).find((x) => x.id === acc.id);
        if (fila) {
          if (acc.modo === 'colocar') setColocando({ tipo: acc.tipo, id: fila.id, nombre: fila.nombre });
          else if (fila.lat != null) setEnfocar({ tipo: acc.tipo, id: fila.id });
        }
      }
    }
  }

  // Domicilios de clientes que ya tienen ubicación. No impide usar el mapa si todavía no existen las columnas.
  async function cargarClientes(filtrar = ciudad !== 'todas') {
    const r = await traerTodo(() => {
      let q = supabase.from('clientes').select(COLUMNAS_CLIENTE).not('lat', 'is', null).order('id');
      if (filtrar) q = q.eq('ciudad', ciudad);
      return q;
    });
    const lista = r.error ? [] : r.data || [];
    setClientesMapa(lista);
    return lista;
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
    else if (tipo === 'cliente') setClientesMapa(aplicar);
    else setNodos(aplicar);
  };

  async function colocarAqui(lat, lng) {
    // Primero: se está marcando el lugar de una consulta de factibilidad.
    if (marcandoFact) {
      setFact({ lat, lng, nombre: '', clave: Date.now() });
      setMarcandoFact(false);
      return;
    }
    if (!colocando) return;
    const c = colocando;
    const { error } = await supabase.from(TABLA[c.tipo]).update({ lat, lng }).eq('id', c.id);
    if (error) return setMsg('No se pudo guardar la ubicación: ' + mensajeError(error));
    setColocando(null);
    if (c.tipo === 'cliente') {
      await cargarClientes();
      setEnfocar({ tipo: 'punto', lat, lng });
      return setMsg(`✅ El domicilio de ${c.nombre} quedó ubicado. Si no es el punto exacto, pulsa 🔒 Posiciones fijas para desbloquear y arrástralo.`);
    }
    cambiarLocal(c.tipo, c.id, { lat, lng });
    setEnfocar({ tipo: c.tipo, id: c.id });
    setMsg(`✅ ${c.nombre} quedó ubicada en el mapa. Si no es el punto exacto, pulsa 🔒 Posiciones fijas para desbloquear y arrástrala.`);
  }

  // Si se deja activada la edición de posiciones, se vuelve a bloquear sola a los 5 minutos.
  useEffect(() => {
    if (!editarPosiciones) return;
    const t = setTimeout(() => {
      setEditarPosiciones(false);
      setMsg('🔒 Las posiciones se bloquearon de nuevo por inactividad.');
    }, 5 * 60 * 1000);
    return () => clearTimeout(t);
  }, [editarPosiciones]);

  async function deshacerMovimiento() {
    const u = ultimoMovimiento;
    if (!u) return;
    const { error } = await supabase.from(TABLA[u.tipo]).update(u.antes).eq('id', u.id);
    if (error) return setMsg('No se pudo deshacer: ' + mensajeError(error));
    cambiarLocal(u.tipo, u.id, u.antes);
    setUltimoMovimiento(null);
    setMsg(`↩️ ${u.nombre} volvió a su posición anterior.`);
  }

  async function moverPunto(tipo, id, lat, lng) {
    const fila = (tipo === 'nap' ? naps : tipo === 'cliente' ? clientesMapa : nodos).find((x) => x.id === id);
    // Un arrastre por error no se guarda: hay que confirmarlo.
    if (!window.confirm(`¿Mover ${fila?.nombre || 'este punto'} a la nueva posición?`)) {
      // Se redibuja desde los datos guardados, así el punto vuelve a su lugar.
      if (tipo === 'nap') setNaps((prev) => [...prev]);
      else if (tipo === 'cliente') setClientesMapa((prev) => [...prev]);
      else setNodos((prev) => [...prev]);
      return;
    }
    const { error } = await supabase.from(TABLA[tipo]).update({ lat, lng }).eq('id', id);
    if (error) {
      setMsg('No se pudo guardar la nueva posición: ' + mensajeError(error));
      return cargar();
    }
    cambiarLocal(tipo, id, { lat, lng });
    if (fila && fila.lat != null) setUltimoMovimiento({ tipo, id, nombre: fila.nombre, antes: { lat: fila.lat, lng: fila.lng } });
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

  // Factibilidad del lugar elegido, con las NAP y cables que se ven en el mapa.
  const resultadoFact = useMemo(
    () => (fact ? calcularResultado(fact, { naps, ocupados, cables, alcance }) : null),
    [fact, naps, ocupados, cables, alcance]
  );
  const factibilidadMapa = useMemo(
    () => (fact && resultadoFact ? { lat: fact.lat, lng: fact.lng, alcance, clave: fact.clave, lineas: lineasDeResultado(resultadoFact) } : null),
    [fact, resultadoFact, alcance]
  );

  async function guardarPuntoComoDomicilio(c) {
    if (!fact) return;
    const aviso = `¿Guardar este punto como domicilio de ${c.nombre}?${c.lat != null ? ' Ya tenía otra ubicación: se reemplazará.' : ''}`;
    if (!window.confirm(aviso)) return;
    const { error } = await supabase.from('clientes').update({ lat: fact.lat, lng: fact.lng }).eq('id', c.id);
    setModalCliente(null);
    if (error) return setMsg('No se pudo guardar el domicilio: ' + mensajeError(error));
    await cargarClientes();
    setMsg(`✅ Domicilio de ${c.nombre} guardado.`);
  }

  const etiquetas = useMemo(() => {
    const m = new Map();
    for (const n of naps) m.set(`nap:${n.id}`, n.nombre);
    for (const n of nodos) m.set(`nodo:${n.id}`, n.nombre);
    return m;
  }, [naps, nodos]);

  function empezarCable() {
    setColocando(null);
    setDibujo({ puntos: [], snaps: [] });
    setMsg('');
  }
  function puntoDibujo(lat, lng, snap) {
    setDibujo((d) => (d ? { puntos: [...d.puntos, [lat, lng]], snaps: [...d.snaps, snap] } : d));
  }
  function deshacerPunto() {
    setDibujo((d) => (d ? { puntos: d.puntos.slice(0, -1), snaps: d.snaps.slice(0, -1) } : d));
  }
  // Continúa un cable ya guardado: el recorrido existente queda como punto de partida y
  // cada toque agrega puntos al final (o al inicio, si se elige "desde el inicio").
  function continuarCable(cable, desdeElInicio) {
    const snaps = cable.puntos.map(() => null);
    if (cable.origen_id) snaps[0] = { tipo: cable.origen_tipo, id: cable.origen_id };
    if (cable.destino_id) snaps[snaps.length - 1] = { tipo: cable.destino_tipo, id: cable.destino_id };
    const puntos = desdeElInicio ? [...cable.puntos].reverse() : [...cable.puntos];
    const s = desdeElInicio ? [...snaps].reverse() : snaps;
    setModalCable(null);
    setColocando(null);
    setDibujo({ puntos, snaps: s, cableId: cable.id, invertido: !!desdeElInicio, nombre: cable.nombre });
    const ultimo = puntos[puntos.length - 1];
    setEnfocar({ tipo: 'punto', lat: ultimo[0], lng: ultimo[1] });
    setMsg('');
  }
  function terminarCable() {
    if (!dibujo || dibujo.puntos.length < 2) return setMsg('Marca al menos 2 puntos para formar un cable.');
    if (dibujo.cableId) {
      const cable = cables.find((c) => c.id === dibujo.cableId);
      if (!cable) return setMsg('No encontré el cable que se estaba continuando.');
      // Si se continuó desde el inicio, se devuelve a su sentido original.
      const ps = dibujo.invertido ? [...dibujo.puntos].reverse() : dibujo.puntos;
      const ss = dibujo.invertido ? [...dibujo.snaps].reverse() : dibujo.snaps;
      return setModalCable({ cable, trazado: { puntos: ps, origen: ss[0] || null, destino: ss[ss.length - 1] || null } });
    }
    setModalCable({ nuevo: { puntos: dibujo.puntos, origen: dibujo.snaps[0] || null, destino: dibujo.snaps[dibujo.snaps.length - 1] || null } });
  }
  async function cableGuardado(mensaje) {
    setModalCable(null);
    setDibujo(null);
    setMsg(mensaje);
    await cargar();
  }

  // Pinta (o quita el color a) todos los cables que se ven en la lista lateral.
  async function pintarLista(color) {
    const ids = cablesVisibles.map((c) => c.id);
    if (!ids.length) return;
    const texto = color ? 'del color elegido' : 'con el color automático de su tipo';
    if (ids.length > 1 && !window.confirm(`¿Pintar ${ids.length} cables ${texto}?`)) return;
    for (let i = 0; i < ids.length; i += 50) {
      const { error } = await supabase.from('cables').update({ color }).in('id', ids.slice(i, i + 50));
      if (error) return setMsg('No se pudo pintar: ' + mensajeError(error));
    }
    const set = new Set(ids);
    setCables((prev) => prev.map((c) => (set.has(c.id) ? { ...c, color } : c)));
    setMsg(`🎨 ${ids.length} cable${ids.length === 1 ? '' : 's'} ${color ? 'pintado' + (ids.length === 1 ? '' : 's') : 'con color automático'}.`);
  }

  const cablesVisibles = cables.filter((c) => !filtroCable.trim() || c.nombre.toLowerCase().includes(filtroCable.trim().toLowerCase()));
  const largoCables = cables.reduce((s, c) => s + (Number(c.longitud_m) || 0), 0);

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
          <select className="input md:max-w-[200px]" value={ciudad} onChange={(e) => { setCiudad(e.target.value); elegir(e.target.value === 'todas' ? 'Todas' : e.target.value); }}>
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
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" checked={mostrarCables} onChange={(e) => setMostrarCables(e.target.checked)} /> 〰️ Cables ({cables.length})
          </label>
          <label className="text-sm flex items-center gap-2" title="Los domicilios se dibujan al acercar el mapa">
            <input type="checkbox" checked={mostrarClientes} onChange={(e) => setMostrarClientes(e.target.checked)} /> 🏠 Domicilios ({clientesMapa.length})
          </label>
          <button
            type="button"
            className={verFact ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              setVerFact((v) => !v);
              setMarcandoFact(false);
            }}
          >
            🎯 Factibilidad
          </button>
          {isAdmin && (
            <>
              <button type="button" className="btn-primary" onClick={() => setModalNodo({ nodo: null })}>
                ➕ Nodo
              </button>
              <button type="button" className="btn-primary" disabled={!!dibujo} onClick={empezarCable}>
                ➕ Cable
              </button>
              <button type="button" className="btn-secondary" onClick={() => setImportando(true)}>
                📥 Importar KMZ
              </button>
              <button type="button" className="btn-secondary" onClick={() => setExportando(true)}>
                📤 Exportar KMZ
              </button>
              <button type="button" className="btn-secondary" onClick={() => setModalCliente({ modo: 'ubicar' })} title="Elegir un cliente y marcar su domicilio en el mapa">
                🏠 Ubicar cliente
              </button>
              <button
                type="button"
                className={editarPosiciones ? 'btn-primary' : 'btn-secondary'}
                style={editarPosiciones ? { background: '#B7791F' } : undefined}
                onClick={() => setEditarPosiciones((v) => !v)}
                title="Mientras estén fijas, las NAP y los nodos no se pueden arrastrar por error"
              >
                {editarPosiciones ? '🔓 Editando posiciones' : '🔒 Posiciones fijas'}
              </button>
            </>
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
            {Object.entries(COLOR_CABLE).map(([t, c]) => (
              <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 18, height: 4, borderRadius: 2, background: c }} /> {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {msg && (
        <p className="text-sm mb-3 text-brand-700">
          {msg}
          {ultimoMovimiento && msg.startsWith('✅ Ubicación actualizada') && (
            <>
              {' '}
              <button type="button" className="underline" onClick={deshacerMovimiento}>
                ↩️ Deshacer
              </button>
            </>
          )}
        </p>
      )}

      {isAdmin && editarPosiciones && (
        <div className="card p-3 mb-3 flex flex-wrap items-center justify-between gap-2" style={{ background: '#FFF4D6', border: '2px solid #E0A800' }}>
          <span className="text-sm font-semibold">🔓 Puedes arrastrar las NAP y los nodos. Cada movimiento pide confirmación.</span>
          <button type="button" className="btn-primary" onClick={() => setEditarPosiciones(false)}>🔒 Bloquear</button>
        </div>
      )}

      {colocando && (
        <div className="card p-3 mb-3 flex flex-wrap items-center justify-between gap-2" style={{ background: '#FFF4D6', border: '2px solid #E0A800' }}>
          <span className="text-sm font-semibold">📍 Toca el mapa donde está {colocando.nombre}</span>
          <button type="button" className="btn-secondary" onClick={() => setColocando(null)}>Cancelar</button>
        </div>
      )}

      {verFact && (
        <PanelFactibilidad
          ciudad={ciudad}
          fact={fact}
          setFact={setFact}
          resultado={resultadoFact}
          marcando={marcandoFact}
          setMarcando={(v) => {
            setMarcandoFact(v);
            if (v) {
              setColocando(null);
              setDibujo(null);
            }
          }}
          alcance={alcance}
          setAlcance={setAlcance}
          onVerNap={(nap) => setEnfocar({ tipo: 'nap', id: nap.id })}
          onGuardarDomicilio={isAdmin ? () => setModalCliente({ modo: 'guardarPunto' }) : null}
          onCerrar={() => {
            setVerFact(false);
            setMarcandoFact(false);
          }}
        />
      )}

      {marcandoFact && (
        <div className="card p-3 mb-3 flex flex-wrap items-center justify-between gap-2" style={{ background: '#E6EEFB', border: '2px solid #1565C0' }}>
          <span className="text-sm font-semibold">📌 Toca el mapa en el lugar que quieres evaluar</span>
          <button type="button" className="btn-secondary" onClick={() => setMarcandoFact(false)}>Cancelar</button>
        </div>
      )}

      {dibujo && (
        <div className="card p-3 mb-3 flex flex-wrap items-center justify-between gap-2" style={{ background: '#FFF1DD', border: '2px solid #F28A1B' }}>
          <span className="text-sm font-semibold">
            {dibujo.cableId ? `〰️ Continuando ${dibujo.nombre}: toca el mapa para agregar puntos${dibujo.invertido ? ' al inicio' : ' al final'}. Deshacer quita los últimos.` : '〰️ Toca el mapa para marcar el recorrido. Si tocas una NAP o un nodo, el cable se pega a él.'}
            <span className="font-normal"> · {dibujo.puntos.length} puntos · {formatearLargo(longitudM(dibujo.puntos))}</span>
          </span>
          <span className="flex gap-2">
            <button type="button" className="btn-secondary" disabled={dibujo.puntos.length === 0} onClick={deshacerPunto}>↩️ Deshacer</button>
            <button type="button" className="btn-primary" disabled={dibujo.puntos.length < 2} onClick={terminarCable}>✅ Terminar</button>
            <button type="button" className="btn-secondary" onClick={() => setDibujo(null)}>Cancelar</button>
          </span>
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
              cables={cables}
              etiquetas={etiquetas}
              mostrarNaps={mostrarNaps}
              mostrarNodos={mostrarNodos}
              mostrarCables={mostrarCables}
              clientes={clientesMapa}
              mostrarClientes={mostrarClientes}
              factibilidad={factibilidadMapa}
              ocultarCable={dibujo?.cableId || null}
              isAdmin={isAdmin}
              editarPosiciones={editarPosiciones}
              colocando={!!colocando || marcandoFact}
              dibujando={!!dibujo}
              borrador={dibujo?.puntos}
              enfocar={enfocar}
              onColocar={colocarAqui}
              onMover={moverPunto}
              onPuntoDibujo={puntoDibujo}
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

          <div className="card p-4">
            <h2 className="font-display font-bold text-brand-800 mb-1">Cables ({cables.length})</h2>
            {cables.length > 0 && <p className="text-xs text-brand-500 mb-2">Largo total: {formatearLargo(largoCables)}</p>}
            {cables.length === 0 ? (
              <p className="text-sm text-brand-500">
                {isAdmin ? 'Dibuja el primero con ➕ Cable, o importa un KMZ.' : 'Todavía no hay cables registrados.'}
              </p>
            ) : (
              <>
                <input className="input mb-2" placeholder="🔎 Buscar cable…" value={filtroCable} onChange={(e) => setFiltroCable(e.target.value)} />
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
                    <input type="color" value={colorLote} onChange={(e) => setColorLote(e.target.value)} style={{ width: 34, height: 28, padding: 0, border: '1px solid #CFE3DC', borderRadius: 6 }} title="Color para pintar" />
                    <button type="button" className="btn-secondary" style={{ padding: '2px 8px' }} onClick={() => pintarLista(colorLote)}>
                      🎨 Pintar los {cablesVisibles.length}
                    </button>
                    <button type="button" className="underline text-brand-500" onClick={() => pintarLista(null)}>
                      automático
                    </button>
                  </div>
                )}
                <div className="space-y-1" style={{ maxHeight: 260, overflowY: 'auto' }}>
                  {cablesVisibles.slice(0, 100).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <button type="button" className="text-left flex-1" style={{ minWidth: 0 }} onClick={() => setEnfocar({ tipo: 'cable', id: c.id })} title="Ver en el mapa">
                        <span style={{ display: 'inline-block', width: 14, height: 4, borderRadius: 2, background: c.color || COLOR_CABLE[c.tipo], marginRight: 6, verticalAlign: 'middle' }} />
                        {c.nombre} <span className="text-brand-400">· {formatearLargo(c.longitud_m)}</span>
                      </button>
                      {isAdmin && (
                        <span className="flex gap-1">
                          <button type="button" className="btn-secondary" style={{ padding: '0 8px' }} onClick={() => continuarCable(c, false)} title="Continuar este cable desde su final">➕</button>
                          <button type="button" className="btn-secondary" style={{ padding: '0 8px' }} onClick={() => setModalCable({ cable: c })} title="Editar">✏️</button>
                        </span>
                      )}
                    </div>
                  ))}
                  {cablesVisibles.length > 100 && <p className="text-xs text-brand-400">…y {cablesVisibles.length - 100} más. Usa el buscador.</p>}
                  {cablesVisibles.length === 0 && <p className="text-xs text-brand-400">Ningún cable coincide.</p>}
                </div>
              </>
            )}
          </div>

          {isAdmin && (
            <p className="text-xs text-brand-400">
              Las NAP y los nodos están fijos para que no se muevan por error. Para corregir una posición, pulsa 🔒 Posiciones fijas y arrastra su punto.
            </p>
          )}
        </div>
      </div>

      {modalCable && (
        <ModalCable
          key={modalCable.cable?.id || 'nuevo'}
          cable={modalCable.cable || null}
          nuevo={modalCable.nuevo || null}
          trazado={modalCable.trazado || null}
          ciudadInicial={ciudad !== 'todas' ? ciudad : SUCURSALES[0]}
          etiquetas={etiquetas}
          onCerrar={() => setModalCable(null)}
          onGuardado={cableGuardado}
          onContinuar={continuarCable}
        />
      )}

      {modalCliente && (
        <BuscarCliente
          ciudad={ciudad}
          titulo={modalCliente.modo === 'ubicar' ? '🏠 Ubicar el domicilio de un cliente' : '🏠 Guardar este punto como domicilio'}
          ayuda={modalCliente.modo === 'ubicar' ? 'Elige el cliente y luego toca el mapa donde vive.' : 'Elige el cliente al que pertenece el punto evaluado.'}
          onCerrar={() => setModalCliente(null)}
          onElegir={(c) => {
            if (modalCliente.modo === 'guardarPunto') return guardarPuntoComoDomicilio(c);
            setModalCliente(null);
            setVerFact(false);
            setMarcandoFact(false);
            setDibujo(null);
            setColocando({ tipo: 'cliente', id: c.id, nombre: c.nombre });
            setMsg(`Toca el mapa donde vive ${c.nombre}.`);
          }}
        />
      )}

      {exportando && (
        <ExportarRed
          ciudad={ciudad}
          datos={{ naps, usados, nodos, cables, clientes: clientesMapa, etiquetas }}
          onCerrar={() => setExportando(false)}
        />
      )}

      {importando && (
        <ImportarCables
          ciudadInicial={ciudad !== 'todas' ? ciudad : SUCURSALES[0]}
          onCerrar={() => setImportando(false)}
          onImportado={async (mensaje, ciudadImportada) => {
            setImportando(false);
            setMsg(mensaje);
            if (ciudad !== 'todas' && ciudad !== ciudadImportada) setCiudad(ciudadImportada);
            else await cargar();
          }}
        />
      )}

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
