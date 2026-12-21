import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { MESES } from '@/lib/meses';

/** Meses del año en que se espera ejecución. Lo usan planes de acción y operativos. */
export function SelectorMeses({ value, onChange, año }: {
  value: number[]; onChange: (meses: number[]) => void; año?: number;
}) {
  const id = useId();
  const todos = value.length === 12;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label id={id}>Meses de ejecución{año ? ` en ${año}` : ''}</Label>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(todos ? [] : MESES.map((_, i) => i + 1))}>
          {todos ? 'Quitar todos' : 'Todo el año'}
        </Button>
      </div>
      <div role="group" aria-labelledby={id} className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
        {MESES.map((nombre, i) => {
          const m = i + 1;
          const activo = value.includes(m);
          return (
            <button key={nombre} type="button" aria-pressed={activo}
              onClick={() => onChange(activo ? value.filter(x => x !== m) : [...value, m].sort((a, b) => a - b))}
              className={cn('rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                activo ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}>
              {nombre}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        El porcentaje esperado se reparte por igual entre los meses marcados.
      </p>
    </div>
  );
}
