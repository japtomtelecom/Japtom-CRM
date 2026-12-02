import { RouterOSAPI } from 'node-routeros';
import { verificarAdmin } from '@/lib/verificarAdmin';
import { configMikrotik } from '@/lib/mikrotikConfig';
import { msDesdeUptimeRouteros } from '@/lib/mikrotikTrafico';
import { configOlt } from '@/lib/oltConfig';
import { usaOltVsol } from '@/lib/sucursales';
import {
  ejecutarComandosOlt,
  comandosEnInterfazPon,
  parseOnuState,
  parseOpticalInfo,
  evaluarRx,
  detectarErrorCli,
  comandosOpticalInfo,
} from '@/lib/oltSsh';
import { obtenerOnusUbiquiti, buscarOnu } from '@/lib/oltUbiquiti';
import { obtenerEstadoOnu, obtenerOpticaOnu } from '@/lib/oltBtpon';

// Estado de conexión "en vivo" de un cliente puntual, para el botón
// "Ver estado de conexión" de la ficha:
//   - PPPoE (MikroTik): en las dos sedes (Tarija y El Alto).
//   - OLT: en Tarija siempre es V-Sol (por SSH). En El Alto, según la
//     "OLT" cargada en la ficha del cliente: "Ubiquiti" (API HTTPS) o
//     "BT-PON" (API HTTP propia, ver src/lib/oltBtpon.js) — si no tiene
//     marca cargada, no se intenta consultar nada.
//
// Cada consulta también actualiza `estado_pppoe` (ver
// supabase/estado_pppoe_migracion.sql) para poder mostrar "desde hace
// cuánto" está desconectado, incluso si nadie miró la ficha justo cuando se
// desconectó — entre esto y el cron de src/app/api/cron/estado-pppoe/, el
// historial se mantiene razonablemente al día.
export const maxDuration = 45;

async function actualizarHistorialPppoe(supabaseAdmin, clienteId, conectado) {
  const ahora = new Date().toISOString();

  const { data: previo } = await supabaseAdmin
    .from('estado_pppoe')
    .select('conectado, cambio_en')
    .eq('cliente_id', clienteId)
    .maybeSingle();

  // Si el estado no cambió desde la última vez que se revisó, se conserva
  // la fecha de cambio original (si no, "desde hace" se reiniciaría cada
  // vez que alguien abre la ficha).
  const cambioEn = previo && previo.conectado === conectado ? previo.cambio_en : ahora;

  await supabaseAdmin
    .from('estado_pppoe')
    .upsert({ cliente_id: clienteId, conectado, cambio_en: cambioEn, revisado_en: ahora });

  return cambioEn;
}

async function consultarPppoe(supabaseAdmin, cliente, clienteId) {
  let conn;
  try {
    const routerConfig = configMikrotik(cliente.ciudad);
    conn = new RouterOSAPI({ ...routerConfig, timeout: 8 });
    await conn.connect();

    // "Bloquear servicio" (api/mikrotik/toggle) deshabilita el secret PPPoE
    // en el MikroTik, así que ese es el dato que dice si el servicio está
    // bloqueado o activo. RouterOS devuelve el booleano como 'true'/'false'.
    const secrets = await conn.write('/ppp/secret/print', [
      `?name=${cliente.pppoe_usuario}`,
      '=.proplist=name,disabled',
    ]);
    const usuarioExiste = secrets.length > 0;
    const bloqueado = usuarioExiste && ['true', 'yes'].includes(String(secrets[0].disabled).toLowerCase());

    const activos = await conn.write('/ppp/active/print', [
      `?name=${cliente.pppoe_usuario}`,
      '=.proplist=name,uptime,address',
    ]);
    conn.close();

    const online = activos.length > 0;
    const desde = await actualizarHistorialPppoe(supabaseAdmin, clienteId, online);

    // Ya se sabe si el usuario está bloqueado: se guarda en el CRM para
    // las listas (columna `servicio_bloqueado`).
    if (usuarioExiste) {
      await supabaseAdmin.from('clientes').update({ servicio_bloqueado: bloqueado }).eq('id', clienteId);
    }

    // Si está conectado, RouterOS ya sabe hace cuánto exactamente (campo
    // "uptime" de la sesión activa, ej. "3h25m10s") — es más preciso que
    // nuestro propio historial (que depende de cada cuánto se revisa), así
    // que se usa ese para calcular la hora exacta de conexión. El
    // historial (`desde`) solo hace falta para el caso "desconectado", que
    // el MikroTik no recuerda una vez que la sesión ya no está activa.
    //
    // El campo "address" de esa misma sesión activa es la IP que el
    // MikroTik le asignó AHORA MISMO — más confiable que el campo "IP
    // asignada" guardado a mano en la ficha (que puede estar desactualizado
    // si es dinámica), así que se usa esta como fuente de verdad cuando el
    // cliente está conectado.
    let conectadoDesde = null;
    let ip = null;
    if (online) {
      const ms = msDesdeUptimeRouteros(activos[0].uptime);
      if (ms !== null) conectadoDesde = new Date(Date.now() - ms).toISOString();
      ip = activos[0].address || null;
    }

    return { online, desde, conectadoDesde, ip, bloqueado, usuarioExiste };
  } catch (e) {
    if (conn) try { conn.close(); } catch {}
    return { error: 'No se pudo conectar con el MikroTik: ' + e.message };
  }
}

