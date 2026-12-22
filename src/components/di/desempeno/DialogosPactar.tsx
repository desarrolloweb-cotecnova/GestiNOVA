// Diálogos de la etapa 1: compromiso, KPI y potencialidad.
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  agregarADesempeno, getConceptosDesempeno, updateEnDesempeno,
  type CompromisoInput, type KpiInput, type PotencialidadInput, type TablaDesempeno,
} from '@/db/api';
import { CATEGORIAS } from '@/lib/desempeno';
import type { CompromisoDesempeno, ConceptoDesempeno, KpiDesempeno, PotencialidadDesempeno } from '@/types/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

interface Comun { evaluacionId: string; onClose: () => void; onSaved: () => void }

/** Marco común: título, botones y guardado. */
function DialogoPactar<T extends CompromisoInput | KpiInput | PotencialidadInput>({
  titulo, ayuda, tabla, id, fila, validar, evaluacionId, onClose, onSaved, children,
}: Comun & {
  titulo: string; ayuda: string; tabla: TablaDesempeno; id: string | null; fila: T;
  /** Mensaje de lo que falta, o null si se puede guardar. */
  validar: () => string | null; children: ReactNode;
}) {
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    const falta = validar();
    if (falta) { toast.error(falta); return; }
    setGuardando(true);
    try {
      await (id ? updateEnDesempeno(tabla, id, fila) : agregarADesempeno(tabla, evaluacionId, fila));
      onSaved();
    } catch (e) {
      toast.error('No se pudo guardar', { description: (e as Error).message });
      setGuardando(false);
    }
  };
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{ayuda}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">{children}</div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const pesoValido = (p: number) => Number.isInteger(p) && p >= 1 && p <= 100;

