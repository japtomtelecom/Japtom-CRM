'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { SUCURSALES } from '@/lib/sucursales';
import { CENTROS } from '@/lib/ubicacion';
import { leerArchivoRutas } from '@/lib/kml';
import { centroide, distanciaM, formatearLargo, longitudM, redondear, simplificar } from '@/lib/geometria';

const VistaPreviaRutas = dynamic(() => import('@/components/VistaPreviaRutas'), {
  ssr: false,
  loading: () => <div className="p-6 text-center text-sm text-brand-500">Cargando mapa…</div>,
});

const TIPOS = ['Troncal', 'Distribución', 'Acometida'];
const COLOR_TIPO = { Troncal: '#C62828', 'Distribución': '#1565C0', Acometida: '#7B8794' };
const MAX_FILAS = 200; // filas que se dibujan a la vez en la lista (los filtros y botones actúan sobre todas)
const LEJOS_M = 40000; // un tramo a más de 40 km del centro de la ciudad se considera fuera de lugar

// Adivina el tipo de cable por el nombre de la carpeta o del tramo.
function adivinarTipo(nombre, carpeta) {
  const t = `${carpeta} ${nombre}`.toLowerCase();
  if (/tronc|backbone|feeder|principal|primari/.test(t)) return 'Troncal';
  if (/acomet|drop|domicil|cliente/.test(t)) return 'Acometida';
  return 'Distribución';
}

const distanciaACiudad = (puntos, ciudad) => {
  const c = centroide(puntos);
  const centro = CENTROS[ciudad];
  return c && centro ? distanciaM(c, centro) : 0;
};

