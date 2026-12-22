export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** % esperado al cierre del mes. Misma fórmula que `esperado_tarea_operativa` (00011). */
export function esperado(meses: number[], mes: number): number {
  return meses.length ? (100 * meses.filter(m => m <= mes).length) / meses.length : 0;
}

/** Meses del plan ya transcurridos en un corte: 0 si el plan es posterior, 12 si es anterior. */
export function mesDelPlan(añoPlan: number, añoCorte: number, mesCorte: number): number {
  if (añoCorte === añoPlan) return mesCorte;
  return añoCorte > añoPlan ? 12 : 0;
}

/** Agrupa meses consecutivos: [1,2,3,6] → [[1,3],[6,6]]. */
export function tramos(meses: number[]): [number, number][] {
  const res: [number, number][] = [];
  for (const m of [...meses].sort((a, b) => a - b)) {
    const ultimo = res[res.length - 1];
    if (ultimo && m <= ultimo[1] + 1) ultimo[1] = m;
    else res.push([m, m]);
  }
  return res;
}

/** «Todo el año» o «Ene–Mar, Jun, Dic». */
export function textoMeses(meses: number[] | null | undefined): string {
  if (!meses?.length) return '—';
  if (new Set(meses).size === 12) return 'Todo el año';
  const corto = (m: number) => MESES[m - 1].slice(0, 3);
  return tramos(meses)
    .map(([a, b]) => (a === b ? corto(a) : b === a + 1 ? `${corto(a)}, ${corto(b)}` : `${corto(a)}–${corto(b)}`))
    .join(', ');
}
