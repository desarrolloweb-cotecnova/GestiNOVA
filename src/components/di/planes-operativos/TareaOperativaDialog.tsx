// Crear o editar una tarea del plan. Los títulos de origen y detalle, y si hay
// clasificación, dependen del tipo de plan; lo demás es igual para todos.
import { useState } from 'react';
import { toast } from 'sonner';
import { saveTareaOperativa, type TareaOperativaInput } from '@/db/api';
import type { PlanOperativo, Profile, TareaOperativa } from '@/types/types';
import { MESES } from '@/lib/planesOperativos';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SelectorPersonas } from './SelectorPersonas';

const TODOS = MESES.map((_, i) => i + 1);

export function TareaOperativaDialog({ plan, tarea, personas, onClose, onSaved }: {
  plan: PlanOperativo;
  /** null = tarea nueva. */
  tarea: TareaOperativa | null;
  personas: Profile[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { tipo } = plan;
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState<TareaOperativaInput>({
    plan_id: plan.id,
    origen: tarea?.origen ?? '',
    clasificacion: tarea?.clasificacion ?? null,
    detalle: tarea?.detalle ?? '',
    descripcion: tarea?.descripcion ?? '',
    meta: tarea?.meta ?? '',
    indicador: tarea?.indicador ?? '',
    recursos: tarea?.recursos ?? '',
    responsables_ids: tarea?.responsables_ids ?? [],
    meses: tarea?.meses ?? [],
  });
  // Conserva una clasificación que ya no esté entre las opciones del tipo.
  const clasificaciones = Array.from(new Set([...tipo.clasificaciones, ...(tarea?.clasificacion ? [tarea.clasificacion] : [])]));

  const alternarMes = (m: number) =>
    setForm({ ...form, meses: form.meses.includes(m) ? form.meses.filter(x => x !== m) : [...form.meses, m] });

  const guardar = async () => {
    if (!form.origen.trim() || !form.descripcion.trim() || !form.meta.trim()) {
      toast.error(`Completa ${tipo.etiqueta_origen.toLowerCase()}, tarea y meta`);
      return;
    }
    if (form.responsables_ids.length === 0) { toast.error('Elige al menos un responsable'); return; }
    if (form.meses.length === 0) { toast.error('Marca al menos un mes de ejecución'); return; }
    setGuardando(true);
    try {
      await saveTareaOperativa(tarea?.id ?? null, {
        ...form,
        origen: form.origen.trim(),
        descripcion: form.descripcion.trim(),
        meta: form.meta.trim(),
        detalle: form.detalle?.trim() || null,
        indicador: form.indicador?.trim() || null,
        recursos: form.recursos?.trim() || null,
      });
      toast.success(tarea ? 'Tarea actualizada' : 'Tarea agregada');
      onSaved();
    } catch (e) {
      toast.error('No se pudo guardar la tarea', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tarea ? 'Editar tarea' : 'Agregar tarea'}</DialogTitle>
          <DialogDescription>{plan.nombre} · {plan.año}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className={cn('grid gap-4', clasificaciones.length > 0 && 'sm:grid-cols-2')}>
            <div className="space-y-2">
              <Label htmlFor="to-origen">{tipo.etiqueta_origen}</Label>
              <Input id="to-origen" value={form.origen} onChange={e => setForm({ ...form, origen: e.target.value })} />
            </div>
            {clasificaciones.length > 0 && (
              <div className="min-w-0 space-y-2">
                <Label htmlFor="to-clasificacion">Clasificación (opcional)</Label>
                <Select value={form.clasificacion ?? ''} onValueChange={v => setForm({ ...form, clasificacion: v })}>
                  <SelectTrigger id="to-clasificacion"><SelectValue placeholder="Elige una opción" /></SelectTrigger>
                  <SelectContent>{clasificaciones.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="to-detalle">{tipo.etiqueta_detalle} (opcional)</Label>
            <Textarea id="to-detalle" rows={2} value={form.detalle ?? ''} onChange={e => setForm({ ...form, detalle: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="to-descripcion">Tarea: ¿qué se va a hacer?</Label>
            <Textarea id="to-descripcion" rows={2} value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="to-meta">Meta</Label>
              <Input id="to-meta" value={form.meta} onChange={e => setForm({ ...form, meta: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="to-indicador">Indicador (opcional)</Label>
              <Input id="to-indicador" value={form.indicador ?? ''} onChange={e => setForm({ ...form, indicador: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="to-recursos">Recursos (opcional)</Label>
              <Input id="to-recursos" value={form.recursos ?? ''} onChange={e => setForm({ ...form, recursos: e.target.value })} />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label id="to-meses">Meses de ejecución en {plan.año}</Label>
              <Button type="button" variant="ghost" size="sm"
                onClick={() => setForm({ ...form, meses: form.meses.length === 12 ? [] : TODOS })}>
                {form.meses.length === 12 ? 'Quitar todos' : 'Todo el año'}
              </Button>
            </div>
            <div role="group" aria-labelledby="to-meses" className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
              {MESES.map((nombre, i) => {
                const activo = form.meses.includes(i + 1);
                return (
                  <button key={nombre} type="button" aria-pressed={activo} onClick={() => alternarMes(i + 1)}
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
          <div className="space-y-2">
            <Label>Responsables</Label>
            <SelectorPersonas personas={personas} value={form.responsables_ids}
              onChange={ids => setForm({ ...form, responsables_ids: ids })} />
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
