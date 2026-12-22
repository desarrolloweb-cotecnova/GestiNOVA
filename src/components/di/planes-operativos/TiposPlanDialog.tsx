// Tipos de plan operativo (Rector y Admin General). Agregar una fuente nueva es
// crear un tipo: el formato del plan es el mismo.
import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteTipoPlanOperativo, getTiposPlanOperativo, saveTipoPlanOperativo, type TipoPlanOperativoInput,
} from '@/db/api';
import type { TipoPlanOperativo } from '@/types/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const VACIO: TipoPlanOperativoInput = {
  nombre: '', etiqueta_origen: 'Origen', etiqueta_detalle: 'Detalle', clasificaciones: [], activo: true,
};

export function TiposPlanDialog({ onClose }: { onClose: () => void }) {
  const [tipos, setTipos] = useState<TipoPlanOperativo[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<TipoPlanOperativoInput | null>(null);
  const [opciones, setOpciones] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setTipos(await getTiposPlanOperativo());
    } catch (e) {
      toast.error('No se pudieron cargar los tipos', { description: (e as Error).message });
    }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrir = (t: TipoPlanOperativo | null) => {
    setEditId(t?.id ?? null);
    setForm(t
      ? {
        nombre: t.nombre, etiqueta_origen: t.etiqueta_origen, etiqueta_detalle: t.etiqueta_detalle,
        clasificaciones: t.clasificaciones, activo: t.activo,
      }
      : VACIO);
    setOpciones(t?.clasificaciones.join('\n') ?? '');
  };

  const guardar = async () => {
    if (!form) return;
    if (!form.nombre.trim() || !form.etiqueta_origen.trim() || !form.etiqueta_detalle.trim()) {
      toast.error('Completa el nombre y los dos títulos');
      return;
    }
    setGuardando(true);
    try {
      await saveTipoPlanOperativo(editId, {
        nombre: form.nombre.trim(),
        etiqueta_origen: form.etiqueta_origen.trim(),
        etiqueta_detalle: form.etiqueta_detalle.trim(),
        clasificaciones: Array.from(new Set(opciones.split('\n').map(o => o.trim()).filter(Boolean))),
        activo: form.activo,
      });
      toast.success('Tipo de plan guardado');
      setForm(null);
      await cargar();
    } catch (e) {
      const err = e as { code?: string; message: string };
      toast.error('No se pudo guardar', {
        description: err.code === '23505' ? 'Ya existe un tipo con ese nombre.' : err.message,
      });
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (t: TipoPlanOperativo) => {
    if (!confirm(`¿Eliminar el tipo "${t.nombre}"?`)) return;
    try {
      await deleteTipoPlanOperativo(t.id);
      toast.success('Tipo eliminado');
      await cargar();
    } catch (e) {
      const err = e as { code?: string; message: string };
      toast.error('No se pudo eliminar', {
        description: err.code === '23503' ? 'Ya hay planes de este tipo. Desactívalo en lugar de eliminarlo.' : err.message,
      });
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{!form ? 'Tipos de plan operativo' : editId ? 'Editar tipo' : 'Nuevo tipo'}</DialogTitle>
          <DialogDescription>
            Todos usan el mismo formato; el tipo solo cambia los títulos de dos campos y sus opciones.
          </DialogDescription>
        </DialogHeader>
        {!form ? (
          <>
            <ul className="divide-y rounded-lg border">
              {tipos.map(t => (
                <li key={t.id} className="flex items-center gap-1 px-3 py-2">
                  <span className="min-w-0 flex-1 text-sm">{t.nombre}</span>
                  {!t.activo && <Badge variant="outline">Inactivo</Badge>}
                  <Button size="icon" variant="ghost" aria-label={`Editar ${t.nombre}`} onClick={() => abrir(t)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Eliminar ${t.nombre}`}
                    className="text-destructive hover:text-destructive" onClick={() => eliminar(t)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button onClick={() => abrir(null)}><Plus className="mr-2 h-4 w-4" /> Nuevo tipo</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="tp-nombre">Nombre</Label>
                <Input id="tp-nombre" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Ej.: Plan de Mejoramiento" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tp-origen">¿Cómo se llama lo que origina cada tarea?</Label>
                <Input id="tp-origen" value={form.etiqueta_origen} onChange={e => setForm({ ...form, etiqueta_origen: e.target.value })}
                  placeholder="Ej.: Riesgo" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tp-detalle">¿Qué contexto se pide?</Label>
                <Input id="tp-detalle" value={form.etiqueta_detalle} onChange={e => setForm({ ...form, etiqueta_detalle: e.target.value })}
                  placeholder="Ej.: Controles a intervenir" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tp-opciones">Opciones de clasificación (opcional, una por línea)</Label>
                <Textarea id="tp-opciones" rows={3} value={opciones} onChange={e => setOpciones(e.target.value)} />
              </div>
              <div className="flex items-center gap-3">
                <Switch id="tp-activo" checked={form.activo} onCheckedChange={v => setForm({ ...form, activo: v })} />
                <Label htmlFor="tp-activo">Disponible para planes nuevos</Label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setForm(null)}>Volver</Button>
              <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
