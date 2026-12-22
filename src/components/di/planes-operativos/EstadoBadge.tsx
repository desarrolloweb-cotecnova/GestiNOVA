import { cn } from '@/lib/utils';
import { ESTADOS, pct, type EstadoOperativo } from '@/lib/planesOperativos';

export function EstadoBadge({ estado }: { estado: EstadoOperativo }) {
  const { etiqueta, clase } = ESTADOS[estado];
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', clase)}>
      {etiqueta}
    </span>
  );
}

/** Barra de ejecución con una marca en el % esperado. */
export function BarraAvance({ ejecutado, esperado }: { ejecutado: number; esperado: number }) {
  return (
    <div className="min-w-32 space-y-1.5">
      <p className="whitespace-nowrap text-sm tabular-nums">
        <span className="font-semibold">{pct(ejecutado)}</span>
        <span className="text-xs text-muted-foreground"> de {pct(esperado)} esperado</span>
      </p>
      <div className="relative h-2 rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ejecutado)}%` }} />
        <div className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground/70"
          style={{ left: `calc(${Math.min(100, esperado)}% - 1px)` }} />
      </div>
    </div>
  );
}
