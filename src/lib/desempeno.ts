// Textos y reglas de presentación de la Evaluación de Desempeño. Las notas y el
// nivel los calcula la base de datos (`calcular_desempeno`, 00014), no el navegador.
import { getTodayInColombia } from '@/lib/dateUtils';
import type {
  AccionActa, EtapaDesempeno, EvaluacionDesempeno, EventoDesempeno, NivelDesempeno, PeriodoDesempeno,
} from '@/types/types';

export const ETAPAS: { etapa: EtapaDesempeno; titulo: string; acta: string }[] = [
  { etapa: 1, titulo: 'Compromisos', acta: 'Acta de definición de criterios y compromisos' },
  { etapa: 2, titulo: 'Evaluación intermedia', acta: 'Acta de evaluación intermedia y seguimiento' },
  { etapa: 3, titulo: 'Evaluación final', acta: 'Acta de evaluación final y conclusiones' },
];

export const NIVELES: Record<NivelDesempeno, { etiqueta: string; clase: string }> = {
  destacado: { etiqueta: 'Destacado', clase: 'bg-primary text-primary-foreground' },
  satisfactorio: { etiqueta: 'Satisfactorio', clase: 'bg-primary/10 text-primary' },
  no_satisfactorio: { etiqueta: 'No satisfactorio', clase: 'bg-destructive/10 text-destructive' },
};

/** Columnas de la actividad «Buscando al Colaborador Estrella». */
export const CATEGORIAS: Record<string, string> = {
  Valores: 'Lo que somos',
  Principios: 'Lo que nos guía',
  Saberes: 'Lo que sabemos',
  Habilidades: 'Lo que hacemos',
  Aptitudes: 'Cualidades personales',
};

export const ACCIONES: Record<AccionActa, string> = {
  firma_jefe: 'Firmó como jefe inmediato',
  acepta: 'Aceptó el acta',
  desacuerdo: 'Firmó en desacuerdo',
  devuelve: 'Devolvió el acta para ajustes',
  cierre_sin_firma: 'Cerró el acta sin la firma del colaborador',
  reabre: 'Reabrió el acta',
  omite_coevaluacion: 'Omitió la autoevaluación',
  solicita_revision: 'Pidió revisión del resultado',
  confirma_resultado: 'Confirmó el resultado',
};

/** Un acta está firmada cuando la evaluación ya pasó de ella o se cerró. */
export const actaFirmada = (e: EvaluacionDesempeno, etapa: EtapaDesempeno) =>
  e.etapa > etapa || (etapa === 3 && (e.estado === 'cerrada' || e.estado === 'en_revision'));

/** Firmas vigentes de un acta: las últimas, salvo que después se devolviera o reabriera. */
export function firmasDeActa(e: EvaluacionDesempeno, eventos: EventoDesempeno[], etapa: EtapaDesempeno) {
  const ultima = (acciones: AccionActa[]) =>
    [...eventos].reverse().find(v => v.etapa === etapa && acciones.includes(v.accion)) ?? null;
  const enFirma = e.etapa === etapa && e.estado === 'por_aceptar';
  const firmada = actaFirmada(e, etapa);
  return {
    jefe: firmada || enFirma ? ultima(['firma_jefe']) : null,
    colaborador: firmada ? ultima(['acepta', 'desacuerdo', 'cierre_sin_firma']) : null,
  };
}

export const limiteDeEtapa = (p: PeriodoDesempeno, etapa: EtapaDesempeno) =>
  [p.limite_compromisos, p.limite_intermedia, p.limite_final][etapa - 1];

/** Venció el plazo del acta en curso y todavía no está firmada por ambos. */
export const vencida = (e: EvaluacionDesempeno, p: PeriodoDesempeno) =>
  (e.estado === 'borrador' || e.estado === 'por_aceptar') && limiteDeEtapa(p, e.etapa) < getTodayInColombia();

/** Qué falta para avanzar, en una frase. */
export function situacion(e: EvaluacionDesempeno): string {
  if (e.estado === 'cerrada') return 'Cerrada';
  if (e.estado === 'en_revision') return 'En revisión del Rector';
  if (e.estado === 'por_aceptar') return 'Falta la firma del colaborador';
  return e.etapa === 1 ? 'Definiendo compromisos' : e.etapa === 2 ? 'En seguimiento' : 'En calificación';
}

/** Peso real de cada componente según tenga o no KPI. */
export const pesosDe = (p: PeriodoDesempeno, aplicaKpi: boolean) => ({
  compromisos: p.peso_compromisos + (aplicaKpi ? 0 : p.peso_kpi),
  kpi: aplicaKpi ? p.peso_kpi : 0,
  potencialidades: p.peso_potencialidades,
});

/** Número con máximo un decimal, o raya si falta. */
export const nota = (n: number | null | undefined) =>
  n == null ? '—' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 1 });

/** Fecha y hora de una firma, siempre en hora de Colombia. */
export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' });
