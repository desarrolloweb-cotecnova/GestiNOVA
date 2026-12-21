// Avance de una tarea en un mes: cuánto, qué se hizo y la evidencia.
import { useState } from 'react';
import { toast } from 'sonner';
import { saveAvanceOperativo } from '@/db/api';
import type { TareaOperativa } from '@/types/types';
import { MESES, esperado, pct } from '@/lib/planesOperativos';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function AvanceOperativoDialog({ tarea, mes, onClose, onSaved }: {
  tarea: TareaOperativa; mes: number; onClose: () => void; onSaved: () => void;
}) {
  const actual = tarea.avances.find(a => a.mes === mes);
  const [porcentaje, setPorcentaje] = useState(actual ? String(actual.porcentaje) : '');
  const [descripcion, setDescripcion] = useState(actual?.descripcion ?? '');
  const [evidencia, setEvidencia] = useState(actual?.evidencia ?? '');
  const [observaciones, setObservaciones] = useState(actual?.observaciones ?? '');
  const [guardando, setGuardando] = useState(false);

  const nombreMes = MESES[mes - 1].toLowerCase();
  const otros = tarea.avances.filter(a => a.mes !== mes).reduce((s, a) => s + Number(a.porcentaje), 0);
  const disponible = Math.max(0, Math.round((100 - otros) * 100) / 100);
  const programado = tarea.meses.includes(mes) ? esperado(tarea.meses, mes) - esperado(tarea.meses, mes - 1) : 0;
  const total = otros + (Number(porcentaje) || 0);

  const guardar = async () => {
    const valor = Number(porcentaje);
    if (porcentaje.trim() === '' || !Number.isFinite(valor) || valor < 0) {
      toast.error('Escribe el porcentaje ejecutado en el mes (0 si no hubo avance)');
      return;
    }
    if (valor > disponible) {
      toast.error(`El máximo para este mes es ${pct(disponible)}: los demás meses ya suman ${pct(otros)}`);
      return;
    }
    if (!descripcion.trim()) { toast.error('Describe qué se hizo en el mes'); return; }
    const enlace = evidencia.trim();
    if (enlace && !/^https?:\/\//i.test(enlace)) {
      toast.error('La evidencia debe ser un enlace que empiece por https://');
      return;
    }
    setGuardando(true);
    try {
      await saveAvanceOperativo(actual?.id ?? null, {
        tarea_id: tarea.id, mes, porcentaje: valor, descripcion: descripcion.trim(),
        evidencia: enlace || null, observaciones: observaciones.trim() || null,
      });
      toast.success(`Avance de ${nombreMes} guardado`);
      onSaved();
    } catch (e) {
      toast.error('No se pudo guardar el avance', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Avance de {nombreMes}</DialogTitle>
          <DialogDescription>{tarea.descripcion} · Meta: {tarea.meta}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ao-porcentaje">¿Cuánto se ejecutó este mes? (%)</Label>
            <Input id="ao-porcentaje" type="number" min={0} max={disponible} step="any" className="w-32"
              value={porcentaje} onChange={e => setPorcentaje(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {programado > 0 ? `Programado para ${nombreMes}: ${pct(programado)}. ` : `${MESES[mes - 1]} no estaba programado. `}
              Con este avance, la tarea queda en <span className="font-semibold text-foreground">{pct(total)}</span>.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ao-descripcion">¿Qué se hizo?</Label>
            <Textarea id="ao-descripcion" rows={3} value={descripcion} onChange={e => setDescripcion(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ao-evidencia">Enlace de la evidencia (opcional)</Label>
            <Input id="ao-evidencia" type="url" value={evidencia} onChange={e => setEvidencia(e.target.value)} placeholder="https://" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ao-observaciones">Observaciones o justificación del atraso (opcional)</Label>
            <Textarea id="ao-observaciones" rows={2} value={observaciones} onChange={e => setObservaciones(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar avance'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
