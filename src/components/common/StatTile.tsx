import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Ficha con un indicador (Inicio y Planes Operativos). */
export function StatTile({ icon: Icon, label, value, hint, tone = 'default' }: {
  icon: React.ElementType; label: string; value: string | number; hint?: string;
  tone?: 'default' | 'warning' | 'critical' | 'good';
}) {
  const tones = {
    default: 'bg-primary/10 text-primary',
    good: 'bg-primary/10 text-primary',
    warning: 'bg-secondary/15 text-secondary',
    critical: 'bg-destructive/10 text-destructive',
  };
  return (
    <Card>
      <CardContent className="flex items-center gap-4 pt-6">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold tabular-nums leading-none">{value}</p>
          <p className="mt-1 text-sm text-muted-foreground">{label}</p>
          {hint && <p className="text-xs text-muted-foreground/80">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
