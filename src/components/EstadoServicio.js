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

  if (!id) return null;

  const clave = calcularEstadoServicio({ activo, retirado, bloqueado });
  const e = ESTILOS_SERVICIO[clave];

  async function ejecutar(activar) {
    setProcesando(true);
    setResultado(null);
    try {
      const json = await llamarApiAdmin('/api/mikrotik/toggle', { clienteId: id, activar });
      onCambio?.(id, !activar);
      setResultado({ ok: true, mensaje: json.mensaje });
    } catch (err) {
      setResultado({ ok: false, mensaje: err.message });
    } finally {
      setProcesando(false);
    }
  }

  function cerrar() {
    if (procesando) return;
    setAbierto(false);
    setResultado(null);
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
          <div className="card p-5 w-full max-w-sm" onClick={(ev) => ev.stopPropagation()}>
            <h2 className="font-display text-lg font-bold text-brand-800">{nombre}</h2>
            {codigo && <p className="font-mono text-xs text-brand-400 mb-3">{codigo}</p>}

            <p className="text-sm text-brand-600 mb-3">
              Servicio: <span style={estiloPastilla(e)}>{e.icono} {e.etiqueta}</span>
            </p>

            {resultado && (
              <p
                className="text-sm mb-3"
                style={{ color: resultado.ok ? '#0F5132' : '#791F1F' }}
              >
                {resultado.ok ? '✅ ' : '⚠️ '}
                {resultado.mensaje}
              </p>
            )}

            {!resultado?.ok && (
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
                      onClick={() => ejecutar(false)}
                    >
                      {procesando ? 'Bloqueando… (puede tardar unos segundos)' : '🔒 Bloquear servicio'}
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
                      onClick={() => ejecutar(true)}
                    >
                      {procesando ? 'Reactivando… (puede tardar unos segundos)' : '🔓 Reactivar servicio'}
                    </button>
                  </>
                )}
              </div>
            )}

            <button type="button" className="btn-secondary w-full mt-3" onClick={cerrar} disabled={procesando}>
              {resultado?.ok ? 'Aceptar' : 'Cerrar'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
