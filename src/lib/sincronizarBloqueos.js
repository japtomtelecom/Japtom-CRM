import { RouterOSAPI } from 'node-routeros';
import { configMikrotik } from './mikrotikConfig';
import { SUCURSALES } from './sucursales';

// Lee del MikroTik de una sucursal qué usuarios PPPoE están deshabilitados
// ("Bloquear servicio") y deja `clientes.servicio_bloqueado` igual a eso.
// Así el CRM se entera también de los bloqueos hechos a mano en WinBox.
//
// Solo corrige los clientes cuyo valor cambió. Si el usuario PPPoE de un
// cliente no existe en el router, no se toca su valor.
export async function sincronizarBloqueosCiudad(supabaseAdmin, ciudad) {
  const { data: todos, error } = await supabaseAdmin
    .from('clientes')
    .select('id, ciudad, pppoe_usuario, servicio_bloqueado')
    .not('pppoe_usuario', 'is', null);
  if (error) throw new Error(error.message);

  const clientes = (todos || []).filter(
    (c) => (SUCURSALES.includes(c.ciudad) ? c.ciudad : 'El Alto') === ciudad
  );
  // Sin clientes con usuario PPPoE no hace falta ni conectarse al router.
  if (!clientes.length) return { ciudad, revisados: 0, cambios: 0, bloqueados: 0 };

  let conn;
  let secrets;
  try {
    conn = new RouterOSAPI({ ...configMikrotik(ciudad), timeout: 15 });
    await conn.connect();
    secrets = await conn.write('/ppp/secret/print', ['=.proplist=name,disabled']);
    conn.close();
  } catch (e) {
    if (conn) try { conn.close(); } catch {}
    throw e;
  }

  const deshabilitado = new Map(
    secrets.map((s) => [s.name, ['true', 'yes'].includes(String(s.disabled).toLowerCase())])
  );

  const aBloquear = [];
  const aDesbloquear = [];
  let bloqueados = 0;
  for (const c of clientes) {
    if (!deshabilitado.has(c.pppoe_usuario)) continue;
    const bloqueado = deshabilitado.get(c.pppoe_usuario);
    if (bloqueado) bloqueados++;
    if (bloqueado !== !!c.servicio_bloqueado) (bloqueado ? aBloquear : aDesbloquear).push(c.id);
  }

  if (aBloquear.length) {
    const { error: e1 } = await supabaseAdmin.from('clientes').update({ servicio_bloqueado: true }).in('id', aBloquear);
    if (e1) throw new Error(e1.message);
  }
  if (aDesbloquear.length) {
    const { error: e2 } = await supabaseAdmin.from('clientes').update({ servicio_bloqueado: false }).in('id', aDesbloquear);
    if (e2) throw new Error(e2.message);
  }

  return { ciudad, revisados: clientes.length, cambios: aBloquear.length + aDesbloquear.length, bloqueados };
}
