// Crear o editar los datos generales de un plan operativo.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  getActiveProfiles, getProcesosCatalogo, getTiposPlanOperativo, savePlanOperativo, type PlanOperativoInput,
} from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import type { PlanOperativo, Proceso, Profile, TipoPlanOperativo } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export function PlanFormDialog({ plan, añoInicial, onClose, onSaved }: {
  /** null = plan nuevo. */
  plan: PlanOperativo | null;
  añoInicial: number;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { profile, isPlanner } = useAuth();
  const [tipos, setTipos] = useState<TipoPlanOperativo[]>([]);
  const [procesos, setProcesos] = useState<Proceso[]>([]);
  const [personas, setPersonas] = useState<Profile[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState<PlanOperativoInput>(plan
    ? {
      tipo_id: plan.tipo_id, proceso_id: plan.proceso_id, nombre: plan.nombre,
      objetivo: plan.objetivo, año: plan.año, responsable_id: plan.responsable_id,
    }
    : {
      tipo_id: '', proceso_id: profile?.proceso_id ?? '', nombre: '',
      objetivo: null, año: añoInicial, responsable_id: profile?.id ?? null,
    });

  useEffect(() => {
    Promise.all([getTiposPlanOperativo(), getProcesosCatalogo(false), getActiveProfiles()])
      .then(([t, p, u]) => {
        // Lo inactivo no se ofrece, salvo que el plan ya lo use.
        setTipos(t.filter(x => x.activo || x.id === plan?.tipo_id));
        setProcesos(p.filter(x => x.activo || x.id === plan?.proceso_id));
        setPersonas(u);
      })
      .catch(e => toast.error('No se pudieron cargar las listas', { description: (e as Error).message }));
  }, [plan]);

  const elegirTipo = (tipo_id: string) => {
    // Propone el nombre del tipo mientras la persona no haya escrito otro.
    const sinEditar = !form.nombre.trim() || tipos.some(t => t.nombre === form.nombre);
    setForm({ ...form, tipo_id, nombre: sinEditar ? tipos.find(t => t.id === tipo_id)?.nombre ?? '' : form.nombre });
  };

  const guardar = async () => {
    if (!form.tipo_id || !form.nombre.trim() || !form.proceso_id || !form.responsable_id) {
      toast.error('Completa el tipo, el nombre, el proceso y el responsable');
      return;
    }
    if (!Number.isInteger(form.año) || form.año < 2020 || form.año > 2100) {
      toast.error('Escribe un periodo válido, por ejemplo 2027');
      return;
    }
    setGuardando(true);
    try {
      const id = await savePlanOperativo(plan?.id ?? null, {
        ...form, nombre: form.nombre.trim(), objetivo: form.objetivo?.trim() || null,
      });
      toast.success(plan ? 'Plan operativo actualizado' : 'Plan operativo creado');
      onSaved(id);
    } catch (e) {
      toast.error('No se pudo guardar el plan', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{plan ? 'Editar plan operativo' : 'Crear plan operativo'}</DialogTitle>
          <DialogDescription>Datos generales. Las tareas se agregan dentro del plan.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="po-tipo">Tipo de plan</Label>
            <Select value={form.tipo_id} onValueChange={elegirTipo}>
              <SelectTrigger id="po-tipo"><SelectValue placeholder="Elige la fuente del plan" /></SelectTrigger>
              <SelectContent>{tipos.map(t => <SelectItem key={t.id} value={t.id}>{t.nombre}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="po-nombre">Nombre</Label>
            <Input id="po-nombre" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="po-proceso">Proceso</Label>
              <Select value={form.proceso_id} onValueChange={v => setForm({ ...form, proceso_id: v })} disabled={!isPlanner}>
                <SelectTrigger id="po-proceso"><SelectValue placeholder="Elige el proceso" /></SelectTrigger>
                <SelectContent>{procesos.map(p => <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="po-año">Periodo</Label>
              <Input id="po-año" type="number" value={form.año || ''} onChange={e => setForm({ ...form, año: Number(e.target.value) })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="po-responsable">Responsable del plan</Label>
            <Select value={form.responsable_id ?? ''} onValueChange={v => setForm({ ...form, responsable_id: v })}>
              <SelectTrigger id="po-responsable"><SelectValue placeholder="Elige a la persona responsable" /></SelectTrigger>
              <SelectContent>{personas.map(p => <SelectItem key={p.id} value={p.id}>{p.nombre_completo}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="po-objetivo">Objetivo (opcional)</Label>
            <Textarea id="po-objetivo" rows={2} value={form.objetivo ?? ''} onChange={e => setForm({ ...form, objetivo: e.target.value })} />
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
