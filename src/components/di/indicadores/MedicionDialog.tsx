// Registrar un periodo: datos, resultado en vivo y análisis en un solo formulario.
import { useState } from 'react';
import { toast } from 'sonner';
import { saveMedicionIndicador } from '@/db/api';
import { FORMULAS, calcular, conUnidad, cumplimiento, etiquetaPeriodo, textoMeta } from '@/lib/indicadores';
import type { Indicador, MedicionIndicador } from '@/types/types';
import { SemaforoBadge } from '@/components/di/indicadores/SemaforoBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const aNumero = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function MedicionDialog({ indicador, año, periodo, medicion, puedeCambiarMeta, onClose, onSaved }: {
  indicador: Indicador; año: number; periodo: number; medicion?: MedicionIndicador;
  /** Solo quien gestiona la ficha: el responsable del dato no se ajusta la meta. */
  puedeCambiarMeta: boolean;
  onClose: () => void; onSaved: () => void;
}) {
  const [valores, setValores] = useState(indicador.variables.map((_, k) => (medicion ? String(medicion.valores[k]) : '')));
  const [meta, setMeta] = useState(String(medicion?.meta ?? indicador.meta));
  const [interpretacion, setInterpretacion] = useState(medicion?.interpretacion ?? '');
  const [observaciones, setObservaciones] = useState(medicion?.observaciones ?? '');
  const [acciones, setAcciones] = useState(medicion?.acciones ?? '');
  const [soporte, setSoporte] = useState(medicion?.soporte ?? '');
  const [guardando, setGuardando] = useState(false);

  const etiqueta = etiquetaPeriodo(indicador.frecuencia, año, periodo);
  const numeros = valores.map(aNumero);
  const completos = numeros.every(Number.isFinite);
  const resultado = calcular(indicador.formula, numeros);
  const valorMeta = aNumero(meta);

  const guardar = async () => {
    if (!completos) { toast.error('Escribe todos los datos del periodo'); return; }
    if (resultado === null) { toast.error(`«${indicador.variables[1]}» no puede ser 0: es el divisor de la fórmula`); return; }
    if (!Number.isFinite(valorMeta)) { toast.error('Escribe la meta del periodo'); return; }
    const enlace = soporte.trim();
    if (enlace && !/^https?:\/\//i.test(enlace)) { toast.error('El soporte debe ser un enlace que empiece por https://'); return; }
    setGuardando(true);
    try {
      await saveMedicionIndicador(medicion?.id ?? null, {
        indicador_id: indicador.id, año, periodo, valores: numeros, meta: valorMeta,
        interpretacion: interpretacion.trim() || null, observaciones: observaciones.trim() || null,
        acciones: acciones.trim() || null, soporte: enlace || null,
      });
      toast.success(`${etiqueta} guardado`);
      onSaved();
    } catch (e) {
      toast.error('No se pudo guardar', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar {etiqueta}</DialogTitle>
          <DialogDescription>{indicador.nombre} · {FORMULAS[indicador.formula].texto(indicador.variables)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {indicador.variables.map((v, k) => (
            <div key={v + k} className="space-y-2">
              <Label htmlFor={`me-v${k}`}>{v}</Label>
              <Input id={`me-v${k}`} type="number" step="any" className="w-48" value={valores[k]}
                onChange={e => setValores(valores.map((x, j) => (j === k ? e.target.value : x)))} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-muted px-4 py-3 text-sm" aria-live="polite">
            <span>
              Resultado: <strong className="tabular-nums">{resultado === null ? '—' : conUnidad(resultado, indicador.unidad)}</strong>
              {completos && resultado === null && <span className="text-destructive"> El divisor no puede ser 0.</span>}
            </span>
            {puedeCambiarMeta ? (
              <span className="flex items-center gap-2">
                <Label htmlFor="me-meta">Meta {indicador.sentido === 'mayor' ? 'mínima' : 'máxima'}</Label>
                <Input id="me-meta" type="number" step="any" className="h-8 w-24 bg-background" value={meta} onChange={e => setMeta(e.target.value)} />
              </span>
            ) : <span>Meta: {textoMeta(indicador.sentido, valorMeta, indicador.unidad)}</span>}
            {resultado !== null && Number.isFinite(valorMeta) && (
              <SemaforoBadge cumplimiento={cumplimiento(indicador.sentido, valorMeta, resultado)} />
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="me-interpretacion">Interpretación del resultado</Label>
            <Textarea id="me-interpretacion" rows={3} value={interpretacion} onChange={e => setInterpretacion(e.target.value)} />
            <p className="text-xs text-muted-foreground">Puedes guardar los datos ahora y escribir el análisis después.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="me-acciones">Acciones a tomar</Label>
            <Textarea id="me-acciones" rows={2} value={acciones} onChange={e => setAcciones(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="me-observaciones">Observaciones (opcional)</Label>
            <Textarea id="me-observaciones" rows={2} value={observaciones} onChange={e => setObservaciones(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="me-soporte">Enlace del soporte (opcional)</Label>
            <Input id="me-soporte" type="url" value={soporte} placeholder="https://" onChange={e => setSoporte(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
