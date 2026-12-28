// Evolución del resultado frente a la meta de cada periodo.
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FRECUENCIAS, conUnidad, etiquetaPeriodo, num } from '@/lib/indicadores';
import type { Indicador } from '@/types/types';

export function GraficaIndicador({ indicador }: { indicador: Indicador }) {
  const { mediciones, frecuencia, unidad } = indicador;
  const { n } = FRECUENCIAS[frecuencia];
  const primera = mediciones[0];
  const ultima = mediciones[mediciones.length - 1];
  // Serie continua: un periodo sin registrar o que no aplica se ve como un hueco, no se une.
  const datos: { periodo: string; Resultado: number | null; Meta: number | null }[] = [];
  for (let k = primera.año * n + primera.periodo - 1; k <= ultima.año * n + ultima.periodo - 1; k++) {
    const año = Math.floor(k / n);
    const periodo = (k % n) + 1;
    const m = mediciones.find(x => x.año === año && x.periodo === periodo);
    datos.push({ periodo: etiquetaPeriodo(frecuencia, año, periodo), Resultado: m && m.resultado !== null ? Number(m.resultado) : null, Meta: m ? Number(m.meta) : null });
  }
  return (
    <div>
      <div className="mb-3 flex gap-5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 bg-primary" /> Resultado</span>
        <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-muted-foreground" /> Meta</span>
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={datos} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="periodo" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(var(--muted-foreground))" padding={{ left: 24, right: 24 }} />
          <YAxis tickLine={false} axisLine={false} fontSize={12} width={56} stroke="hsl(var(--muted-foreground))" tickFormatter={num} />
          <Tooltip formatter={(v: number) => conUnidad(v, unidad)}
            contentStyle={{ borderRadius: 8, borderColor: 'hsl(var(--border))', background: 'hsl(var(--popover))', fontSize: 12 }}
            itemStyle={{ color: 'hsl(var(--popover-foreground))' }} />
          <Line dataKey="Meta" stroke="hsl(var(--muted-foreground))" strokeWidth={2} strokeDasharray="5 5" dot={datos.length === 1} isAnimationActive={false} />
          <Line dataKey="Resultado" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4, fill: 'hsl(var(--primary))' }} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
