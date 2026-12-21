import { getTodayInColombia } from '@/lib/dateUtils';
import type { TareaOperativa } from '@/types/types';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export type EstadoOperativo = 'programada' | 'cumplida' | 'al_dia' | 'atencion' | 'atrasada';

export const ESTADOS: Record<EstadoOperativo, { etiqueta: string; clase: string }> = {
  programada: { etiqueta: 'Programada', clase: 'bg-muted text-muted-foreground' },
  cumplida: { etiqueta: 'Cumplida', clase: 'bg-primary text-primary-foreground' },
  al_dia: { etiqueta: 'Al día', clase: 'bg-primary/10 text-primary' },
  atencion: { etiqueta: 'Prestar atención', clase: 'bg-secondary/15 text-secondary' },
  atrasada: { etiqueta: 'Atrasada', clase: 'bg-destructive/10 text-destructive' },
};

/** Último mes del año que ya se puede reportar: 12 si pasó, 0 si no ha empezado. */
export function mesDeCorte(año: number): number {
  const [añoHoy, mesHoy] = getTodayInColombia().split('-').map(Number);
  if (año < añoHoy) return 12;
  return año > añoHoy ? 0 : mesHoy;
}

/** % esperado al cierre del mes. Misma fórmula que `esperado_tarea_operativa` (00011). */
export function esperado(meses: number[], mes: number): number {
  return meses.length ? (100 * meses.filter(m => m <= mes).length) / meses.length : 0;
}

/** % ejecutado: suma de los avances hasta el mes. */
export function ejecutado(tarea: TareaOperativa, mes: number): number {
  return Math.min(100, tarea.avances.filter(a => a.mes <= mes).reduce((s, a) => s + Number(a.porcentaje), 0));
}

/**
 * Semáforo a partir del cumplimiento (ejecutado ÷ esperado). Resume los cinco
 * niveles de los Excel en lo que hay que hacer: ≥ 75 % continuar, 50-75 %
 * prestar atención, < 50 % justificar.
 */
export function estado(ejec: number, esp: number): EstadoOperativo {
  if (ejec >= 100) return 'cumplida';
  if (esp === 0) return ejec > 0 ? 'al_dia' : 'programada';
  const cumplimiento = ejec / esp;
  if (cumplimiento >= 0.75) return 'al_dia';
  return cumplimiento >= 0.5 ? 'atencion' : 'atrasada';
}

/** Porcentaje con máximo un decimal: 33,3 % · 50 %. */
export const pct = (n: number) => `${Number(n).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
