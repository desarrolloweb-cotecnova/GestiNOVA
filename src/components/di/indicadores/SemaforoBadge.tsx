import { SEMAFOROS, periodoCorto, etiquetaPeriodo, semaforo, type PeriodoIndicador } from '@/lib/indicadores';
import { pct } from '@/lib/planesOperativos';
import type { Indicador } from '@/types/types';
import { cn } from '@/lib/utils';

export function SemaforoBadge({ cumplimiento }: { cumplimiento: number }) {
  const { etiqueta, clase } = SEMAFOROS[semaforo(cumplimiento)];
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', clase)}>
      {etiqueta} · {pct(cumplimiento)}
    </span>
  );
}

/** Los periodos del año, con el color de su cumplimiento. */
export function PeriodosAño({ indicador, periodos }: { indicador: Indicador; periodos: PeriodoIndicador[] }) {
  return (
    <div className="flex gap-0.5">
      {periodos.map(p => {
        const estado = p.medicion ? `${SEMAFOROS[semaforo(p.medicion.cumplimiento)].etiqueta}, ${pct(p.medicion.cumplimiento)}`
          : p.pendiente ? 'sin registrar' : p.iniciado && !p.cerrado ? 'en curso' : p.cerrado ? 'cerrado sin datos' : 'por comenzar';
        const texto = `${etiquetaPeriodo(indicador.frecuencia, p.año, p.periodo)}: ${estado}`;
        return (
          <span key={p.periodo} title={texto} aria-label={texto} role="img"
            className={cn('flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-semibold',
              p.medicion ? SEMAFOROS[semaforo(p.medicion.cumplimiento)].punto
                : p.pendiente ? 'text-secondary ring-1 ring-inset ring-secondary' : 'bg-muted text-muted-foreground')}>
            {periodoCorto(indicador.frecuencia, p.periodo)}
          </span>
        );
      })}
    </div>
  );
}
