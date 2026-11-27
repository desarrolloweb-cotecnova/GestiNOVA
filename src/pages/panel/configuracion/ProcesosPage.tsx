// Estructura organizacional — Eje → Macroproceso → Proceso (Rector y Admin General)
// Antes esta lista estaba escrita a mano en dos pantallas; ahora vive en la
// tabla `procesos` y alimenta perfiles, planes de acción, mapa y reportes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createProceso, deleteProceso, getProcesosCatalogo, updateProceso } from '@/db/api';
import type { Proceso } from '@/types/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const EJES = ['Estratégico', 'Misional', 'Apoyo'] as const;

type Form = Omit<Proceso, 'id' | 'created_at'>;
const VACIO: Form = { eje: 'Estratégico', macroproceso: '', nombre: '', orden: 0, activo: true };

export default function ProcesosPage() {
  const [procesos, setProcesos] = useState<Proceso[]>([]);
  const [loading, setLoading] = useState(true);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      setProcesos(await getProcesosCatalogo(false));
    } catch (e) {
      toast.error('No se pudo cargar la estructura', { description: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const agrupado = useMemo(() => {
    const g: Record<string, Record<string, Proceso[]>> = {};
    procesos.forEach(p => {
      ((g[p.eje] ??= {})[p.macroproceso] ??= []).push(p);
    });
    return g;
  }, [procesos]);

  const macrosExistentes = useMemo(
    () => Array.from(new Set(procesos.filter(p => p.eje === form?.eje).map(p => p.macroproceso))),
    [procesos, form?.eje],
  );

  const guardar = async () => {
    if (!form) return;
    if (!form.macroproceso.trim() || !form.nombre.trim()) {
      toast.error('Complete el macroproceso y el nombre del proceso');
      return;
    }
    setGuardando(true);
    try {
      const datos = { ...form, macroproceso: form.macroproceso.trim(), nombre: form.nombre.trim() };
      if (editId) await updateProceso(editId, datos);
      else await createProceso(datos);
      toast.success(editId ? 'Proceso actualizado' : 'Proceso creado');
      setForm(null);
      await cargar();
    } catch (e) {
      const msg = (e as { code?: string; message: string });
      toast.error('No se pudo guardar', {
        description: msg.code === '23505' ? 'Ya existe un proceso con ese nombre.' : msg.message,
      });
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (p: Proceso) => {
    if (!confirm(`¿Eliminar el proceso "${p.nombre}"? Si tiene planes de acción no se podrá eliminar; en ese caso desactívalo.`)) return;
    try {
      await deleteProceso(p.id);
      toast.success('Proceso eliminado');
      await cargar();
    } catch (e) {
      const msg = e as { code?: string; message: string };
      toast.error('No se pudo eliminar', {
        description: msg.code === '23503' ? 'El proceso tiene planes de acción. Desactívalo en lugar de eliminarlo.' : msg.message,
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground text-pretty">
          Mapa de procesos institucional. Se usa para asignar el proceso de cada persona y para crear los planes de acción.
        </p>
        <Button onClick={() => { setEditId(null); setForm({ ...VACIO, orden: (procesos.at(-1)?.orden ?? 0) + 1 }); }}>
          <Plus className="mr-2 h-4 w-4" /> Nuevo proceso
        </Button>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-40 w-full" />)}</div>
      ) : (
        EJES.filter(eje => agrupado[eje]).map(eje => (
          <Card key={eje}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Eje {eje}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {Object.entries(agrupado[eje]).map(([macro, lista]) => (
                <div key={macro}>
                  <p className="mb-1.5 text-sm font-semibold text-primary">{macro}</p>
                  <ul className="divide-y rounded-lg border">
                    {lista.map(p => (
                      <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                        <span className="min-w-0 flex-1 truncate text-sm">{p.nombre}</span>
                        {!p.activo && <Badge variant="outline">Inactivo</Badge>}
                        <Button size="icon" variant="ghost" aria-label="Editar"
                          onClick={() => { setEditId(p.id); setForm({ eje: p.eje, macroproceso: p.macroproceso, nombre: p.nombre, orden: p.orden, activo: p.activo }); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Eliminar" className="text-destructive hover:text-destructive" onClick={() => eliminar(p)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        ))
      )}

      <Dialog open={!!form} onOpenChange={o => { if (!o) setForm(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editId ? 'Editar proceso' : 'Nuevo proceso'}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Eje</Label>
                <Select value={form.eje} onValueChange={v => setForm({ ...form, eje: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{EJES.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Macroproceso</Label>
                <Input list="macros" value={form.macroproceso} onChange={e => setForm({ ...form, macroproceso: e.target.value })}
                  placeholder="Ej.: Gestión de TIC (GT)" />
                <datalist id="macros">{macrosExistentes.map(m => <option key={m} value={m} />)}</datalist>
              </div>
              <div className="space-y-2">
                <Label>Proceso</Label>
                <Input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Ej.: A-GT - Gestión de TIC" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Orden</Label>
                  <Input type="number" value={form.orden} onChange={e => setForm({ ...form, orden: Number(e.target.value) || 0 })} />
                </div>
                <div className="flex items-end gap-3 pb-2">
                  <Switch id="p-activo" checked={form.activo} onCheckedChange={v => setForm({ ...form, activo: v })} />
                  <Label htmlFor="p-activo">Activo</Label>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