function Fondo({ onCerrar, children }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-3" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onCerrar}>
      <div className="card p-5 w-full" style={{ maxWidth: 980, maxHeight: '94vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// Importa las rutas de un KMZ/KML: se revisan en una lista con vista previa,
// se descartan o renombran las que sobran y recién ahí se guardan.
export default function ImportarCables({ ciudadInicial, onCerrar, onImportado }) {
  const [ciudad, setCiudad] = useState(ciudadInicial);
  const [lineas, setLineas] = useState(null); // null = todavía no se eligió archivo
  const [puntosIgnorados, setPuntosIgnorados] = useState(0);
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState('');
  const [filtroCarpeta, setFiltroCarpeta] = useState('todas');
  const [filtroTexto, setFiltroTexto] = useState('');
  const [resaltada, setResaltada] = useState(null);
  const [tipoMasivo, setTipoMasivo] = useState('Distribución');
  const [colorMasivo, setColorMasivo] = useState('#E65100');
  const [simplificarTrazados, setSimplificarTrazados] = useState(true);
  const [borrarAntes, setBorrarAntes] = useState(false);
  const [progreso, setProgreso] = useState(null); // { hecho, total }

  async function elegirArchivo(e) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setError('');
    setLeyendo(true);
    try {
      if (archivo.size > 40 * 1024 * 1024) throw new Error('El archivo pesa más de 40 MB. Divídelo o quítale imágenes y vuelve a intentarlo.');
      const r = await leerArchivoRutas(archivo);
      if (!r.lineas.length) throw new Error('No encontré ninguna línea (recorrido de cable) en ese archivo.');
      setNombreArchivo(archivo.name);
      setPuntosIgnorados(r.puntos.length);
      setLineas(
        r.lineas.map((l, i) => {
          const largo = longitudM(l.puntos);
          return {
            id: i,
            nombre: l.nombre,
            carpeta: l.carpeta,
            puntos: l.puntos,
            largo,
            tipo: adivinarTipo(l.nombre, l.carpeta),
            color: l.color || null, // el color que traía el archivo (null = el del tipo)
            // Los tramos diminutos o lejísimos de la ciudad suelen ser basura: arrancan desmarcados.
            sel: largo >= 5 && distanciaACiudad(l.puntos, ciudad) <= LEJOS_M,
          };
        })
      );
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLeyendo(false);
    }
  }

  const carpetas = useMemo(() => {
    const m = new Map();
    for (const l of lineas || []) m.set(l.carpeta || '(sin carpeta)', (m.get(l.carpeta || '(sin carpeta)') || 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [lineas]);

  const visibles = useMemo(() => {
    const q = filtroTexto.trim().toLowerCase();
    return (lineas || []).filter((l) => {
      if (filtroCarpeta !== 'todas' && (l.carpeta || '(sin carpeta)') !== filtroCarpeta) return false;
      return !q || l.nombre.toLowerCase().includes(q);
    });
  }, [lineas, filtroCarpeta, filtroTexto]);

  const marcadas = (lineas || []).filter((l) => l.sel);
  const largoMarcado = marcadas.reduce((s, l) => s + l.largo, 0);
  const conColor = (lineas || []).filter((l) => l.color).length;
  const lejos = (lineas || []).filter((l) => distanciaACiudad(l.puntos, ciudad) > LEJOS_M).length;

  const cambiar = (id, parche) => setLineas((prev) => prev.map((l) => (l.id === id ? { ...l, ...parche } : l)));
  const cambiarVisibles = (parche) => {
    const ids = new Set(visibles.map((l) => l.id));
    setLineas((prev) => prev.map((l) => (ids.has(l.id) ? { ...l, ...(typeof parche === 'function' ? parche(l) : parche) } : l)));
  };

  async function importar() {
    if (!marcadas.length) return setError('No hay ningún tramo marcado.');
    if (borrarAntes && !window.confirm(`Se borrarán TODOS los cables ya guardados de ${ciudad} antes de importar. ¿Continuar?`)) return;
    setError('');
    setProgreso({ hecho: 0, total: marcadas.length });
    try {
      if (borrarAntes) {
        const { error: e0 } = await supabase.from('cables').delete().eq('ciudad', ciudad);
        if (e0) throw e0;
      }
      const filas = marcadas.map((l) => ({
        nombre: l.nombre.trim() || 'Sin nombre',
        ciudad,
        tipo: l.tipo,
        puntos: redondear(simplificarTrazados ? simplificar(l.puntos, 1) : l.puntos),
        longitud_m: Math.round(l.largo * 10) / 10, // el largo se calcula del trazado original
        color: l.color || null,
      }));
      const lote = 40;
      for (let i = 0; i < filas.length; i += lote) {
        const { error: e1 } = await supabase.from('cables').insert(filas.slice(i, i + lote));
        if (e1) throw e1;
        setProgreso({ hecho: Math.min(i + lote, filas.length), total: filas.length });
      }
      onImportado(`✅ Se importaron ${filas.length} cables a ${ciudad} (${formatearLargo(largoMarcado)} en total).`, ciudad);
    } catch (err) {
      setProgreso(null);
      setError(
        /relation|cables|schema cache|does not exist/i.test(err.message || '')
          ? `${err.message} — ¿Ya ejecutaste supabase/cables_migracion.sql en Supabase?`
          : err.message || String(err)
      );
    }
  }

  // ---------- Paso 1: elegir el archivo ----------
  if (!lineas) {
    return (
      <Fondo onCerrar={onCerrar}>
        <h2 className="font-display text-lg font-bold text-brand-800 mb-1">📥 Importar rutas de cable</h2>
        <p className="text-sm text-brand-500 mb-4">
          Sube un archivo <strong>.kmz</strong> o <strong>.kml</strong> de Google Earth o Google My Maps. Antes de guardar nada vas a poder
          revisar cada tramo, descartar los que sobran y ponerles nombre y tipo.
        </p>
        <div className="mb-3">
          <label className="label">¿A qué ciudad pertenecen estas rutas?</label>
          <select className="input" value={ciudad} onChange={(e) => setCiudad(e.target.value)}>
            {SUCURSALES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <label className="label">Archivo</label>
        <input type="file" accept=".kmz,.kml" className="input" onChange={elegirArchivo} disabled={leyendo} />
        {leyendo && <p className="text-sm text-brand-500 mt-3">Leyendo el archivo…</p>}
        {error && <p className="text-sm mt-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
        <button type="button" className="btn-secondary w-full mt-4" onClick={onCerrar}>Cancelar</button>
      </Fondo>
    );
  }

  // ---------- Paso 2: revisar y elegir ----------
  const filasMostradas = visibles.slice(0, MAX_FILAS);
  return (
    <Fondo onCerrar={progreso ? undefined : onCerrar}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="font-display text-lg font-bold text-brand-800">📥 Revisar rutas de {nombreArchivo}</h2>
          <p className="text-sm text-brand-500">
            {lineas.length} tramos encontrados
            {puntosIgnorados > 0 && ` · ${puntosIgnorados} marcadores (puntos) que por ahora no se importan`}
          </p>
        </div>
        <div>
          <label className="label">Ciudad</label>
          <select className="input" value={ciudad} onChange={(e) => setCiudad(e.target.value)} disabled={!!progreso}>
            {SUCURSALES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {lejos > 0 && (
        <div className="rounded-lg p-3 mb-3 text-sm" style={{ background: '#FFF4D6', border: '1px solid #E0A800' }}>
          ⚠️ {lejos} tramo{lejos === 1 ? '' : 's'} está{lejos === 1 ? '' : 'n'} a más de 40 km del centro de {ciudad}. Si elegiste mal la ciudad, cámbiala arriba.{' '}
          <button
            type="button"
            className="underline"
            onClick={() => setLineas((prev) => prev.map((l) => (distanciaACiudad(l.puntos, ciudad) > LEJOS_M ? { ...l, sel: false } : l)))}
          >
            Desmarcar los que están lejos
          </button>
        </div>
      )}

      <div className="rounded-xl overflow-hidden mb-3" style={{ height: 280, border: '1px solid #CFE3DC' }}>
        <VistaPreviaRutas lineas={visibles.length <= 1500 ? visibles : lineas.filter((l) => l.sel)} resaltada={resaltada} ciudad={ciudad} />
      </div>
      <p className="text-xs text-brand-400 mb-3">
        Azul: se importa · Gris: descartado · Naranja: el tramo que elegiste en la lista (toca su nombre).
        {visibles.length > 1500 && ' Hay muchos tramos: el mapa muestra solo los marcados.'}
      </p>

      <div className="flex flex-wrap gap-2 items-end mb-3">
        <div>
          <label className="label">Carpeta</label>
          <select className="input" value={filtroCarpeta} onChange={(e) => setFiltroCarpeta(e.target.value)}>
            <option value="todas">Todas ({lineas.length})</option>
            {carpetas.map(([c, n]) => (
              <option key={c} value={c}>{c} ({n})</option>
            ))}
          </select>
        </div>
        <div className="flex-1" style={{ minWidth: 160 }}>
          <label className="label">Buscar por nombre</label>
          <input className="input" value={filtroTexto} onChange={(e) => setFiltroTexto(e.target.value)} placeholder="🔎" />
        </div>
        <button type="button" className="btn-secondary" onClick={() => cambiarVisibles({ sel: true })}>Marcar visibles</button>
        <button type="button" className="btn-secondary" onClick={() => cambiarVisibles({ sel: false })}>Desmarcar visibles</button>
        <button type="button" className="btn-secondary" onClick={() => setLineas((prev) => prev.map((l) => (l.largo < 5 ? { ...l, sel: false } : l)))} title="Los tramos de menos de 5 metros casi siempre son restos del dibujo">
          Quitar tramos &lt; 5 m
        </button>
      </div>

      <div className="flex flex-wrap gap-2 items-end mb-3">
        <div>
          <label className="label">Poner este tipo a los visibles marcados</label>
          <select className="input" value={tipoMasivo} onChange={(e) => setTipoMasivo(e.target.value)}>
            {TIPOS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <button type="button" className="btn-secondary" onClick={() => cambiarVisibles((l) => (l.sel ? { tipo: tipoMasivo } : {}))}>
          Aplicar
        </button>
        <div>
          <label className="label">Color para los visibles marcados</label>
          <input type="color" value={colorMasivo} onChange={(e) => setColorMasivo(e.target.value)} style={{ width: 56, height: 38, padding: 2, border: '1px solid #CFE3DC', borderRadius: 8 }} />
        </div>
        <button type="button" className="btn-secondary" onClick={() => cambiarVisibles((l) => (l.sel ? { color: colorMasivo } : {}))}>
          🎨 Pintar
        </button>
        <button type="button" className="btn-secondary" onClick={() => setLineas((prev) => prev.map((l) => ({ ...l, color: null })))} title="Cada cable usará el color de su tipo">
          Colores automáticos
        </button>
      </div>
      {conColor > 0 && (
        <p className="text-xs text-brand-500 mb-3">
          🎨 El archivo trae colores en {conColor} tramo{conColor === 1 ? '' : 's'} y se van a conservar. Puedes cambiarlos abajo, o usar “Colores automáticos”.
        </p>
      )}

      <div className="border border-brand-100 rounded-lg mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-brand-500 text-xs" style={{ position: 'sticky', top: 0, background: '#F5F7F6' }}>
              <th className="p-2" />
              <th className="p-2">Nombre</th>
              <th className="p-2">Carpeta</th>
              <th className="p-2">Tipo</th>
              <th className="p-2">Color</th>
              <th className="p-2 text-right">Largo</th>
            </tr>
          </thead>
          <tbody>
            {filasMostradas.map((l) => (
              <tr key={l.id} style={{ background: l.id === resaltada ? '#FFF1DD' : undefined, opacity: l.sel ? 1 : 0.55 }}>
                <td className="p-2">
                  <input type="checkbox" checked={l.sel} onChange={(e) => cambiar(l.id, { sel: e.target.checked })} />
                </td>
                <td className="p-2">
                  <input
                    className="input"
                    style={{ padding: '2px 6px', minWidth: 150 }}
                    value={l.nombre}
                    onChange={(e) => cambiar(l.id, { nombre: e.target.value })}
                    onFocus={() => setResaltada(l.id)}
                  />
                </td>
                <td className="p-2 text-xs text-brand-500">{l.carpeta || '—'}</td>
                <td className="p-2">
                  <select
                    className="input"
                    style={{ padding: '2px 6px', borderLeft: `5px solid ${COLOR_TIPO[l.tipo]}` }}
                    value={l.tipo}
                    onChange={(e) => cambiar(l.id, { tipo: e.target.value })}
                  >
                    {TIPOS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </td>
                <td className="p-2 whitespace-nowrap">
                  <input
                    type="color"
                    value={l.color || COLOR_TIPO[l.tipo]}
                    onChange={(e) => cambiar(l.id, { color: e.target.value })}
                    style={{ width: 36, height: 28, padding: 0, border: '1px solid #CFE3DC', borderRadius: 6 }}
                    title={l.color ? 'Color propio' : 'Color automático del tipo'}
                  />
                  {l.color && (
                    <button type="button" className="text-xs underline text-brand-500 ml-1" onClick={() => cambiar(l.id, { color: null })} title="Volver al color del tipo">
                      auto
                    </button>
                  )}
                </td>
                <td className="p-2 text-right whitespace-nowrap">{formatearLargo(l.largo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibles.length > MAX_FILAS && (
          <p className="p-2 text-xs text-brand-500">Mostrando {MAX_FILAS} de {visibles.length}. Usa la carpeta o la búsqueda para ver el resto.</p>
        )}
        {visibles.length === 0 && <p className="p-3 text-sm text-brand-500">Ningún tramo coincide con el filtro.</p>}
      </div>

      <div className="space-y-2 mb-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={simplificarTrazados} onChange={(e) => setSimplificarTrazados(e.target.checked)} />
          Simplificar los trazados (quita puntos que casi no cambian la forma; recomendado)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={borrarAntes} onChange={(e) => setBorrarAntes(e.target.checked)} />
          Borrar antes los cables ya guardados de {ciudad} (para volver a importar sin repetir)
        </label>
      </div>

      {error && <p className="text-sm mb-3" style={{ color: '#791F1F' }}>⚠️ {error}</p>}
      {progreso && (
        <p className="text-sm mb-3 text-brand-700">Importando… {progreso.hecho} de {progreso.total}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={!!progreso || marcadas.length === 0} onClick={importar}>
          Importar {marcadas.length} tramo{marcadas.length === 1 ? '' : 's'} ({formatearLargo(largoMarcado)})
        </button>
        <button type="button" className="btn-secondary" disabled={!!progreso} onClick={() => setLineas(null)}>
          Elegir otro archivo
        </button>
        <button type="button" className="btn-secondary" disabled={!!progreso} onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </Fondo>
  );
}
