// Código de colores de fibra óptica (norma TIA-598, la usada en cables y
// pigtails): el puerto N de un splitter usa el hilo del color N.
export const HILOS = [
  { n: 1, nombre: 'Azul', hex: '#1F5FD1', texto: '#FFFFFF' },
  { n: 2, nombre: 'Naranja', hex: '#F28A1B', texto: '#FFFFFF' },
  { n: 3, nombre: 'Verde', hex: '#2E9E4F', texto: '#FFFFFF' },
  { n: 4, nombre: 'Marrón', hex: '#8B5A2B', texto: '#FFFFFF' },
  { n: 5, nombre: 'Gris', hex: '#8A8F98', texto: '#FFFFFF' },
  { n: 6, nombre: 'Blanco', hex: '#FFFFFF', texto: '#333333' },
  { n: 7, nombre: 'Rojo', hex: '#D32F2F', texto: '#FFFFFF' },
  { n: 8, nombre: 'Negro', hex: '#222222', texto: '#FFFFFF' },
  { n: 9, nombre: 'Amarillo', hex: '#F5D90A', texto: '#333333' },
  { n: 10, nombre: 'Violeta', hex: '#8E44AD', texto: '#FFFFFF' },
  { n: 11, nombre: 'Rosa', hex: '#F48FB1', texto: '#333333' },
  { n: 12, nombre: 'Celeste', hex: '#26C6DA', texto: '#333333' },
];

export const TIPOS_NAP = { '1x2': 2, '1x4': 4, '1x8': 8 };

export const puertosDe = (tipo) => TIPOS_NAP[tipo] || 8;
export const hiloDe = (n) => HILOS[(Number(n) || 1) - 1];
