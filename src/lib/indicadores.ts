import { getTodayInColombia } from '@/lib/dateUtils';
import { MESES } from '@/lib/meses';
import type { CierreIndicadores, FormulaIndicador, FrecuenciaIndicador, Indicador, MedicionIndicador, Profile } from '@/types/types';

// `calcular` y `cumplimiento` repiten las fórmulas de 00015 para la vista previa
// del formulario; lo que se guarda lo calcula la base de datos. Si cambia una,
// cambiar la otra.

export const FORMULAS: Record<FormulaIndicador, {
  etiqueta: string; min: number; max: number; texto: (v: string[]) => string;
}> = {
  porcentaje: { etiqueta: 'Porcentaje (A ÷ B × 100)', min: 2, max: 2, texto: ([a, b]) => `${a} ÷ ${b} × 100` },
  valor: { etiqueta: 'Valor directo (A)', min: 1, max: 1, texto: ([a]) => a },
  razon: { etiqueta: 'Razón (A ÷ B)', min: 2, max: 2, texto: ([a, b]) => `${a} ÷ ${b}` },
  variacion: { etiqueta: 'Variación ((A − B) ÷ B × 100)', min: 2, max: 2, texto: ([a, b]) => `(${a} − ${b}) ÷ ${b} × 100` },
  diferencia: { etiqueta: 'Diferencia (A − B)', min: 2, max: 2, texto: ([a, b]) => `${a} − ${b}` },
  suma: { etiqueta: 'Suma (A + B + …)', min: 2, max: 6, texto: v => v.join(' + ') },
  promedio: { etiqueta: 'Promedio (A, B, …)', min: 2, max: 6, texto: v => `Promedio de ${v.join(', ')}` },
};

export const FRECUENCIAS: Record<FrecuenciaIndicador, { etiqueta: string; n: number }> = {
  mensual: { etiqueta: 'Mensual', n: 12 },
  bimestral: { etiqueta: 'Bimestral', n: 6 },
  trimestral: { etiqueta: 'Trimestral', n: 4 },
  cuatrimestral: { etiqueta: 'Cuatrimestral', n: 3 },
  semestral: { etiqueta: 'Semestral', n: 2 },
  anual: { etiqueta: 'Anual', n: 1 },
};

const redondear = (n: number, d: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 10 ** d) / 10 ** d;

/** null si falta un dato o el divisor es 0. */
export function calcular(formula: FormulaIndicador, v: number[]): number | null {
  if (!v.length || v.some(x => !Number.isFinite(x))) return null;
  const suma = v.reduce((s, x) => s + x, 0);
  const r = {
    valor: v[0], porcentaje: (v[0] * 100) / v[1], razon: v[0] / v[1], variacion: ((v[0] - v[1]) * 100) / v[1],
    diferencia: v[0] - v[1], suma, promedio: suma / v.length,
  }[formula];
  return Number.isFinite(r) ? redondear(r, 4) : null;
}

export function cumplimiento(sentido: Indicador['sentido'], meta: number, resultado: number): number {
  if (sentido === 'mayor' ? resultado >= meta : resultado <= meta) return 100;
  if (meta <= 0 || resultado <= 0) return 0;
  return redondear(sentido === 'mayor' ? (100 * resultado) / meta : (100 * meta) / resultado, 1);
}

export type Semaforo = 'verde' | 'amarillo' | 'rojo';

/** Rangos definidos por Rectoría (2026-12), iguales para todos los indicadores. */
export const semaforo = (cumpl: number): Semaforo => (cumpl >= 90 ? 'verde' : cumpl >= 70 ? 'amarillo' : 'rojo');

export const SEMAFOROS: Record<Semaforo, { etiqueta: string; clase: string; punto: string }> = {
  verde: { etiqueta: 'Cumple', clase: 'bg-primary/10 text-primary', punto: 'bg-primary text-primary-foreground' },
  amarillo: { etiqueta: 'En alerta', clase: 'bg-secondary/15 text-secondary', punto: 'bg-secondary text-secondary-foreground' },
  rojo: { etiqueta: 'No cumple', clase: 'bg-destructive/10 text-destructive', punto: 'bg-destructive text-destructive-foreground' },
};