export function CompromisoDialog({ compromiso, pesoLibre, ...comun }: Comun & {
  compromiso: CompromisoDesempeno | null; pesoLibre: number;
}) {
  const [f, setF] = useState<CompromisoInput>({
    descripcion: compromiso?.descripcion ?? '', meta: compromiso?.meta ?? '',
    evidencia_esperada: compromiso?.evidencia_esperada ?? '', fecha_limite: compromiso?.fecha_limite ?? null,
    peso: compromiso?.peso ?? pesoLibre,
  });
  return (
    <DialogoPactar {...comun} tabla="compromisos_desempeno" id={compromiso?.id ?? null} fila={f}
      titulo={compromiso ? 'Editar compromiso' : 'Agregar compromiso'}
      ayuda="Un resultado que se pueda medir o verificar al final del periodo."
      validar={() => !f.descripcion.trim() || !f.meta.trim() || !f.evidencia_esperada.trim()
        ? 'Completa el compromiso, la meta y la evidencia esperada'
        : pesoValido(f.peso) ? null : 'El peso debe ser un número entero de 1 a 100'}>
      <div className="space-y-2">
        <Label htmlFor="cd-desc">Compromiso</Label>
        <Textarea id="cd-desc" rows={2} value={f.descripcion} onChange={e => setF({ ...f, descripcion: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="cd-meta">Meta o resultado esperado</Label>
        <Textarea id="cd-meta" rows={2} value={f.meta} onChange={e => setF({ ...f, meta: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="cd-evid">Evidencia esperada</Label>
        <Input id="cd-evid" value={f.evidencia_esperada} placeholder="Informe, acta, registro…"
          onChange={e => setF({ ...f, evidencia_esperada: e.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="cd-peso">Peso (%)</Label>
          <Input id="cd-peso" type="number" min={1} max={100} value={f.peso || ''} onChange={e => setF({ ...f, peso: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground">Entre todos los compromisos deben sumar 100 %.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="cd-fecha">Plazo (opcional)</Label>
          <Input id="cd-fecha" type="date" value={f.fecha_limite ?? ''} onChange={e => setF({ ...f, fecha_limite: e.target.value || null })} />
        </div>
      </div>
    </DialogoPactar>
  );
}

export function KpiDialog({ kpi, pesoLibre, ...comun }: Comun & { kpi: KpiDesempeno | null; pesoLibre: number }) {
  const [f, setF] = useState<KpiInput>({
    nombre: kpi?.nombre ?? '', formula: kpi?.formula ?? '', unidad: kpi?.unidad ?? '%',
    sentido: kpi?.sentido ?? 'mayor', meta: kpi ? Number(kpi.meta) : NaN, peso: kpi?.peso ?? pesoLibre,
  });
  return (
    <DialogoPactar {...comun} tabla="kpi_desempeno" id={kpi?.id ?? null} fila={f}
      titulo={kpi ? 'Editar KPI' : 'Agregar KPI'}
      ayuda="Indicador del área o proceso. El cumplimiento se calcula solo, con el resultado frente a la meta."
      validar={() => !f.nombre.trim() || !f.formula.trim() || !f.unidad.trim() ? 'Completa el nombre, la fórmula y la unidad'
        : !(f.meta >= 0) || (f.sentido === 'mayor' && f.meta === 0) ? 'Escribe una meta mayor que cero'
          : pesoValido(f.peso) ? null : 'El peso debe ser un número entero de 1 a 100'}>
      <div className="space-y-2">
        <Label htmlFor="kd-nombre">Indicador</Label>
        <Input id="kd-nombre" value={f.nombre} placeholder="Tasa de permanencia estudiantil" onChange={e => setF({ ...f, nombre: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="kd-formula">Fórmula o forma de medirlo</Label>
        <Textarea id="kd-formula" rows={2} value={f.formula} onChange={e => setF({ ...f, formula: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="kd-sentido">El resultado es mejor cuando</Label>
        <Select value={f.sentido} onValueChange={v => setF({ ...f, sentido: v as KpiInput['sentido'] })}>
          <SelectTrigger id="kd-sentido"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="mayor">Sube: la meta es un mínimo</SelectItem>
            <SelectItem value="menor">Baja: la meta es un máximo</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="kd-meta">Meta</Label>
          <Input id="kd-meta" type="number" min={0} step="any" value={Number.isNaN(f.meta) ? '' : f.meta}
            onChange={e => setF({ ...f, meta: e.target.value === '' ? NaN : Number(e.target.value) })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="kd-unidad">Unidad</Label>
          <Input id="kd-unidad" value={f.unidad} placeholder="%, días, estudiantes" onChange={e => setF({ ...f, unidad: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="kd-peso">Peso (%)</Label>
          <Input id="kd-peso" type="number" min={1} max={100} value={f.peso || ''} onChange={e => setF({ ...f, peso: Number(e.target.value) })} />
        </div>
      </div>
    </DialogoPactar>
  );
}

export function PotencialidadDialog({ potencialidad, usados, ...comun }: Comun & {
  potencialidad: PotencialidadDesempeno | null; usados: string[];
}) {
  const [conceptos, setConceptos] = useState<ConceptoDesempeno[]>([]);
  const [categoria, setCategoria] = useState(potencialidad?.concepto.categoria ?? 'Valores');
  const [f, setF] = useState<PotencialidadInput>({
    concepto_codigo: potencialidad?.concepto_codigo ?? '', accion_mejora: potencialidad?.accion_mejora ?? '',
  });
  useEffect(() => {
    getConceptosDesempeno().then(setConceptos)
      .catch(e => toast.error('No se pudieron cargar las potencialidades', { description: (e as Error).message }));
  }, []);

  return (
    <DialogoPactar {...comun} tabla="potencialidades_desempeno" id={potencialidad?.id ?? null} fila={f}
      titulo={potencialidad ? 'Editar potencialidad' : 'Agregar potencialidad'}
      ayuda="Elige lo que se compromete a fortalecer. Puede ser la casilla que encerró en su tabla del Colaborador Estrella."
      validar={() => !f.concepto_codigo ? 'Elige una potencialidad' : f.accion_mejora.trim() ? null : 'Escribe qué hará para fortalecerla'}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categoría">
        {Object.keys(CATEGORIAS).map(c => (
          <Button key={c} size="sm" variant={c === categoria ? 'default' : 'outline'} aria-pressed={c === categoria}
            onClick={() => setCategoria(c)}>{c}</Button>
        ))}
      </div>
      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-xs text-muted-foreground">{CATEGORIAS[categoria]}</legend>
        {conceptos.filter(c => c.categoria === categoria).map(c => {
          const usado = usados.includes(c.codigo) && c.codigo !== potencialidad?.concepto_codigo;
          return (
            <label key={c.codigo} className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm',
              f.concepto_codigo === c.codigo && 'border-primary bg-primary/5', usado && 'cursor-not-allowed opacity-50')}>
              <input type="radio" name="concepto" className="mt-1 accent-primary" disabled={usado}
                checked={f.concepto_codigo === c.codigo} onChange={() => setF({ ...f, concepto_codigo: c.codigo })} />
              <span className="min-w-0">
                <span className="font-medium">{c.nombre}</span>{usado && ' (ya elegida)'}
                <span className="block text-xs text-muted-foreground">{c.definicion}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor="pd-accion">¿Qué hará para fortalecerla?</Label>
        <Textarea id="pd-accion" rows={2} value={f.accion_mejora} onChange={e => setF({ ...f, accion_mejora: e.target.value })} />
      </div>
    </DialogoPactar>
  );
}
