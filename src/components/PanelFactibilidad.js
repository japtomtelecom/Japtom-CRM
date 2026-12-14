'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { evaluarFactibilidad } from '@/lib/factibilidad';
import { buscarLugares, interpretarBusqueda } from '@/lib/geocodificar';
import { enlaceMapa, formatearCoordenadas } from '@/lib/ubicacion';

const ESTILO_VEREDICTO = {
  factible: { fondo: '#E3F5EA', borde: '#2E9E5B', texto: '#0F5132', titulo: '✅ FACTIBLE' },
  llena: { fondo: '#FFF4D6', borde: '#E0A800', texto: '#7A4F01', titulo: '⚠️ NAP CERCANA SIN PUERTOS LIBRES' },
  extension: { fondo: '#FFF4D6', borde: '#E0A800', texto: '#7A4F01', titulo: '🟡 REQUIERE EXTENSIÓN DE RED' },
  no: { fondo: '#FCEBEB', borde: '#D64545', texto: '#791F1F', titulo: '❌ FUERA DE COBERTURA' },
  'sin-datos': { fondo: '#F5F7F6', borde: '#9AA5A0', texto: '#333', titulo: 'SIN NAP UBICADAS' },
};

const metros = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`);

// Evaluación de un resultado frente a las NAP y cables cargados en el mapa.
export function calcularResultado(fact, datos) {
  return evaluarFactibilidad({ lat: fact.lat, lng: fact.lng, naps: datos.naps, ocupados: datos.ocupados, cables: datos.cables, alcance: datos.alcance });
}

// Líneas que se dibujan en el mapa desde el lugar hacia las NAP más cercanas.
export function lineasDeResultado(res) {
  return res.candidatas.slice(0, 3).map((c) => ({
    lat: c.nap.lat,
    lng: c.nap.lng,
    color: c.libres > 0 && c.distancia <= res.alcance ? '#2E9E5B' : c.libres > 0 ? '#E0A800' : '#9AA5A0',
    etiqueta: `${c.nap.nombre} · ${metros(c.distancia)}`,
  }));
}

export function textoResumen(fact, res) {
  const est = ESTILO_VEREDICTO[res.veredicto];
  const l = [`Factibilidad de servicio`, `📍 ${formatearCoordenadas(fact.lat, fact.lng)} ${enlaceMapa(fact.lat, fact.lng)}`];
  if (fact.nombre) l.splice(1, 0, fact.nombre);
  l.push(`Resultado: ${est.titulo.replace(/^[^A-ZÁÉÍÓÚ]+/, '')}`);
  const c = res.conEspacio;
  if (c) l.push(`NAP con puerto libre más cercana: ${c.nap.nombre} a ${metros(c.distancia)} en línea recta (puerto ${c.libre.puerto}, hilo ${c.libre.hilo.nombre})`);
  else if (res.masCercana) l.push(`NAP más cercana: ${res.masCercana.nap.nombre} a ${metros(res.masCercana.distancia)} (sin puertos libres)`);
  if (res.cable) l.push(`Cable más cercano: ${res.cable.cable.nombre} a ${metros(res.cable.distancia)}`);
  l.push(`Alcance de acometida considerado: ${res.alcance} m. Distancias en línea recta.`);
  return l.join('\n');
}

// Panel "Factibilidad": se busca la dirección o se marca el lugar del posible cliente y se ve
// qué NAP lo puede atender, a cuántos metros y con qué hilo.
export default function PanelFactibilidad({ ciudad, fact, setFact, resultado, marcando, setMarcando, alcance, setAlcance, onVerNap, onGuardarDomicilio, onCerrar }) {
  const [texto, setTexto] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [opciones, setOpciones] = useState([]);
  const [aviso, setAviso] = useState('');
  const [copiado, setCopiado] = useState(false);

  const elegir = (lat, lng, nombre) => {
    setOpciones([]);
    setAviso('');
    setMarcando(false);
    setFact({ lat, lng, nombre: nombre || '', clave: Date.now() });
  };

  async function buscar() {
    setAviso('');
    setOpciones([]);
    const q = interpretarBusqueda(texto);
    if (q.tipo === 'vacio') return setAviso('Escribe una dirección, unas coordenadas o pega un enlace de Google Maps.');
    if (q.tipo === 'coordenadas') return elegir(q.lat, q.lng, '');
    if (q.tipo === 'enlace-corto') {
      return setAviso('Los enlaces cortos de Google Maps (maps.app.goo.gl) no traen las coordenadas. Ábrelo y copia el enlace largo de la barra de direcciones, o las coordenadas, o marca el lugar en el mapa.');
    }
    setBuscando(true);
    try {
      const encontrados = [];
      // 1) clientes que ya tienen su domicilio ubicado
      const t = q.texto.replace(/[%,()]/g, ' ');
      let qc = supabase
        .from('clientes')
        .select('id, codigo, nombre, direccion, ciudad, lat, lng')
        .not('lat', 'is', null)
        .or(`nombre.ilike.%${t}%,codigo.ilike.%${t}%,direccion.ilike.%${t}%`)
        .limit(4);
      if (ciudad !== 'todas') qc = qc.eq('ciudad', ciudad);
      const { data: cl } = await qc;
      for (const c of cl || []) encontrados.push({ tipo: 'cliente', nombre: `${c.nombre} (${c.codigo})${c.direccion ? ' — ' + c.direccion : ''}`, lat: c.lat, lng: c.lng });
      // 2) lugares y direcciones de OpenStreetMap
      try {
        for (const l of await buscarLugares(q.texto, ciudad)) encontrados.push({ tipo: 'lugar', ...l });
      } catch (e) {
        if (!encontrados.length) throw e;
      }
      if (!encontrados.length) setAviso('No encontré ese lugar. Prueba con otra escritura, con coordenadas, o toca “Marcar en el mapa”.');
      setOpciones(encontrados);
    } catch (e) {
      setAviso(e.message || 'No se pudo buscar.');
    } finally {
      setBuscando(false);
    }
  }

  function miUbicacion() {
    if (!navigator.geolocation) return setAviso('Este dispositivo no permite obtener la ubicación.');
    navigator.geolocation.getCurrentPosition(
      (pos) => elegir(pos.coords.latitude, pos.coords.longitude, 'Mi ubicación actual'),
      () => setAviso('No se pudo obtener la ubicación. Revisa el permiso del navegador.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoResumen(fact, resultado));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setAviso('No se pudo copiar. Selecciona el texto a mano.');
    }
  }

  const est = resultado ? ESTILO_VEREDICTO[resultado.veredicto] : null;

  return (
    <div className="card p-4 mb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="font-display font-bold text-brand-800">🎯 Factibilidad</h2>
        <button type="button" className="text-sm underline text-brand-500" onClick={onCerrar}>Cerrar</button>
      </div>
      <p className="text-xs text-brand-500 mb-3">
        Busca la dirección del posible cliente, pega unas coordenadas o un enlace de Google Maps, o márcalo en el mapa.
      </p>

      <div className="flex flex-wrap gap-2 items-center mb-2">
        <input
          className="input flex-1"
          style={{ minWidth: 220 }}
          placeholder="Dirección, coordenadas o enlace de Google Maps…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && buscar()}
        />
        <button type="button" className="btn-primary" disabled={buscando} onClick={buscar}>
          {buscando ? 'Buscando…' : '🔎 Buscar'}
        </button>
        <button type="button" className={marcando ? 'btn-primary' : 'btn-secondary'} onClick={() => setMarcando(!marcando)} title="Toca el mapa en el lugar a evaluar">
          {marcando ? '👆 Toca el mapa…' : '📌 Marcar en el mapa'}
        </button>
        <button type="button" className="btn-secondary" onClick={miUbicacion}>📍 Mi ubicación</button>
        <label className="text-xs text-brand-500 flex items-center gap-1" title="Hasta qué distancia llega una acometida desde la NAP">
          Alcance
          <input
            type="number"
            min="30"
            max="2000"
            step="10"
            className="input"
            style={{ width: 80, padding: '4px 8px' }}
            value={alcance}
            onChange={(e) => setAlcance(Math.max(30, Math.min(2000, Number(e.target.value) || 0)))}
          />
          m
        </label>
      </div>

      {aviso && <p className="text-sm mb-2" style={{ color: '#7A4F01' }}>⚠️ {aviso}</p>}

      {opciones.length > 0 && (
        <div className="border border-brand-100 rounded-lg mb-3" style={{ maxHeight: 200, overflowY: 'auto' }}>
          {opciones.map((o, i) => (
            <button key={i} type="button" className="block w-full text-left px-3 py-2 text-sm hover:bg-brand-50" onClick={() => elegir(o.lat, o.lng, o.nombre)}>
              {o.tipo === 'cliente' ? '🏠 ' : '📍 '}
              {o.nombre}
            </button>
          ))}
        </div>
      )}

      {fact && resultado && (
        <div>
          <div style={{ padding: '12px 10px', borderRadius: 10, background: est.fondo, border: `2px solid ${est.borde}`, color: est.texto }} className="mb-3">
            <p style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{est.titulo}</p>
            <p style={{ margin: '4px 0 0', fontSize: 13 }}>
              {resultado.veredicto === 'factible' &&
                `${resultado.conEspacio.nap.nombre} está a ${metros(resultado.conEspacio.distancia)} y tiene ${resultado.conEspacio.libres} puerto${resultado.conEspacio.libres === 1 ? '' : 's'} libre${resultado.conEspacio.libres === 1 ? '' : 's'}. Próximo libre: puerto ${resultado.conEspacio.libre.puerto} (hilo ${resultado.conEspacio.libre.hilo.nombre}).`}
              {resultado.veredicto === 'llena' &&
                `${resultado.masCercana.nap.nombre} está a ${metros(resultado.masCercana.distancia)} pero no tiene puertos libres.${resultado.conEspacio ? ` La más cercana con espacio es ${resultado.conEspacio.nap.nombre}, a ${metros(resultado.conEspacio.distancia)}.` : ' No hay otra NAP con espacio.'}`}
              {resultado.veredicto === 'extension' &&
                `No hay NAP dentro de ${resultado.alcance} m. La más cercana con espacio es ${resultado.conEspacio.nap.nombre}, a ${metros(resultado.conEspacio.distancia)}.`}
              {resultado.veredicto === 'no' && `La NAP más cercana está a ${metros(resultado.masCercana.distancia)}, muy lejos del alcance de ${resultado.alcance} m.`}
              {resultado.veredicto === 'sin-datos' && 'Todavía no hay NAP con ubicación en el mapa para comparar.'}
            </p>
          </div>

          {resultado.candidatas.length > 0 && (
            <div className="space-y-1 mb-3 text-sm">
              <p className="text-xs text-brand-500">NAP más cercanas (en línea recta):</p>
              {resultado.candidatas.slice(0, 4).map((c) => (
                <div key={c.nap.id} className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => onVerNap(c.nap)}>
                    🔌 <strong>{c.nap.nombre}</strong> <span className="text-brand-400">· {c.nap.ciudad}</span>
                  </button>
                  <span className="text-brand-600">
                    {metros(c.distancia)} ·{' '}
                    {c.libre ? (
                      <>
                        {c.libres}/{c.total} libres ·{' '}
                        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 999, background: c.libre.hilo.hex, border: '1px solid #9AA5A0', verticalAlign: 'middle' }} /> p{c.libre.puerto} {c.libre.hilo.nombre}
                      </>
                    ) : (
                      <span style={{ color: '#791F1F' }}>llena</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}

          {resultado.cable && (
            <p className="text-sm text-brand-600 mb-2">
              〰️ Cable más cercano: <strong>{resultado.cable.cable.nombre}</strong> a {metros(resultado.cable.distancia)}.
            </p>
          )}
          <p className="text-xs text-brand-400 mb-3">
            📍 {formatearCoordenadas(fact.lat, fact.lng)} ·{' '}
            <a href={enlaceMapa(fact.lat, fact.lng)} target="_blank" rel="noreferrer" className="underline">
              Abrir en Google Maps
            </a>{' '}
            · Las distancias son en línea recta: el recorrido real del cable será algo mayor.
          </p>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={copiar}>{copiado ? '✅ Copiado' : '📋 Copiar resumen'}</button>
            {onGuardarDomicilio && (
              <button type="button" className="btn-secondary" onClick={onGuardarDomicilio}>🏠 Guardar como domicilio de un cliente</button>
            )}
            <button type="button" className="btn-secondary" onClick={() => { setFact(null); setOpciones([]); setTexto(''); }}>Quitar</button>
          </div>
        </div>
      )}
    </div>
  );
}
