'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import GraficoTrafico from '@/components/GraficoTrafico';
import PanelTraficoEnlaces from '@/components/PanelTraficoEnlaces';
import { supabase } from '@/lib/supabaseClient';
import { formatBs, parsearFechaLocal } from '@/lib/utils';
import { useSucursalActiva } from '@/lib/useSucursalActiva';
import { usePerfil } from '@/lib/usePerfil';

function StatCard({ label, value, accent }) {
  return (
    <div className="card p-5">
      <div className="text-brand-500 text-sm">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${accent ? 'text-accent' : 'text-brand-800'}`}>
        {value}
      </div>
    </div>
  );
}

// Alarma de instalaciones pendientes (instalación física + contrato +
// primer pago). Solo se muestra si hay al menos un cliente pendiente —
// así no ocupa espacio cuando todo está al día. Lista hasta 6 nombres y
// enlaza a Clientes para ver el resto.
function AlarmaInstalacionesPendientes({ clientes }) {
  if (!clientes || clientes.length === 0) return null;

  return (
    <div
      className="card p-5 mb-6"
      style={{ background: '#FEF6E7', borderColor: '#F4D9A0' }}
    >
      <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
        <h2 className="font-semibold" style={{ color: '#7A5B12' }}>
    🟠 {clientes.length} {clientes.length === 1 ? 'instalación pendiente' : 'instalaciones pendientes'}
        </h2>
        <Link href="/clientes" className="text-sm hover:underline" style={{ color: '#7A5B12' }}>
          Ver en Clientes →
        </Link>
      </div>
      <ul className="text-sm space-y-1" style={{ color: '#7A5B12' }}>
        {clientes.slice(0, 6).map((c) => (
          <li key={c.id}>
            <Link href={`/clientes/${c.codigo}`} className="hover:underline">
              {c.nombre} ({c.codigo})
            </Link>
          </li>
        ))}
      </ul>
      {clientes.length > 6 && (
        <p className="text-xs mt-2" style={{ color: '#7A5B12' }}>
          y {clientes.length - 6} más…
        </p>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { sucursalActiva, esFija, elegir } = useSucursalActiva();
  const { isAdmin } = usePerfil();
  const [clientes, setClientes] = useState(null);
  const [pagos, setPagos] = useState(null);
  const [ciudad, setCiudad] = useState('todas');
  const [error, setError] = useState('');

  useEffect(() => {
    if (sucursalActiva) setCiudad(sucursalActiva === 'Todas' ? 'todas' : sucursalActiva);
  }, [sucursalActiva]);

  useEffect(() => {
    async function load() {
      const [{ data: c, error: e1 }, { data: p, error: e2 }] = await Promise.all([
        supabase.from('v_clientes_estado').select('*'),
        supabase.from('pagos').select('monto, fecha_pago, tipo_pago, con_factura, clientes(ciudad)'),
      ]);
      if (e1 || e2) setError((e1 || e2).message);
      setClientes(c || []);
      setPagos(p || []);
    }
    load();
  }, []);

  const clientesFiltrados = useMemo(() => {
    if (!clientes) return [];
    return ciudad === 'todas' ? clientes : clientes.filter((c) => c.ciudad === ciudad);
  }, [clientes, ciudad]);

  // Solo clientes activos — a uno inactivo/dado de baja no tiene sentido
  // seguirle recordando una instalación pendiente.
  const instalacionesPendientes = useMemo(
    () => clientesFiltrados.filter((c) => c.activo && c.instalacion_pendiente),
    [clientesFiltrados]
  );

  const kpi = useMemo(() => {
    if (!clientes || !pagos) return null;
    const clientesF = clientesFiltrados;
    const pagosF = ciudad === 'todas' ? pagos : pagos.filter((p) => p.clientes?.ciudad === ciudad);

    const hoy = new Date();
    const esMesActual = (fecha) => {
      const f = parsearFechaLocal(fecha);
      return f.getFullYear() === hoy.getFullYear() && f.getMonth() === hoy.getMonth();
    };

    const pagosMensualidad = pagosF.filter((p) => p.tipo_pago !== 'Costo de instalación');
    const pagosInstalacion = pagosF.filter((p) => p.tipo_pago === 'Costo de instalación');

    const cobradoMes = pagosMensualidad
      .filter((p) => esMesActual(p.fecha_pago))
      .reduce((a, p) => a + Number(p.monto), 0);
    const ingresoHistorico = pagosMensualidad.reduce((a, p) => a + Number(p.monto), 0);
    const ingresoInstalaciones = pagosInstalacion.reduce((a, p) => a + Number(p.monto), 0);
    const ticketPromedio = pagosMensualidad.length ? ingresoHistorico / pagosMensualidad.length : 0;

    // Facturado / no facturado del mes actual, solo mensualidades de internet
    // (no cuenta instalaciones ni trabajos adicionales, que son otro rubro).
    // Usa con_factura (check por pago, en la tabla de Pagos) — NO el campo
    // "factura" del cliente (eso es si el cliente en general requiere
    // factura, no si este pago puntual se facturó). Mismo criterio que
    // Estadísticas y el Excel, para que los tres coincidan siempre.
    const pagosMesActual = pagosMensualidad.filter((p) => esMesActual(p.fecha_pago));
    const facturadoMes = pagosMesActual
      .filter((p) => p.con_factura === true)
      .reduce((a, p) => a + Number(p.monto), 0);
    const noFacturadoMes = pagosMesActual
      .filter((p) => p.con_factura !== true)
      .reduce((a, p) => a + Number(p.monto), 0);

    return {
      total_clientes: clientesF.length,
      clientes_activos: clientesF.filter((c) => c.activo).length,
      clientes_inactivos: clientesF.filter((c) => !c.activo).length,
      clientes_al_dia: clientesF.filter((c) => c.activo && c.estado === 'Al día').length,
      clientes_por_vencer: clientesF.filter((c) => c.activo && c.estado === 'Por vencer').length,
      clientes_vencidos: clientesF.filter((c) => c.activo && c.estado === 'Vencido').length,
      cobrado_mes_actual: cobradoMes,
      ingreso_historico: ingresoHistorico,
      ingreso_instalaciones: ingresoInstalaciones,
      ticket_promedio: ticketPromedio,
      facturado_mes: facturadoMes,
      no_facturado_mes: noFacturadoMes,
    };
  }, [clientes, pagos, ciudad, clientesFiltrados]);

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h1 className="font-display text-2xl font-bold text-brand-800">Dashboard</h1>
        {esFija ? (
          <span className="text-sm text-brand-500">📍 Sucursal: {ciudad}</span>
        ) : (
          <select className="input md:max-w-[200px]" value={ciudad} onChange={(e) => { setCiudad(e.target.value); elegir(e.target.value === 'todas' ? 'Todas' : e.target.value); }}>
            <option value="todas">Todas las ciudades</option>
            <option value="El Alto">El Alto</option>
            <option value="Tarija">Tarija</option>
            <option value="Copacabana">Copacabana</option>
          </select>
        )}
      </div>
      <p className="text-brand-500 mb-6">Resumen general de JapTom Telecom</p>

      {error && (
        <div className="card p-4 mb-4 text-red-600 text-sm">
          No se pudo cargar el dashboard: {error}
        </div>
      )}

      <AlarmaInstalacionesPendientes clientes={instalacionesPendientes} />

      {!kpi && !error && <p className="text-brand-400">Cargando indicadores…</p>}

      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Total clientes" value={kpi.total_clientes} />
          <StatCard label="Clientes activos" value={kpi.clientes_activos} />
          <StatCard label="Clientes inactivos" value={kpi.clientes_inactivos} />
          <StatCard label="Al día" value={kpi.clientes_al_dia} />
          <StatCard label="Por vencer (1-2 días)" value={kpi.clientes_por_vencer} />
          <StatCard label="Vencidos" value={kpi.clientes_vencidos} />
          <StatCard label="Cobrado este mes" value={formatBs(kpi.cobrado_mes_actual)} accent />
          <StatCard label="Ingreso histórico (mensualidades)" value={formatBs(kpi.ingreso_historico)} />
          <StatCard label="Ingreso por instalaciones" value={formatBs(kpi.ingreso_instalaciones)} />
          <StatCard label="Ticket promedio" value={formatBs(kpi.ticket_promedio)} />
          <StatCard label="Facturado (este mes, internet)" value={formatBs(kpi.facturado_mes)} />
          <StatCard label="No facturado (este mes, internet)" value={formatBs(kpi.no_facturado_mes)} />
        </div>
      )}

      {isAdmin && ciudad === 'Tarija' && (
        <div className="mt-6">
          <GraficoTrafico
            titulo="📡 Tráfico en tiempo real — MikroTik Tarija"
            endpoint="/api/mikrotik/trafico-router"
            body={{ ciudad: 'Tarija' }}
          />
        </div>
      )}

      {isAdmin && ciudad === 'Copacabana' && (
        <div className="mt-6">
          <GraficoTrafico
            titulo="📡 Tráfico en tiempo real — MikroTik Copacabana"
            endpoint="/api/mikrotik/trafico-router"
            body={{ ciudad: 'Copacabana' }}
          />
        </div>
      )}

      {isAdmin && ciudad === 'El Alto' && (
        <div className="mt-6">
          <PanelTraficoEnlaces titulo="📡 Tráfico en tiempo real — MikroTik El Alto (por proveedor)" ciudad="El Alto" />
        </div>
      )}
    </AppShell>
  );
}