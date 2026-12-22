// Piezas compartidas por las tres actas de la Evaluación de Desempeño.
import type { ReactNode } from 'react';
import { NIVELES } from '@/lib/desempeno';
import { cn } from '@/lib/utils';
import type { CompromisoDesempeno, KpiDesempeno, NivelDesempeno } from '@/types/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/dateUtils';
import { ExternalLink } from 'lucide-react';

export function NivelBadge({ nivel }: { nivel: NivelDesempeno }) {
  const { etiqueta, clase } = NIVELES[nivel];
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', clase)}>{etiqueta}</span>;
}

export function Seccion({ titulo, descripcion, accion, children }: {
  titulo: string; descripcion?: ReactNode; accion?: ReactNode; children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-4">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-base">{titulo}</CardTitle>
          {descripcion && <CardDescription className="text-pretty">{descripcion}</CardDescription>}
        </div>
        {accion}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

export function DatosCompromiso({ c }: { c: CompromisoDesempeno }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p className="break-words font-medium">{c.descripcion} <Badge variant="secondary" className="ml-1 tabular-nums">{c.peso} %</Badge></p>
      <p className="break-words"><span className="text-muted-foreground">Meta:</span> {c.meta}</p>
      <p className="break-words"><span className="text-muted-foreground">Evidencia esperada:</span> {c.evidencia_esperada}</p>
      {c.fecha_limite && <p><span className="text-muted-foreground">Plazo:</span> {formatDate(c.fecha_limite)}</p>}
    </div>
  );
}

export function DatosKpi({ k }: { k: KpiDesempeno }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p className="break-words font-medium">{k.nombre} <Badge variant="secondary" className="ml-1 tabular-nums">{k.peso} %</Badge></p>
      <p className="break-words"><span className="text-muted-foreground">Fórmula:</span> {k.formula}</p>
      <p>
        <span className="text-muted-foreground">Meta:</span> {k.sentido === 'mayor' ? 'mínimo' : 'máximo'}{' '}
        {Number(k.meta).toLocaleString('es-CO')} {k.unidad}
      </p>
    </div>
  );
}

/** Texto del acta: editable mientras está abierta; si no, solo lectura. */
export function CampoTexto({ id, label, valor, editable, onChange, ayuda, filas = 3 }: {
  id: string; label: string; valor: string | null; editable: boolean;
  onChange: (v: string) => void; ayuda?: string; filas?: number;
}) {
  if (!editable) {
    return (
      <div className="space-y-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{valor?.trim() || 'Sin registrar'}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={filas} value={valor ?? ''} onChange={e => onChange(e.target.value)} />
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

/** Número editable o en lectura. `max` = 100 para porcentajes. */
export function CampoNumero({ id, label, valor, editable, onChange, sufijo, max }: {
  id: string; label: string; valor: number | null; editable: boolean;
  onChange: (v: number | null) => void; sufijo: string; max?: number;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={editable ? id : undefined} className="text-xs text-muted-foreground">{label}</Label>
      {editable ? (
        <div className="flex items-center gap-1.5">
          <Input id={id} type="number" inputMode="decimal" min={0} max={max} step="any" className="w-24 tabular-nums"
            value={valor ?? ''} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} />
          <span className="text-sm text-muted-foreground">{sufijo}</span>
        </div>
      ) : (
        <p className="text-sm font-semibold tabular-nums">
          {valor == null ? '—' : `${Number(valor).toLocaleString('es-CO')} ${sufijo}`}
        </p>
      )}
    </div>
  );
}

export function Enlace({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
      Abrir <ExternalLink className="h-3 w-3" />
    </a>
  );
}
