'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

// Conjunto de ids de clientes con el servicio bloqueado (columna
// `clientes.servicio_bloqueado`, ver supabase/servicio_bloqueado_migracion.sql).
// Si la columna todavía no existe, simplemente devuelve un conjunto vacío.
export function useServicioBloqueado() {
  const [bloqueados, setBloqueados] = useState(() => new Set());

  const recargar = useCallback(async () => {
    const { data, error } = await supabase.from('clientes').select('id').eq('servicio_bloqueado', true);
    if (!error) setBloqueados(new Set((data || []).map((c) => c.id)));
  }, []);

  useEffect(() => {
    recargar();
  }, [recargar]);

  // Actualiza al instante la pantalla después de bloquear / reactivar.
  const marcar = useCallback((id, bloqueado) => {
    setBloqueados((prev) => {
      const nuevo = new Set(prev);
      if (bloqueado) nuevo.add(id);
      else nuevo.delete(id);
      return nuevo;
    });
  }, []);

  return { bloqueados, recargar, marcar };
}
