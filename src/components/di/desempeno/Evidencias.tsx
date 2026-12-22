// Evidencias de un compromiso: las aportan colaborador y jefe durante el seguimiento.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { agregarEvidenciaDesempeno, deleteEvidenciaDesempeno } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { fechaHora } from '@/lib/desempeno';
import type { EvaluacionCompleta } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Enlace } from './comunes';

export function Evidencias({ e, compromisoId, editable, onCambio }: {
  e: EvaluacionCompleta; compromisoId: string; editable: boolean; onCambio: () => void;
}) {
  const { profile } = useAuth();
  const [form, setForm] = useState<{ descripcion: string; enlace: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lista = e.evidencias.filter(v => v.compromiso_id === compromisoId);

  const ejecutar = async (accion: () => Promise<void>) => {
    setOcupado(true);
    try {
      await accion();
      setForm(null);
      onCambio();
    } catch (err) {
      toast.error('No se pudo guardar', { description: (err as Error).message });
    } finally {
      setOcupado(false);
    }
  };
  const agregar = () => {
    if (!form) return;
    const enlace = form.enlace.trim();
    if (!form.descripcion.trim()) { toast.error('Describe la evidencia'); return; }
    if (enlace && !/^https?:\/\//i.test(enlace)) { toast.error('El enlace debe empezar por http:// o https://'); return; }
    void ejecutar(() => agregarEvidenciaDesempeno({
      evaluacion_id: e.id, compromiso_id: compromisoId, descripcion: form.descripcion.trim(), enlace: enlace || null,
    }));
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Evidencias</p>
      {lista.length === 0 && !form && <p className="text-sm text-muted-foreground">Sin evidencias.</p>}
      {lista.length > 0 && (
        <ul className="space-y-1.5">
          {lista.map(v => (
            <li key={v.id} className="flex items-start justify-between gap-2 text-sm">
              <div className="min-w-0">
                <p className="break-words">{v.descripcion} {v.enlace && <Enlace href={v.enlace} />}</p>
                <p className="text-xs text-muted-foreground">{v.autor_nombre} · {fechaHora(v.created_at)}</p>
              </div>
              {editable && v.created_by === profile?.id && v.etapa === e.etapa && (
                <button type="button" aria-label={`Eliminar evidencia ${v.descripcion}`} disabled={ocupado} className="shrink-0 p-1 text-destructive"
                  onClick={() => { if (confirm('¿Eliminar esta evidencia?')) void ejecutar(() => deleteEvidenciaDesempeno(v.id)); }}>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (form ? (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
          <Input aria-label="Descripción de la evidencia" placeholder="Qué demuestra" value={form.descripcion}
            onChange={ev => setForm({ ...form, descripcion: ev.target.value })} />
          <Input aria-label="Enlace de la evidencia" placeholder="Enlace de Drive (opcional)" value={form.enlace}
            onChange={ev => setForm({ ...form, enlace: ev.target.value })} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button size="sm" onClick={agregar} disabled={ocupado}>Agregar</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="ghost" className="-ml-2 text-primary" onClick={() => setForm({ descripcion: '', enlace: '' })}>
          <Plus className="mr-1 h-4 w-4" /> Agregar evidencia
        </Button>
      ))}
    </div>
  );
}