export const num = (n: number) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
export const conUnidad = (n: number, unidad: string) => `${num(n)}${unidad ? ` ${unidad}` : ''}`;
export const textoMeta = (sentido: Indicador['sentido'], meta: number, unidad: string) =>
  `${sentido === 'mayor' ? '≥' : '≤'} ${conUnidad(meta, unidad)}`;

/** Primer y último día del periodo ('AAAA-MM-DD') y el semestre en que termina. */
export function fechasPeriodo(frecuencia: FrecuenciaIndicador, año: number, periodo: number) {
  const meses = 12 / FRECUENCIAS[frecuencia].n;
  const mesFin = periodo * meses;
  const dos = (n: number) => String(n).padStart(2, '0');
  return {
    inicio: `${año}-${dos(mesFin - meses + 1)}-01`,
    fin: `${año}-${dos(mesFin)}-${new Date(año, mesFin, 0).getDate()}`,
    semestre: mesFin <= 6 ? 1 : 2,
  };
}

/** «2023-1» en los semestrales, «Ene» en los mensuales, «T3», «B2», «C1» o el año. */
export function etiquetaPeriodo(frecuencia: FrecuenciaIndicador, año: number, periodo: number): string {
  switch (frecuencia) {
    case 'mensual': return `${MESES[periodo - 1].slice(0, 3)} ${año}`;
    case 'anual': return String(año);
    case 'semestral': return `${año}-${periodo}`;
    default: return `${año}-${frecuencia[0].toUpperCase()}${periodo}`;
  }
}

/** Lo mismo sin el año, para listados que ya lo muestran. */
export function periodoCorto(frecuencia: FrecuenciaIndicador, periodo: number): string {
  if (frecuencia === 'mensual') return MESES[periodo - 1][0];
  if (frecuencia === 'anual') return 'Año';
  return `${frecuencia[0].toUpperCase()}${periodo}`;
}

type Ficha = Pick<Indicador, 'frecuencia' | 'vigencia_inicio' | 'vigencia_fin'>;

export interface PeriodoIndicador {
  año: number;
  periodo: number;
  medicion: MedicionIndicador | undefined;
  /** Terminó y no se ha registrado. */
  pendiente: boolean;
  /** Ya comenzó: se puede registrar (si no está cerrado). */
  iniciado: boolean;
  cerrado: boolean;
}

export const enVigencia = (i: Ficha, inicio: string, fin: string) =>
  fin >= i.vigencia_inicio && (!i.vigencia_fin || inicio <= i.vigencia_fin);

export const estaCerrado = (cierres: CierreIndicadores[], año: number, semestre: number) =>
  cierres.some(c => c.año === año && c.semestre === semestre);

/** Quién registra datos: administra el módulo, es el responsable o lidera el proceso (igual que `puede_registrar_medicion`). */
export const puedeRegistrar = (i: Indicador, perfil: Profile | null, administra: boolean) =>
  !!perfil && (administra || i.responsable_id === perfil.id || (perfil.role === 'lider' && perfil.proceso_id === i.proceso_id));

/** Periodos del indicador en un año que están dentro de su vigencia (o ya medidos). */
export function periodosDelAño(i: Indicador, año: number, cierres: CierreIndicadores[]): PeriodoIndicador[] {
  const hoy = getTodayInColombia();
  return Array.from({ length: FRECUENCIAS[i.frecuencia].n }, (_, k) => k + 1).flatMap(periodo => {
    const { inicio, fin, semestre } = fechasPeriodo(i.frecuencia, año, periodo);
    const medicion = i.mediciones.find(m => m.año === año && m.periodo === periodo);
    if (!medicion && !enVigencia(i, inicio, fin)) return [];
    const cerrado = estaCerrado(cierres, año, semestre);
    return [{
      año, periodo, medicion, cerrado,
      pendiente: !medicion && !cerrado && i.activo && fin < hoy,
      iniciado: inicio <= hoy,
    }];
  });
}
