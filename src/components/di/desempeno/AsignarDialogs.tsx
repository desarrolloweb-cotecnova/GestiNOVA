// Talento Humano: abrir evaluaciones para el personal y cambiar el jefe inmediato.
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  crearEvaluacionesDesempeno, getActiveProfiles, getUltimosJefes, updateEvaluacionDesempeno,
} from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import type { EvaluacionDesempeno, PeriodoDesempeno, Profile } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function SelectorJefe({ id, personas, excluir, valor, onChange }: {
  id: string; personas: Profile[]; excluir: string | null; valor: string; onChange: (id: string) => void;
}) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label="Jefe inmediato"><SelectValue placeholder="Jefe inmediato" /></SelectTrigger>
      <SelectContent>
        {personas.filter(p => p.id !== excluir).map(p => <SelectItem key={p.id} value={p.id}>{p.nombre_completo}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

interface Fila { elegida: boolean; jefe: string; kpi: boolean }

export function AgregarColaboradoresDialog({ periodo, existentes, onClose, onSaved }: {
  periodo: PeriodoDesempeno; existentes: EvaluacionDesempeno[]; onClose: () => void; onSaved: () => void;
}) {
  const { profile } = useAuth();
  const [personas, setPersonas] = useState<Profile[]>([]);
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [busqueda, setBusqueda] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    Promise.all([getActiveProfiles(), getUltimosJefes()]).then(([todos, jefes]) => {
      const activo = (id?: string) => todos.find(p => p.id === id)?.id;
      setPersonas(todos);
      // Se propone el jefe del periodo anterior o, si no hay, el líder de su proceso.
      setFilas(Object.fromEntries(todos.map(p => [p.id, {
        elegida: false,
        jefe: activo(jefes[p.id])
          ?? todos.find(l => l.role === 'lider' && l.proceso_id && l.proceso_id === p.proceso_id && l.id !== p.id)?.id ?? '',
        kpi: p.role === 'lider',
      }])));
    }).catch(e => toast.error('No se pudo cargar el personal', { description: (e as Error).message }));
  }, []);

  // Sin el Rector (no tiene jefe inmediato) ni uno mismo (la abre el Rector).
  const candidatos = useMemo(() => {
    const ya = new Set(existentes.map(e => e.evaluado_id));
    return personas.filter(p => !ya.has(p.id) && p.role !== 'rector' && p.id !== profile?.id);
  }, [personas, existentes, profile?.id]);
  const visibles = candidatos.filter(p => normalizar(`${p.nombre_completo} ${p.cargo ?? ''} ${p.proceso ?? ''}`).includes(normalizar(busqueda.trim())));
  const elegidos = candidatos.filter(p => filas[p.id]?.elegida);
  const cambiar = (id: string, c: Partial<Fila>) => setFilas(f => ({ ...f, [id]: { ...f[id], ...c } }));
  const todosElegidos = visibles.length > 0 && visibles.every(p => filas[p.id]?.elegida);

  const guardar = async () => {
    const sinJefe = elegidos.filter(p => !filas[p.id].jefe);
    if (sinJefe.length) { toast.error(`Asigna el jefe inmediato de ${sinJefe.map(p => p.nombre_completo).slice(0, 3).join(', ')}`); return; }
    setGuardando(true);
    try {
      await crearEvaluacionesDesempeno(elegidos.map(p => ({
        periodo_id: periodo.id, evaluado_id: p.id, jefe_id: filas[p.id].jefe, aplica_kpi: filas[p.id].kpi,
      })));
      toast.success(elegidos.length === 1 ? 'Evaluación creada' : `${elegidos.length} evaluaciones creadas`);
      onSaved();
    } catch (e) {
      toast.error('No se pudieron crear', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col">
        <DialogHeader>
          <DialogTitle>Agregar colaboradores al periodo {periodo.nombre}</DialogTitle>
          <DialogDescription>
            Elige a quién se evaluará y confirma su jefe inmediato. Activa KPI solo para jefes de área o de proceso.
          </DialogDescription>
        </DialogHeader>
        <Input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre, cargo o proceso" aria-label="Buscar colaboradores" />
        <label className="flex items-center gap-2 px-3 text-sm">
          <Checkbox checked={todosElegidos} disabled={!visibles.length}
            onCheckedChange={v => visibles.forEach(p => cambiar(p.id, { elegida: v === true }))} />
          Seleccionar todos ({visibles.length})
        </label>
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto rounded-lg border">
          {visibles.map(p => (
            <li key={p.id} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_14rem_auto]">
              <label className="flex min-w-0 cursor-pointer items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={!!filas[p.id]?.elegida} onCheckedChange={v => cambiar(p.id, { elegida: v === true })} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.nombre_completo}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[p.cargo, p.proceso].filter(Boolean).join(' · ') || 'Sin cargo ni proceso'}</span>
                </span>
              </label>
              <SelectorJefe id={`jefe-${p.id}`} personas={personas} excluir={p.id} valor={filas[p.id]?.jefe ?? ''} onChange={v => cambiar(p.id, { jefe: v, elegida: true })} />
              <div className="flex items-center gap-2">
                <Switch id={`kpi-${p.id}`} checked={!!filas[p.id]?.kpi} onCheckedChange={v => cambiar(p.id, { kpi: v })} />
                <Label htmlFor={`kpi-${p.id}`}>KPI</Label>
              </div>
            </li>
          ))}
          {visibles.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">No hay personas por agregar.</li>}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || elegidos.length === 0}>
            {guardando ? 'Creando…' : `Crear ${elegidos.length || ''} ${elegidos.length === 1 ? 'evaluación' : 'evaluaciones'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditarAsignacionDialog({ evaluacion: e, onClose, onSaved }: {
  evaluacion: EvaluacionDesempeno; onClose: () => void; onSaved: () => void;
}) {
  const [personas, setPersonas] = useState<Profile[]>([]);
  const [jefe, setJefe] = useState(e.jefe_id ?? '');
  const [kpi, setKpi] = useState(e.aplica_kpi);
  const [guardando, setGuardando] = useState(false);
  const kpiEditable = e.etapa === 1 && e.estado === 'borrador';
  useEffect(() => {
    getActiveProfiles().then(setPersonas).catch(() => toast.error('No se pudo cargar el personal'));
  }, []);

  const guardar = async () => {
    if (!jefe) { toast.error('Elige el jefe inmediato'); return; }
    setGuardando(true);
    try {
      await updateEvaluacionDesempeno(e.id, { ...(jefe !== e.jefe_id && { jefe_id: jefe }), ...(kpi !== e.aplica_kpi && { aplica_kpi: kpi }) });
      toast.success('Asignación actualizada');
      onSaved();
    } catch (err) {
      toast.error('No se pudo guardar', { description: (err as Error).message });
      setGuardando(false);
    }
  };
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{e.evaluado_nombre}</DialogTitle>
          <DialogDescription>Quién evalúa y con qué criterios.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ea-jefe">Jefe inmediato</Label>
            <SelectorJefe id="ea-jefe" personas={personas} excluir={e.evaluado_id} valor={jefe} onChange={setJefe} />
          </div>
          <div className="flex items-center gap-3">
            <Switch id="ea-kpi" checked={kpi} disabled={!kpiEditable} onCheckedChange={setKpi} />
            <Label htmlFor="ea-kpi">Se evalúa con KPI (jefe de área o de proceso)</Label>
          </div>
          {!kpiEditable && <p className="text-xs text-muted-foreground">Los KPI solo se activan o desactivan mientras se definen los compromisos.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || (jefe === e.jefe_id && kpi === e.aplica_kpi)}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