async function consultarOlt(cliente) {
  if (!cliente.olt_puerto_pon || !cliente.olt_onu_id) {
    return { error: 'Este cliente no tiene "Puerto PON" e "ID de ONU" configurados en su ficha.' };
  }
  try {
    const config = configOlt(cliente.ciudad);
    const comandos = comandosEnInterfazPon(
      cliente.olt_puerto_pon,
      [...comandosOpticalInfo(cliente.olt_onu_id), `show onu state ${cliente.olt_onu_id}`],
      config.enablePassword
    );
    const salida = await ejecutarComandosOlt(config, comandos);
    const errorCli = detectarErrorCli(salida);
    const optico = parseOpticalInfo(salida);
    const estado = parseOnuState(salida);

    if (errorCli && optico.rxDbm === null && !estado.encontrado) {
      return { error: `La OLT respondió con un error: "${errorCli}".` };
    }
    return { ...optico, nivelRx: evaluarRx(optico.rxDbm), ...estado };
  } catch (e) {
    return { error: 'No se pudo conectar con la OLT: ' + e.message };
  }
}

// Misma idea que consultarOlt(), pero para la OLT Ubiquiti de El Alto
// (API HTTPS en vez de SSH). Busca la ONU por MAC (si está cargada) o, si
// no, por la "IP asignada" del cliente — ver src/lib/oltUbiquiti.js.
async function consultarOltUbiquiti(cliente) {
  if (!cliente.ip_asignada && !cliente.olt_mac) {
    return {
      error: 'Este cliente no tiene "IP asignada" ni "MAC" cargados en su ficha — al menos uno de los dos hace falta para encontrar su ONU en esta OLT.',
    };
  }
  try {
    const onus = await obtenerOnusUbiquiti();
    const onu = buscarOnu(onus, { mac: cliente.olt_mac, ip: cliente.ip_asignada });
    if (!onu) {
      return { encontrado: false };
    }
    return {
      encontrado: true,
      online: !!onu.connected,
      autorizada: !!onu.authorized,
      rxDbm: onu.rxPower != null ? Number(onu.rxPower.toFixed(2)) : null,
      txDbm: onu.txPower != null ? Number(onu.txPower.toFixed(2)) : null,
      temperaturaC: onu.system?.temperature?.cpu != null ? Math.round(onu.system.temperature.cpu) : null,
      puertoPon: onu.oltPort ?? null,
      serial: onu.serial ?? null,
    };
  } catch (e) {
    return { error: 'No se pudo conectar con la OLT: ' + e.message };
  }
}

// Misma idea, pero para la OLT BT-PON (SEL1884) de El Alto — API HTTP
// propia (ver src/lib/oltBtpon.js), buscando la ONU por su "Puerto PON" e
// "ID de ONU" guardados en la ficha del cliente.
async function consultarOltBtpon(cliente) {
  if (!cliente.olt_puerto_pon || !cliente.olt_onu_id) {
    return { error: 'Este cliente no tiene "Puerto PON" e "ID de ONU" configurados en su ficha.' };
  }
  try {
    const onu = await obtenerEstadoOnu(cliente.olt_puerto_pon, cliente.olt_onu_id);
    if (!onu) {
      return { encontrado: false };
    }

    let optica = null;
    try {
      optica = await obtenerOpticaOnu(cliente.olt_puerto_pon, cliente.olt_onu_id);
    } catch {
      // La potencia óptica es un dato "extra" — si falla, se sigue
      // mostrando el estado básico.
    }

    return {
      encontrado: true,
      online: onu.status === 'Online',
      rxDbm: optica?.rxDbm ?? null,
      txDbm: optica?.txDbm ?? null,
      temperaturaC: optica?.temperaturaC ?? null,
    };
  } catch (e) {
    console.error('Error consultando OLT BTPON (estado-conexion):', e);
    const detalle = e.cause?.code || e.cause?.message || '';
    return { error: 'No se pudo conectar con la OLT: ' + e.message + (detalle ? ` (${detalle})` : '') };
  }
}

export async function POST(request) {
  const auth = await verificarAdmin(request);
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

  const { clienteId } = await request.json();
  if (!clienteId) return Response.json({ error: 'Falta clienteId.' }, { status: 400 });

  const { data: cliente, error: errCliente } = await auth.supabaseAdmin
    .from('clientes')
    .select('nombre, pppoe_usuario, ciudad, olt_puerto_pon, olt_onu_id, olt_marca, ip_asignada, olt_mac')
    .eq('id', clienteId)
    .single();

  if (errCliente || !cliente) return Response.json({ error: 'Cliente no encontrado.' }, { status: 404 });
  if (!cliente.pppoe_usuario) {
    return Response.json(
      { error: 'Este cliente no tiene un "Usuario PPPoE" configurado en su ficha.' },
      { status: 400 }
    );
  }

  const esVsol = usaOltVsol(cliente.ciudad);
  const esUbiquitiElAlto = cliente.ciudad === 'El Alto' && cliente.olt_marca === 'Ubiquiti';
  const esBtponElAlto = cliente.ciudad === 'El Alto' && cliente.olt_marca === 'BT-PON';

  const [pppoe, olt] = await Promise.all([
    consultarPppoe(auth.supabaseAdmin, cliente, clienteId),
    esVsol
      ? consultarOlt(cliente)
      : esUbiquitiElAlto
        ? consultarOltUbiquiti(cliente)
        : esBtponElAlto
          ? consultarOltBtpon(cliente)
          : Promise.resolve(null),
  ]);

  return Response.json({ ok: true, ciudad: cliente.ciudad, oltMarca: cliente.olt_marca || null, pppoe, olt });
}
