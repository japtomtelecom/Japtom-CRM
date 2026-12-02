import { verificarAdmin } from '@/lib/verificarAdmin';
import { SUCURSALES } from '@/lib/sucursales';
import { sincronizarBloqueosCiudad } from '@/lib/sincronizarBloqueos';

// Botón "Sincronizar bloqueos" de la lista de Clientes: lee de los routers
// quién está bloqueado y actualiza el CRM. Útil después de bloquear a mano
// en WinBox, o la primera vez que se activa la columna "Servicio".
export const maxDuration = 60;

export async function POST(request) {
  const auth = await verificarAdmin(request);
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

  const { ciudad } = await request.json().catch(() => ({}));
  const ciudades = ciudad && ciudad !== 'todas' && SUCURSALES.includes(ciudad) ? [ciudad] : SUCURSALES;

  const resultados = [];
  for (const c of ciudades) {
    try {
      resultados.push(await sincronizarBloqueosCiudad(auth.supabaseAdmin, c));
    } catch (e) {
      resultados.push({ ciudad: c, error: e.message });
    }
  }

  const ok = resultados.filter((r) => !r.error);
  const fallos = resultados.filter((r) => r.error);
  const totalBloqueados = ok.reduce((s, r) => s + r.bloqueados, 0);
  let mensaje = `Sincronizado: ${totalBloqueados} cliente${totalBloqueados === 1 ? '' : 's'} bloqueado${totalBloqueados === 1 ? '' : 's'} en los routers.`;
  if (fallos.length) {
    mensaje += ' No se pudo leer: ' + fallos.map((f) => `${f.ciudad} (${f.error})`).join('; ') + '.';
  }
  return Response.json({ ok: fallos.length === 0, mensaje, resultados });
}
