// Crear o editar la ficha de un indicador.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { getActiveProfiles, getProcesosCatalogo, saveIndicador, type IndicadorInput } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { FORMULAS, FRECUENCIAS } from '@/lib/indicadores';
import type { FormulaIndicador, FrecuenciaIndicador, Indicador, Proceso, Profile } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const LETRAS = 'ABCDEF';
const SIN_ASIGNAR = 'sin-asignar';

export function IndicadorFormDialog({ indicador, conMediciones, año, onClose, onSaved }: {
  /** null = indicador nuevo. */
  indicador: Indicador | null;
  /** Con mediciones ya no cambian la frecuencia ni el número de datos. */
  conMediciones: boolean;
  año: number;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { profile } = useAuth();
  const [procesos, setProcesos] = useState<Proceso[]>([]);
  const [personas, setPersonas] = useState<Profile[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [meta, setMeta] = useState(indicador ? String(indicador.meta) : '');
  const [form, setForm] = useState<Omit<IndicadorInput, 'meta'>>(() => {
    if (!indicador) {
      return {
        codigo: '', proceso_id: profile?.proceso_id ?? '', nombre: '', descripcion: null, proposito: null,
        formula: 'porcentaje', variables: ['', ''], unidad: '%', sentido: 'mayor', frecuencia: 'semestral',
        responsable_id: null, vigencia_inicio: `${año}-01-01`, vigencia_fin: null, activo: true,
      };
    }
    const { id: _id, proceso: _p, responsable: _r, mediciones: _m, meta: _meta, ...ficha } = indicador;
    return ficha;
  });
  const def = FORMULAS[form.formula];

  useEffect(() => {
    Promise.all([getProcesosCatalogo(false), getActiveProfiles()])
      .then(([p, u]) => {
        // Lo inactivo no se ofrece, salvo que el indicador ya lo use.
        setProcesos(p.filter(x => x.activo || x.id === indicador?.proceso_id));
        setPersonas(u);
      })
      .catch(e => toast.error('No se pudieron cargar las listas', { description: (e as Error).message }));
  }, [indicador]);

  const elegirFormula = (formula: FormulaIndicador) => {
    const { min, max } = FORMULAS[formula];
    const variables = form.variables.slice(0, max);
    while (variables.length < min) variables.push('');
    const enPorcentaje = (f: FormulaIndicador) => f === 'porcentaje' || f === 'variacion';
    // Ajusta la unidad mientras la persona no haya escrito otra.
    const unidad = enPorcentaje(formula) ? form.unidad || '%' : enPorcentaje(form.formula) && form.unidad === '%' ? '' : form.unidad;
    setForm({ ...form, formula, variables, unidad });
  };

  const guardar = async () => {
    const valorMeta = Number(meta);
    if (!form.nombre.trim() || !form.proceso_id) {
      toast.error('Completa el nombre y el proceso');
      return;
    }
    if (form.variables.some(v => !v.trim())) { toast.error('Escribe el nombre de cada dato de la fórmula'); return; }
    if (!meta.trim() || !Number.isFinite(valorMeta)) { toast.error('Escribe la meta'); return; }
    if (!form.vigencia_inicio || (form.vigencia_fin && form.vigencia_fin < form.vigencia_inicio)) {
      toast.error('Revisa las fechas de la vigencia');
      return;
    }
    setGuardando(true);
    try {
      // Se envían solo los campos de la ficha: `indicador` trae además columnas del servidor.
      const id = await saveIndicador(indicador?.id ?? null, {
        codigo: form.codigo.trim(), proceso_id: form.proceso_id, nombre: form.nombre.trim(),
        descripcion: form.descripcion?.trim() || null, proposito: form.proposito?.trim() || null,
        formula: form.formula, variables: form.variables.map(v => v.trim()), unidad: form.unidad.trim(),
        sentido: form.sentido, frecuencia: form.frecuencia, meta: valorMeta, responsable_id: form.responsable_id,
        vigencia_inicio: form.vigencia_inicio, vigencia_fin: form.vigencia_fin || null, activo: form.activo,
      });
      toast.success(indicador ? 'Indicador actualizado' : 'Indicador creado');
      onSaved(id);
    } catch (e) {
      toast.error('No se pudo guardar el indicador', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{indicador ? 'Editar indicador' : 'Crear indicador'}</DialogTitle>
          <DialogDescription>
            {conMediciones ? 'Ya tiene mediciones: la frecuencia y el número de datos no se pueden cambiar.'
              : 'Los datos de cada periodo se registran después, dentro del indicador.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-2">
              <Label htmlFor="in-nombre">Nombre</Label>
              <Input id="in-nombre" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="in-codigo">Código</Label>
              <Input id="in-codigo" value={form.codigo} placeholder="Automático" onChange={e => setForm({ ...form, codigo: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="in-proceso">Proceso</Label>
              <Select value={form.proceso_id} onValueChange={v => setForm({ ...form, proceso_id: v })}>
                <SelectTrigger id="in-proceso"><SelectValue placeholder="Elige el proceso" /></SelectTrigger>
                <SelectContent>{procesos.map(p => <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="in-responsable">Responsable de los datos y el análisis</Label>
              <Select value={form.responsable_id ?? SIN_ASIGNAR} onValueChange={v => setForm({ ...form, responsable_id: v === SIN_ASIGNAR ? null : v })}>
                <SelectTrigger id="in-responsable"><SelectValue placeholder="Elige a la persona" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN_ASIGNAR}>Sin asignar por ahora</SelectItem>
                  {personas.map(p => <SelectItem key={p.id} value={p.id}>{p.nombre_completo}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="in-proposito">Propósito (opcional)</Label>
            <Textarea id="in-proposito" rows={2} value={form.proposito ?? ''} onChange={e => setForm({ ...form, proposito: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="in-descripcion">Descripción (opcional)</Label>
            <Textarea id="in-descripcion" rows={2} value={form.descripcion ?? ''} onChange={e => setForm({ ...form, descripcion: e.target.value })} />
          </div>

          <div className="space-y-3 rounded-lg border p-4">
            <div className="space-y-2">
              <Label htmlFor="in-formula">Fórmula</Label>
              <Select value={form.formula} onValueChange={v => elegirFormula(v as FormulaIndicador)}>
                <SelectTrigger id="in-formula"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(FORMULAS).map(([k, f]) => (
                    <SelectItem key={k} value={k} disabled={conMediciones && (form.variables.length < f.min || form.variables.length > f.max)}>
                      {f.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {form.variables.map((v, k) => (
              <div key={LETRAS[k]} className="flex items-center gap-2">
                <span className="w-4 text-sm font-semibold text-primary">{LETRAS[k]}</span>
                <Input value={v} aria-label={`Nombre del dato ${LETRAS[k]}`} placeholder="Nombre del dato, p. ej. Total de estudiantes matriculados"
                  onChange={e => setForm({ ...form, variables: form.variables.map((x, j) => (j === k ? e.target.value : x)) })} />
              </div>
            ))}
            {!conMediciones && def.max > def.min && (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={form.variables.length >= def.max}
                  onClick={() => setForm({ ...form, variables: [...form.variables, ''] })}>Agregar dato</Button>
                <Button type="button" size="sm" variant="ghost" disabled={form.variables.length <= def.min}
                  onClick={() => setForm({ ...form, variables: form.variables.slice(0, -1) })}>Quitar el último</Button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="in-sentido">El resultado es mejor cuando</Label>
              <Select value={form.sentido} onValueChange={v => setForm({ ...form, sentido: v as Indicador['sentido'] })}>
                <SelectTrigger id="in-sentido"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="mayor">Es mayor (la meta es un mínimo)</SelectItem>
                  <SelectItem value="menor">Es menor (la meta es un máximo)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="in-meta">Meta</Label>
              <Input id="in-meta" type="number" step="any" value={meta} onChange={e => setMeta(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="in-unidad">Unidad</Label>
              <Input id="in-unidad" value={form.unidad} placeholder="%, días…" onChange={e => setForm({ ...form, unidad: e.target.value })} />
            </div>
          </div>
          {conMediciones && <p className="-mt-2 text-xs text-muted-foreground">La meta nueva solo se aplica a los periodos que se registren desde ahora.</p>}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="in-frecuencia">Frecuencia</Label>
              <Select value={form.frecuencia} disabled={conMediciones} onValueChange={v => setForm({ ...form, frecuencia: v as FrecuenciaIndicador })}>
                <SelectTrigger id="in-frecuencia"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(FRECUENCIAS).map(([k, f]) => <SelectItem key={k} value={k}>{f.etiqueta}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="in-desde">Vigente desde</Label>
              <Input id="in-desde" type="date" value={form.vigencia_inicio} onChange={e => setForm({ ...form, vigencia_inicio: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="in-hasta">Hasta (opcional)</Label>
              <Input id="in-hasta" type="date" value={form.vigencia_fin ?? ''} onChange={e => setForm({ ...form, vigencia_fin: e.target.value || null })} />
            </div>
          </div>
          {indicador && (
            <div className="flex items-center gap-2">
              <Switch id="in-activo" checked={form.activo} onCheckedChange={activo => setForm({ ...form, activo })} />
              <Label htmlFor="in-activo">Activo (si se desactiva, conserva su historia y deja de pedir datos)</Label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
