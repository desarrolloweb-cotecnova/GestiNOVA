import { SEMAFOROS, periodoCorto, etiquetaPeriodo, semaforo, type PeriodoIndicador } from '@/lib/indicadores';
import { pct } from '@/lib/planesOperativos';
import type { Indicador } from '@/types/types';
import { cn } from '@/lib/utils';

export function SemaforoBadge({ cumplimiento }: { cumplimiento: number | null }) {
  if (cumplimiento === null) {
    return <span className="inline-block whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">No aplica</span>;
  }
  const { etiqueta, clase } = SEMAFOROS[semaforo(cumplimiento)];
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', clase)}>
      {etiqueta} · {pct(cumplimiento)}
    </span>
  );
}

/** Los periodos del año con el color de su cumplimiento. Con `onElegir`, cada uno abre su registro. */
export function PeriodosAño({ indicador, periodos, onElegir }: {
  indicador: Indicador; periodos: PeriodoIndicador[]; onElegir?: (p: PeriodoIndicador) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {periodos.map(p => {
        const c = p.medicion?.cumplimiento;
        const estado = p.medicion ? (c == null ? 'no aplica' : `${SEMAFOROS[semaforo(c)].etiqueta}, ${pct(c)}`)
          : p.pendiente ? 'sin registrar' : p.iniciado && !p.cerrado && indicador.activo ? 'en curso' : p.cerrado || !indicador.activo ? 'sin datos' : 'por comenzar';
        const texto = `${etiquetaPeriodo(indicador.frecuencia, p.año, p.periodo)}: ${estado}`;
        const clase = cn('flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs font-semibold',
          c != null ? SEMAFOROS[semaforo(c)].punto
            : p.pendiente ? 'text-secondary ring-1 ring-inset ring-secondary' : 'bg-muted text-muted-foreground',
          c === null && 'line-through');
        const corto = periodoCorto(indicador.frecuencia, p.periodo);
        const registrable = onElegir && p.iniciado && !p.cerrado && (indicador.activo || !!p.medicion);
        return registrable ? (
          <button key={p.periodo} type="button" title={`${texto}. Clic para ${p.medicion ? 'ver o editar' : 'registrar'}`}
            aria-label={`${p.medicion ? 'Editar' : 'Registrar'} ${texto}`} onClick={() => onElegir(p)}
            className={cn(clase, 'transition hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              !p.medicion && 'hover:bg-secondary/15')}>
            {corto}
          </button>
        ) : <span key={p.periodo} title={texto} aria-label={texto} role="img" className={clase}>{corto}</span>;
      })}
    </div>
  );
}
