// Con qué se mide la ejecución de una actividad: sus tareas o un plan operativo
// del mismo proceso y año. La regla vive en la base de datos (00013).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { vincularPlanOperativo, type PlanParaMedir } from '@/db/api';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TAREAS = 'tareas';

interface Props {
  actividad: { id: string; plan_operativo: { id: string; nombre: string } | null };
  planes: PlanParaMedir[];
  /** Tareas de la propia actividad: dejan de contar si se elige un plan. */
  tareasPropias: number;
  editable: boolean;
  onCambio: () => Promise<void>;
}

export function FuenteEjecucion({ actividad, planes, tareasPropias, editable, onCambio }: Props) {
  const [guardando, setGuardando] = useState(false);
  const plan = actividad.plan_operativo;
  const id = `fuente-${actividad.id}`;

  const cambiar = async (valor: string) => {
    const planId = valor === TAREAS ? null : valor;
    if (planId && !plan && tareasPropias > 0 && !confirm(
      `Esta actividad tiene ${tareasPropias} ${tareasPropias === 1 ? 'tarea' : 'tareas'} y sus avances dejarán de contar: la ejecución será la del plan operativo. No se borra nada y puedes volver a «Sus tareas» cuando quieras. ¿Continuar?`,
    )) return;
    setGuardando(true);
    try {
      await vincularPlanOperativo(actividad.id, planId);
      await onCambio();
      toast.success(planId ? 'La actividad ahora se mide con el plan operativo' : 'La actividad ahora se mide con sus tareas');
    } catch (e) {
      toast.error('No se pudo cambiar', { description: (e as Error).message });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 text-sm">
      <Label htmlFor={id} className="text-sm font-semibold">La ejecución se mide con</Label>
      {editable ? (
        <Select value={plan?.id ?? TAREAS} onValueChange={v => void cambiar(v)} disabled={guardando}>
          <SelectTrigger id={id} className="h-9 w-full sm:w-80"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TAREAS}>Sus tareas</SelectItem>
            {/* El plan vinculado aparece aunque la lista no haya cargado */}
            {plan && !planes.some(p => p.id === plan.id) && <SelectItem value={plan.id}>Plan operativo: {plan.nombre}</SelectItem>}
            {planes.map(p => <SelectItem key={p.id} value={p.id}>Plan operativo: {p.nombre}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : <span id={id}>{plan ? `Plan operativo: ${plan.nombre}` : 'Sus tareas'}</span>}
      {plan ? (
        <Button asChild variant="outline" size="sm">
          <Link to={`/panel/planes-operativos/${plan.id}`}><ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Abrir plan</Link>
        </Button>
      ) : editable && planes.length === 0 && (
        <span className="text-xs text-muted-foreground">
          Para usar un plan operativo, <Link to="/panel/planes-operativos" className="text-primary underline">créalo primero</Link> para este proceso y año.
        </span>
      )}
    </div>
  );
}
