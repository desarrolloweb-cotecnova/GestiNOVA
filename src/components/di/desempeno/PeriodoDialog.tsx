// Crear o editar un periodo de evaluación: fechas de las tres actas y pesos.
import { useState } from 'react';
import { toast } from 'sonner';
import { savePeriodoDesempeno, type PeriodoDesempenoInput } from '@/db/api';
import { getTodayInColombia } from '@/lib/dateUtils';
import type { PeriodoDesempeno } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Fechas propuestas: las del instructivo (febrero, mitad de agosto) y cierre en diciembre. */
function propuesta(): PeriodoDesempenoInput {
  const [a, mes] = getTodayInColombia().split('-').map(Number);
  const año = mes >= 11 ? a + 1 : a; // en noviembre y diciembre se prepara el año siguiente
  return {
    nombre: String(año), fecha_inicio: `${año}-02-01`, fecha_fin: `${año}-12-31`,
    limite_compromisos: `${año}-02-28`, limite_intermedia: `${año}-08-15`, limite_final: `${año}-12-15`,
    peso_compromisos: 60, peso_kpi: 20, peso_potencialidades: 20, peso_coevaluacion: 20,
  };
}

const FECHAS = [
  ['fecha_inicio', 'Inicio'], ['fecha_fin', 'Fin'], ['limite_compromisos', 'Límite: compromisos'],
  ['limite_intermedia', 'Límite: evaluación intermedia'], ['limite_final', 'Límite: evaluación final'],
] as const;
const PESOS = [['peso_compromisos', 'Compromisos'], ['peso_kpi', 'KPI'], ['peso_potencialidades', 'Potencialidades']] as const;

export function PeriodoDialog({ periodo, onClose, onSaved }: {
  periodo: PeriodoDesempeno | null; onClose: () => void; onSaved: (id: string) => void;
}) {
  const [f, setF] = useState<PeriodoDesempenoInput>(() => {
    if (!periodo) return propuesta();
    const { nombre, fecha_inicio, fecha_fin, limite_compromisos, limite_intermedia, limite_final,
      peso_compromisos, peso_kpi, peso_potencialidades, peso_coevaluacion } = periodo;
    return { nombre, fecha_inicio, fecha_fin, limite_compromisos, limite_intermedia, limite_final,
      peso_compromisos, peso_kpi, peso_potencialidades, peso_coevaluacion };
  });
  const [guardando, setGuardando] = useState(false);
  const total = f.peso_compromisos + f.peso_kpi + f.peso_potencialidades;

  const guardar = async () => {
    const error = !f.nombre.trim() || FECHAS.some(([k]) => !f[k]) ? 'Completa el nombre y todas las fechas'
      : !(f.fecha_inicio <= f.limite_compromisos && f.limite_compromisos <= f.limite_intermedia
        && f.limite_intermedia <= f.limite_final && f.fecha_inicio < f.fecha_fin) ? 'Las fechas deben ir en orden: inicio, compromisos, intermedia y final'
        : total !== 100 ? 'Los tres pesos deben sumar 100 %'
          : f.peso_compromisos < 1 ? 'Los compromisos deben tener peso'
            : f.peso_coevaluacion < 0 || f.peso_coevaluacion > 50 ? 'La autoevaluación puede pesar de 0 a 50 %' : null;
    if (error) { toast.error(error); return; }
    setGuardando(true);
    try {
      const id = await savePeriodoDesempeno(periodo?.id ?? null, { ...f, nombre: f.nombre.trim() });
      toast.success('Periodo guardado');
      onSaved(id);
    } catch (e) {
      toast.error('No se pudo guardar', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{periodo ? 'Editar periodo' : 'Crear periodo de evaluación'}</DialogTitle>
          <DialogDescription>Las fechas límite sirven para señalar las actas vencidas; no bloquean el registro.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="pe-nombre">Nombre</Label>
            <Input id="pe-nombre" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {FECHAS.map(([k, etiqueta]) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={`pe-${k}`}>{etiqueta}</Label>
                <Input id={`pe-${k}`} type="date" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Pesos en la calificación (%)</legend>
            <div className="grid grid-cols-3 gap-3">
              {PESOS.map(([k, etiqueta]) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={`pe-${k}`} className="text-xs text-muted-foreground">{etiqueta}</Label>
                  <Input id={`pe-${k}`} type="number" min={0} max={100} value={f[k]} onChange={e => setF({ ...f, [k]: Math.round(Number(e.target.value)) })} />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Suma: {total} %. Quien no tiene KPI queda con compromisos {f.peso_compromisos + f.peso_kpi} % y potencialidades {f.peso_potencialidades} %.
              Los pesos no se podrán cambiar cuando haya actas firmadas.
            </p>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="pe-coev">Peso de la autoevaluación (%)</Label>
            <Input id="pe-coev" type="number" min={0} max={50} className="w-28" value={f.peso_coevaluacion}
              onChange={e => setF({ ...f, peso_coevaluacion: Math.round(Number(e.target.value)) })} />
            <p className="text-xs text-muted-foreground">El {100 - f.peso_coevaluacion} % restante es del jefe inmediato.</p>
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
