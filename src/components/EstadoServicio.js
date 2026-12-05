'use client';

import { useState } from 'react';
import Link from 'next/link';
import { llamarApiAdmin } from '@/lib/llamarApiAdmin';

// Estado del SERVICIO de un cliente (distinto del estado de PAGO: al día /
// por vencer / vencido):
//   🟢 Activo     — el servicio está habilitado
//   🔒 Bloqueado  — su usuario PPPoE está deshabilitado en el MikroTik
//   ⏸ Inactivo    — cliente dado de baja o retirado
export const ESTILOS_SERVICIO = {
  activo: { icono: '🟢', etiqueta: 'Activo', fondo: '#E3F5EA', borde: '#2E9E5B', texto: '#0F5132' },
  bloqueado: { icono: '🔒', etiqueta: 'Bloqueado', fondo: '#FFF4D6', borde: '#E0A800', texto: '#7A4F01' },
  inactivo: { icono: '⏸', etiqueta: 'Inactivo', fondo: '#EEE8F9', borde: '#8B5CF6', texto: '#4C2A85' },
};

export function calcularEstadoServicio({ activo, retirado, bloqueado }) {
  if (activo === false || retirado) return 'inactivo';
  return bloqueado ? 'bloqueado' : 'activo';
}

// "hace 3h 12min" / "2d 4h" a partir de una fecha ISO.
function formatearDuracion(desdeIso) {
  if (!desdeIso) return null;
  const ms = Date.now() - new Date(desdeIso).getTime();
  if (ms < 60000) return 'menos de 1 min';
  const minutos = Math.floor(ms / 60000);
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas}h ${minutos % 60}min`;
  return `${Math.floor(horas / 24)}d ${horas % 24}h`;
}

const COLOR_NIVEL = { bueno: '#085041', marginal: '#8a6d00', critico: '#791F1F', alto: '#8a6d00', desconocido: '#666' };

// Mismo aviso grande que el botón "Ver estado de conexión" de la ficha.
function calcularAviso(estado) {
  const p = estado?.pppoe;
  if (!p || p.error) return null;
  if (p.usuarioExiste === false) {
    return { fondo: '#FFF4D6', borde: '#E0A800', texto: '#7A4F01', titulo: '🟡 USUARIO PPPoE NO ENCONTRADO', detalle: 'No existe en el MikroTik. Revisa que esté bien escrito o crea el usuario.' };
  }
  if (p.bloqueado) {
    return { fondo: '#FCEBEB', borde: '#D64545', texto: '#791F1F', titulo: '🔴 SERVICIO BLOQUEADO', detalle: 'Se cortó el acceso a Internet de este cliente.' };
  }
  if (p.online) {
    return { fondo: '#E3F5EA', borde: '#2E9E5B', texto: '#0F5132', titulo: '🟢 SERVICIO ACTIVO', detalle: 'Conectado y navegando con normalidad.' };
  }
  let pista = 'El servicio está habilitado pero el cliente no tiene conexión ahora.';
  if (estado.olt && !estado.olt.error && estado.olt.encontrado !== false) {
    pista = estado.olt.online
      ? 'La ONU está en línea pero el PPPoE no se conecta: revisa el router o el usuario y contraseña del cliente.'
      : 'La ONU está desconectada: probablemente sin luz o con la fibra cortada.';
  }
  return { fondo: '#FFF4D6', borde: '#E0A800', texto: '#7A4F01', titulo: '🟡 ACTIVO · SIN CONEXIÓN', detalle: pista };
}

function ResumenConexion({ estado }) {
  const aviso = calcularAviso(estado);
  const p = estado.pppoe;
  const o = estado.olt;
  return (
    <div className="space-y-2 mb-3 text-sm">
      {aviso && (
        <div style={{ padding: '12px 10px', borderRadius: 10, textAlign: 'center', background: aviso.fondo, border: `2px solid ${aviso.borde}`, color: aviso.texto }}>
          <p style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{aviso.titulo}</p>
          <p style={{ margin: '4px 0 0', fontSize: 13 }}>{aviso.detalle}</p>
        </div>
      )}

      <div className="rounded-lg p-3" style={{ background: '#F5F7F6' }}>
        <p className="text-xs text-brand-400 mb-1">PPPoE (MikroTik)</p>
        {p?.error ? (
          <p style={{ color: '#791F1F' }}>⚠️ {p.error}</p>
        ) : (
          <>
            <p className="font-bold">
              {p.online ? '🟢 Conectado' : '🔴 Desconectado'}
              {!p.online && p.desde && <span className="font-normal text-brand-400"> · desde hace {formatearDuracion(p.desde)}</span>}
            </p>
            {p.online && p.conectadoDesde && (
              <p className="text-xs text-brand-400 mt-1">
                Desde {new Date(p.conectadoDesde).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })} (hace {formatearDuracion(p.conectadoDesde)})
              </p>
            )}
            {p.online && p.ip && <p className="text-xs text-brand-400 mt-1">IP asignada: <span className="font-mono">{p.ip}</span></p>}
          </>
        )}
      </div>

      {o && (
        <div className="rounded-lg p-3" style={{ background: '#F5F7F6' }}>
          <p className="text-xs text-brand-400 mb-1">OLT</p>
          {o.error ? (
            <p style={{ color: '#791F1F' }}>⚠️ {o.error}</p>
          ) : o.encontrado === false ? (
            <p className="text-brand-400">No se encontró la ONU de este cliente en la OLT.</p>
          ) : (
            <>
              <p className="font-bold">{o.online ? '🟢 ONU en línea' : '🔴 ONU desconectada'}</p>
              {o.rxDbm !== null && o.rxDbm !== undefined && (
                <p className="text-xs text-brand-500 mt-1">
                  Rx <strong style={{ color: COLOR_NIVEL[o.nivelRx] || '#666' }}>{o.rxDbm} dBm</strong>
                  {' · '}Tx <strong>{o.txDbm ?? '—'} dBm</strong>
                  {' · '}<strong>{o.temperaturaC ?? '—'} °C</strong>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

const estiloPastilla = (e) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 9px',
  borderRadius: 999,
  border: `1px solid ${e.borde}`,
  background: e.fondo,
  color: e.texto,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: 'nowrap',
});

// Solo un puntito de color, para las listas de búsqueda donde no cabe un botón.
export function PuntoServicio({ activo, retirado, bloqueado }) {
  const clave = calcularEstadoServicio({ activo, retirado, bloqueado });
  const e = ESTILOS_SERVICIO[clave];
  return (
    <span
      title={`Servicio: ${e.etiqueta}`}
      style={{
        display: 'inline-block',
        width: 10,
        height: 10,
        borderRadius: 999,
        background: e.borde,
        marginRight: 6,
        verticalAlign: 'middle',
      }}
    />
  );
}

// Pastilla de estado. Al pulsarla abre un cuadro con las acciones posibles
// (solo para administradores): bloquear / reactivar el servicio. Esas
// acciones usan el mismo endpoint que los botones de la ficha del cliente.
export default function EstadoServicio({ id, nombre, codigo, activo, retirado, bloqueado, esAdmin, onCambio }) {
  const [abierto, setAbierto] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [consultando, setConsultando] = useState(false);
  const [conexion, setConexion] = useState(null);
  const [errorConexion, setErrorConexion] = useState(null);
  const [confirmar, setConfirmar] = useState(null); // null | 'bloquear' | 'reactivar'

  if (!id) return null;

  const clave = calcularEstadoServicio({ activo, retirado, bloqueado });
  const e = ESTILOS_SERVICIO[clave];

  async function ejecutar(activar) {
    setProcesando(true);
    setResultado(null);
    try {
      const json = await llamarApiAdmin('/api/mikrotik/toggle', { clienteId: id, activar });
      onCambio?.(id, !activar);
      setConexion(null);
      setConfirmar(null);
      setResultado({ ok: true, accion: activar ? 'reactivar' : 'bloquear', mensaje: json.mensaje });
    } catch (err) {
      setConfirmar(null);
      setResultado({ ok: false, mensaje: err.message });
    } finally {
      setProcesando(false);
    }
  }

  // Consulta en vivo el PPPoE (MikroTik) y la ONU (OLT) de este cliente: es
  // lo mismo que "Ver estado de conexión" de la ficha, sin salir de la lista.
  async function consultarConexion() {
    setConsultando(true);
    setErrorConexion(null);
    setConexion(null);
    try {
      const json = await llamarApiAdmin('/api/estado-conexion', { clienteId: id });
      setConexion(json);
      // La consulta ya sabe si el usuario está bloqueado: se actualiza la pastilla.
      if (json.pppoe && !json.pppoe.error && json.pppoe.usuarioExiste) onCambio?.(id, !!json.pppoe.bloqueado);
    } catch (err) {
      setErrorConexion(err.message);
    } finally {
      setConsultando(false);
    }
  }

  function cerrar() {
    if (procesando || consultando) return;
    setAbierto(false);
    setResultado(null);
    setConexion(null);
    setErrorConexion(null);
    setConfirmar(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        title={`Servicio ${e.etiqueta.toLowerCase()} — pulsa para ver las acciones`}
        style={{ ...estiloPastilla(e), cursor: 'pointer' }}
      >
        <span>{e.icono}</span>
        {e.etiqueta}
      </button>

      {abierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', textAlign: 'left', whiteSpace: 'normal' }}
          onClick={cerrar}
        >
          <div className="card p-5 w-full max-w-sm" style={{ maxHeight: '92vh', overflowY: 'auto' }} onClick={(ev) => ev.stopPropagation()}>
            <h2 className="font-display text-lg font-bold text-brand-800">{nombre}</h2>
            {codigo && <p className="font-mono text-xs text-brand-400 mb-3">{codigo}</p>}

            <p className="text-sm text-brand-600 mb-3">
              Servicio: <span style={estiloPastilla(e)}>{e.icono} {e.etiqueta}</span>
            </p>

            {resultado?.ok && (
              <div
                className="mb-3"
                style={{ padding: '16px 12px', borderRadius: 10, textAlign: 'center', background: '#E3F5EA', border: '2px solid #2E9E5B', color: '#0F5132' }}
              >
                <div style={{ fontSize: 40, lineHeight: 1 }}>✅</div>
                <p style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800 }}>
                  {resultado.accion === 'bloquear' ? 'Servicio bloqueado' : 'Servicio reactivado'}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 13 }}>
                  {resultado.accion === 'bloquear'
                    ? `${nombre} ya no tiene acceso a Internet.`
                    : `${nombre} ya puede volver a conectarse.`}
                </p>
              </div>
            )}

            {resultado && !resultado.ok && (
              <p className="text-sm mb-3" style={{ color: '#791F1F' }}>
                ⚠️ {resultado.mensaje}
              </p>
            )}

            {esAdmin && clave !== 'inactivo' && !resultado?.ok && !confirmar && (
              <div className="mb-3">
                <button
                  type="button"
                  className="btn-secondary w-full"
                  disabled={consultando || procesando}
                  onClick={consultarConexion}
                >
                  {consultando ? 'Consultando… (puede tardar unos segundos)' : '🔌 Ver estado de conexión'}
                </button>
                {errorConexion && (
                  <p className="text-sm mt-2" style={{ color: '#791F1F' }}>⚠️ {errorConexion}</p>
                )}
              </div>
            )}

            {conexion && !resultado?.ok && !confirmar && <ResumenConexion estado={conexion} />}

            {confirmar && !resultado?.ok && (
              <div
                className="space-y-2"
                style={{ padding: 12, borderRadius: 10, background: confirmar === 'bloquear' ? '#FFF4D6' : '#E3F5EA', border: `2px solid ${confirmar === 'bloquear' ? '#E0A800' : '#2E9E5B'}` }}
              >
                <p style={{ margin: 0, fontWeight: 800, fontSize: 15 }}>
                  {confirmar === 'bloquear' ? '¿Bloquear el servicio?' : '¿Reactivar el servicio?'}
                </p>
                <p className="text-sm" style={{ margin: 0 }}>
                  {confirmar === 'bloquear'
                    ? `Se cortará el acceso a Internet de ${nombre} y se cerrará su sesión PPPoE.`
                    : `${nombre} podrá volver a conectarse a Internet.`}
                </p>
                <button
                  type="button"
                  className="btn-primary w-full"
                  style={confirmar === 'bloquear' ? { background: '#B7791F' } : undefined}
                  disabled={procesando}
                  onClick={() => ejecutar(confirmar === 'reactivar')}
                >
                  {procesando
                    ? confirmar === 'bloquear' ? 'Bloqueando… (puede tardar unos segundos)' : 'Reactivando… (puede tardar unos segundos)'
                    : confirmar === 'bloquear' ? 'Sí, bloquear ahora' : 'Sí, reactivar ahora'}
                </button>
                <button type="button" className="btn-secondary w-full" disabled={procesando} onClick={() => setConfirmar(null)}>
                  No, volver
                </button>
              </div>
            )}

            {!resultado?.ok && !confirmar && (
              <div className="space-y-2">
                {clave === 'inactivo' && (
                  <>
                    <p className="text-sm text-brand-500">
                      Este cliente está {retirado ? 'retirado' : 'dado de baja'}. Se reactiva desde su ficha.
                    </p>
                    {codigo && (
                      <Link href={`/clientes/${codigo}`} className="btn-primary w-full text-center block">
                        Abrir ficha
                      </Link>
                    )}
                  </>
                )}

                {clave !== 'inactivo' && !esAdmin && (
                  <p className="text-sm text-brand-500">Solo un administrador puede bloquear o reactivar el servicio.</p>
                )}

                {clave === 'activo' && esAdmin && (
                  <>
                    <p className="text-sm text-brand-500">
                      Se cortará su acceso a Internet y se cerrará su sesión PPPoE en el MikroTik.
                    </p>
                    <button
                      type="button"
                      className="btn-primary w-full"
                      style={{ background: '#B7791F' }}
                      disabled={procesando}
                      onClick={() => setConfirmar('bloquear')}
                    >
                      🔒 Bloquear servicio
                    </button>
                  </>
                )}

                {clave === 'bloqueado' && esAdmin && (
                  <>
                    <p className="text-sm text-brand-500">El cliente no tiene Internet. Al reactivar, podrá volver a conectarse.</p>
                    <button
                      type="button"
                      className="btn-primary w-full"
                      disabled={procesando}
                      onClick={() => setConfirmar('reactivar')}
                    >
                      🔓 Reactivar servicio
                    </button>
                  </>
                )}
              </div>
            )}

            <button type="button" className="btn-secondary w-full mt-3" onClick={cerrar} disabled={procesando || consultando}>
              {resultado?.ok ? 'Aceptar' : 'Cerrar'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
