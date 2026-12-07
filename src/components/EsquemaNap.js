'use client';

import { PuntoServicio } from '@/components/EstadoServicio';
import { HILOS, hiloDe, puertosDe } from '@/lib/fibras';

const ALTO_FILA = 46;
const SEPARACION = 6;
const ANCHO_ESQUEMA = 124;

const ESTADOS = {
  ocupado: { fondo: '#FFFFFF', borde: '#CFE3DC', etiqueta: null },
  reservado: { fondo: '#FFF4D6', borde: '#E0A800', etiqueta: '🟡 Reservado' },
  danado: { fondo: '#FCEBEB', borde: '#D64545', etiqueta: '⚠️ Dañado' },
};

// Esquema de una NAP: el hilo de entrada llega al splitter y se abre en sus
// salidas, cada una con el color de hilo que le corresponde. Cada salida es un
// botón donde se ve (o se asigna) el nombre del cliente.
export default function EsquemaNap({ nap, puertos, bloqueados, resaltados, onPuerto }) {
  const n = puertosDe(nap.tipo);
  const alto = n * ALTO_FILA + (n - 1) * SEPARACION;
  const centro = alto / 2;
  const yFila = (i) => i * (ALTO_FILA + SEPARACION) + ALTO_FILA / 2;
  const hiloEntrada = nap.hilo_entrada ? hiloDe(nap.hilo_entrada) : null;
  const porPuerto = new Map((puertos || []).map((p) => [p.puerto, p]));

  return (
    <div style={{ display: 'flex', alignItems: 'stretch' }}>
      <svg
        width={ANCHO_ESQUEMA}
        height={alto}
        viewBox={`0 0 ${ANCHO_ESQUEMA} ${alto}`}
        style={{ flexShrink: 0 }}
        aria-label={`Esquema de la ${nap.nombre}`}
      >
        {/* hilo de entrada */}
        <line x1="0" y1={centro} x2="38" y2={centro} stroke="#9AA5A0" strokeWidth="6" strokeLinecap="round" />
        <line
          x1="0"
          y1={centro}
          x2="38"
          y2={centro}
          stroke={hiloEntrada ? hiloEntrada.hex : '#CBD5D1'}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* splitter */}
        <rect x="38" y={centro - 20} width="44" height="40" rx="8" fill="#E8F1EE" stroke="#0F6E56" strokeWidth="2" />
        <text x="60" y={centro + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill="#0F6E56">
          {nap.tipo}
        </text>
        {/* salidas: un hilo por puerto, con su color */}
        {Array.from({ length: n }, (_, i) => {
          const hilo = HILOS[i];
          const y = yFila(i);
          const d = `M82 ${centro} C ${82 + 22} ${centro}, ${ANCHO_ESQUEMA - 22} ${y}, ${ANCHO_ESQUEMA} ${y}`;
          return (
            <g key={i}>
              <path d={d} fill="none" stroke="#9AA5A0" strokeWidth="5.5" strokeLinecap="round" />
              <path d={d} fill="none" stroke={hilo.hex} strokeWidth="3.2" strokeLinecap="round" />
            </g>
          );
        })}
      </svg>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: SEPARACION }}>
        {Array.from({ length: n }, (_, i) => {
          const numero = i + 1;
          const hilo = HILOS[i];
          const fila = porPuerto.get(numero);
          const cliente = fila?.clientes;
          const libre = !fila;
          const est = ESTADOS[fila?.estado] || ESTADOS.ocupado;
          const nombre = cliente?.nombre || fila?.etiqueta;
          const resaltado = resaltados?.has(numero);

          return (
            <button
              key={numero}
              type="button"
              onClick={() => onPuerto?.(numero)}
              title={`Puerto ${numero} · hilo ${hilo.nombre}`}
              style={{
                height: ALTO_FILA,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 10px 0 6px',
                textAlign: 'left',
                cursor: 'pointer',
                background: libre ? '#F8FAF9' : est.fondo,
                border: libre ? '1.5px dashed #C7D3CE' : `1.5px solid ${est.borde}`,
                borderLeft: `6px solid ${hilo.hex === '#FFFFFF' ? '#BFC8C4' : hilo.hex}`,
                borderRadius: 8,
                boxShadow: resaltado ? '0 0 0 3px #FFD54A' : 'none',
                minWidth: 0,
              }}
            >
              <span
                style={{
                  flexShrink: 0,
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: hilo.hex,
                  color: hilo.texto,
                  border: hilo.hex === '#FFFFFF' ? '1.5px solid #BFC8C4' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                {numero}
              </span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 11, color: '#6B7A74', lineHeight: 1.1 }}>
                  {hilo.nombre}
                  {est.etiqueta && !libre ? ` · ${est.etiqueta}` : ''}
                </span>
                <span
                  style={{
                    display: 'block',
                    fontSize: 14,
                    fontWeight: libre ? 400 : 700,
                    fontStyle: libre ? 'italic' : 'normal',
                    color: libre ? '#8FA19A' : '#123',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    lineHeight: 1.25,
                  }}
                >
                  {libre ? 'Libre' : (
                    <>
                      {cliente && (
                        <PuntoServicio
                          activo={cliente.activo}
                          retirado={cliente.estado_retiro === 'retirado'}
                          bloqueado={bloqueados?.has(cliente.id)}
                        />
                      )}
                      {nombre || 'Sin nombre'}
                      {cliente?.codigo && (
                        <span style={{ marginLeft: 6, fontFamily: 'monospace', fontSize: 11, color: '#8FA19A', fontWeight: 400 }}>
                          {cliente.codigo}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
