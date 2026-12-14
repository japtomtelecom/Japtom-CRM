'use client';

import { useEffect, useState, useCallback } from 'react';
import { usePerfil } from './usePerfil';

const CLAVE = 'sucursalActiva';
const EVENTO = 'sucursal-activa-cambiada';

export function useSucursalActiva() {
  const { sucursalFija, loading } = usePerfil();
  const [activa, setActiva] = useState(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (sucursalFija) {
      setActiva(sucursalFija);
      setListo(true);
      return;
    }
    // Usuario "Todas": recuerda la elección de esta sesión, si ya eligió
    const guardada = typeof window !== 'undefined' ? sessionStorage.getItem(CLAVE) : null;
    setActiva(guardada || null);
    setListo(true);
  }, [loading, sucursalFija]);

  // Si otra parte de la pantalla (por ejemplo el encabezado) cambia la ciudad, esta se entera.
  useEffect(() => {
    if (sucursalFija) return;
    const alCambiar = () => setActiva(sessionStorage.getItem(CLAVE) || null);
    window.addEventListener(EVENTO, alCambiar);
    return () => window.removeEventListener(EVENTO, alCambiar);
  }, [sucursalFija]);

  // Elegir la ciudad (o 'Todas') la recuerda en toda la sesión: así al ir a otra
  // pantalla o volver atrás se mantiene la misma ciudad.
  const elegir = useCallback((ciudad) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(CLAVE, ciudad);
      window.dispatchEvent(new Event(EVENTO));
    }
    setActiva(ciudad);
  }, []);

  const olvidar = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(CLAVE);
      window.dispatchEvent(new Event(EVENTO));
    }
    setActiva(null);
  }, []);

  return {
    sucursalActiva: activa, // 'El Alto' | 'Tarija' | 'Todas' | null (aún sin elegir)
    esFija: !!sucursalFija,
    listo,
    elegir,
    olvidar,
  };
}
