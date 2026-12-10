// Supabase devuelve como máximo 1000 filas por consulta. Esta función trae
// todas pidiendo de a 1000 (la consulta debe tener un orden fijo).
// Uso: const { data, error } = await traerTodo(() => supabase.from('t').select('*').order('id'));
export async function traerTodo(construirConsulta) {
  const tamano = 1000;
  const filas = [];
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await construirConsulta().range(desde, desde + tamano - 1);
    if (error) return { data: null, error };
    filas.push(...(data || []));
    if (!data || data.length < tamano) break;
  }
  return { data: filas, error: null };
}
