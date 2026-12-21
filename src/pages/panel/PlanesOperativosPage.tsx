// Planes Operativos — indicadores y listado de los planes de un año.
// Crear: planeadores y líder (su proceso). Editar: además, el responsable del
// plan. Bloquear y eliminar: solo el Rector. La barrera real es RLS (00011).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, CalendarCheck, CheckCircle2, Lock, Pencil, Play, Plus, Settings2, Trash2, TrendingUp, Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  deletePlanOperativo, getAñosPlanesOperativos, getPlanesOperativos, getResumenPlanesOperativos,
  setBloqueoPlanOperativo,
} from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayInColombia } from '@/lib/dateUtils';
import { MESES, estado, mesDeCorte, pct } from '@/lib/planesOperativos';
import type { PlanOperativo, ResumenPlanOperativo } from '@/types/types';
import { StatTile } from '@/components/common/StatTile';
import { BarraAvance, EstadoBadge } from '@/components/di/planes-operativos/EstadoBadge';
import { PlanFormDialog } from '@/components/di/planes-operativos/PlanFormDialog';
import { TiposPlanDialog } from '@/components/di/planes-operativos/TiposPlanDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type PlanConResumen = PlanOperativo & { resumen: ResumenPlanOperativo };

export default function PlanesOperativosPage() {
  const { profile, isPlanner, isFullAccess } = useAuth();
  const navigate = useNavigate();
  const añoActual = Number(getTodayInColombia().slice(0, 4));

  const [año, setAño] = useState(añoActual);
  const [añosConPlanes, setAñosConPlanes] = useState<number[]>([]);
  const [tipoId, setTipoId] = useState('todos');
  const [planes, setPlanes] = useState<PlanConResumen[] | null>(null);
  const [form, setForm] = useState<{ plan: PlanOperativo | null } | null>(null);
  const [verTipos, setVerTipos] = useState(false);

  const esRector = profile?.role === 'rector';
  const esLiderDe = (procesoId: string) => profile?.role === 'lider' && profile.proceso_id === procesoId;
  const puedeCrear = isPlanner || (profile?.role === 'lider' && !!profile.proceso_id);
  const puedeEditar = (p: PlanOperativo) =>
    !p.bloqueado && (isPlanner || esLiderDe(p.proceso_id) || p.responsable_id === profile?.id);

  const mes = mesDeCorte(año);

  const cargar = useCallback(async () => {
    try {
      const [lista, resumenes] = await Promise.all([getPlanesOperativos(año), getResumenPlanesOperativos(año, mes)]);
      const porId = new Map(resumenes.map(r => [r.plan_id, r]));
      setPlanes(lista.map(p => ({
        ...p,
        resumen: porId.get(p.id) ?? {
          plan_id: p.id, total_tareas: 0, tareas_cumplidas: 0, tareas_atrasadas: 0,
          porcentaje_ejecucion: 0, porcentaje_esperado: 0,
        },
      })));
    } catch (e) {
      toast.error('No se pudieron cargar los planes operativos', { description: (e as Error).message });
      setPlanes([]);
    }
  }, [año, mes]);

  useEffect(() => { setPlanes(null); setTipoId('todos'); void cargar(); }, [cargar]);

  // Si el año en curso no tiene planes, abre el más reciente que sí tenga.
  useEffect(() => {
    getAñosPlanesOperativos().then(lista => {
      setAñosConPlanes(lista);
      if (lista.length && !lista.includes(añoActual)) setAño(Math.max(...lista));
    }).catch(() => { /* el error ya lo informa cargar() */ });
  }, [añoActual]);

  const años = Array.from(new Set([...añosConPlanes, añoActual, añoActual + 1, año])).sort((a, b) => b - a);
  const tipos = useMemo(
    () => Array.from(new Map((planes ?? []).map(p => [p.tipo_id, p.tipo.nombre]))),
    [planes],
  );
  const visibles = (planes ?? []).filter(p => tipoId === 'todos' || p.tipo_id === tipoId);

  // Un plan sin tareas no tiene ejecución que promediar.
  const conTareas = visibles.filter(p => p.resumen.total_tareas > 0);
  const promedio = (campo: 'porcentaje_ejecucion' | 'porcentaje_esperado') =>
    conTareas.length ? conTareas.reduce((s, p) => s + Number(p.resumen[campo]), 0) / conTareas.length : 0;
  const suma = (campo: 'total_tareas' | 'tareas_cumplidas' | 'tareas_atrasadas') =>
    visibles.reduce((s, p) => s + p.resumen[campo], 0);

  const ejecutar = async (accion: () => Promise<void>, ok: string) => {
    try {
      await accion();
      toast.success(ok);
      await cargar();
    } catch (e) {
      toast.error('No se pudo completar la acción', { description: (e as Error).message });
    }
  };

  const eliminar = (p: PlanConResumen) => {
    if (!confirm(`¿Eliminar "${p.nombre}" (${p.año})? Se borrarán también sus ${p.resumen.total_tareas} tareas y todos los avances. No se puede deshacer.`)) return;
    void ejecutar(() => deletePlanOperativo(p.id), 'Plan operativo eliminado');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {mes === 0 ? `El periodo ${año} aún no comienza` : `Corte a ${MESES[mes - 1].toLowerCase()} de ${año}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Select value={String(año)} onValueChange={v => setAño(Number(v))}>
            <SelectTrigger className="w-24" aria-label="Periodo"><SelectValue /></SelectTrigger>
            <SelectContent>{años.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={tipoId} onValueChange={setTipoId}>
            <SelectTrigger className="w-56" aria-label="Tipo de plan"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los tipos</SelectItem>
              {tipos.map(([id, nombre]) => <SelectItem key={id} value={id}>{nombre}</SelectItem>)}
            </SelectContent>
          </Select>
          {isFullAccess && (
            <Button variant="outline" onClick={() => setVerTipos(true)}>
              <Settings2 className="mr-2 h-4 w-4" /> Tipos de plan
            </Button>
          )}
          {puedeCrear && (
            <Button onClick={() => setForm({ plan: null })}><Plus className="mr-2 h-4 w-4" /> Crear plan</Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!planes ? [0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />) : (
          <>
            <StatTile icon={CalendarCheck} label="Planes operativos" value={visibles.length}
              hint={`${visibles.filter(p => p.bloqueado).length} bloqueados`} />
            <StatTile icon={TrendingUp} label="Ejecución promedio" value={pct(promedio('porcentaje_ejecucion'))}
              hint={`Esperado: ${pct(promedio('porcentaje_esperado'))}`} />
            <StatTile icon={CheckCircle2} label="Tareas cumplidas" value={suma('tareas_cumplidas')}
              hint={`de ${suma('total_tareas')} tareas`} tone="good" />
            <StatTile icon={AlertTriangle} label="Tareas atrasadas" value={suma('tareas_atrasadas')}
              hint="Menos de la mitad de lo esperado" tone={suma('tareas_atrasadas') ? 'critical' : 'default'} />
          </>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {!planes ? <Skeleton className="m-6 h-40" /> : visibles.length === 0 ? (
            <div className="py-14 text-center text-sm text-muted-foreground">
              <p>No hay planes operativos para {año}.</p>
              {puedeCrear && <p className="mt-1">Usa «Crear plan» para agregar el primero.</p>}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-64">Plan</TableHead>
                    <TableHead>Periodo</TableHead>
                    <TableHead className="min-w-40">Responsable</TableHead>
                    <TableHead className="min-w-48">Ejecución</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map(p => {
                    const ejec = Number(p.resumen.porcentaje_ejecucion);
                    const esp = Number(p.resumen.porcentaje_esperado);
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <Link to={`/panel/planes-operativos/${p.id}`} className="font-medium hover:underline">{p.nombre}</Link>
                          {p.bloqueado && <Lock className="ml-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-label="Bloqueado" />}
                          <p className="text-xs text-muted-foreground">
                            {p.tipo.nombre !== p.nombre && `${p.tipo.nombre} · `}{p.proceso.nombre}
                          </p>
                        </TableCell>
                        <TableCell className="tabular-nums">{p.año}</TableCell>
                        <TableCell>{p.responsable?.nombre_completo ?? <span className="text-destructive">Sin responsable</span>}</TableCell>
                        <TableCell>
                          {p.resumen.total_tareas === 0
                            ? <span className="text-xs text-muted-foreground">Sin tareas</span>
                            : (
                              <div className="flex items-center gap-3">
                                <BarraAvance ejecutado={ejec} esperado={esp} />
                                <EstadoBadge estado={estado(ejec, esp)} />
                              </div>
                            )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button asChild size="sm">
                              <Link to={`/panel/planes-operativos/${p.id}`}><Play className="mr-1.5 h-3.5 w-3.5" /> Ejecutar</Link>
                            </Button>
                            {puedeEditar(p) && (
                              <Button size="icon" variant="ghost" aria-label={`Editar ${p.nombre}`} title="Editar" onClick={() => setForm({ plan: p })}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {esRector && (
                              <>
                                <Button size="icon" variant="ghost"
                                  aria-label={`${p.bloqueado ? 'Desbloquear' : 'Bloquear'} ${p.nombre}`}
                                  title={p.bloqueado ? 'Desbloquear' : 'Bloquear'}
                                  onClick={() => ejecutar(() => setBloqueoPlanOperativo(p.id, !p.bloqueado),
                                    p.bloqueado ? 'Plan desbloqueado' : 'Plan bloqueado')}>
                                  {p.bloqueado ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                                </Button>
                                <Button size="icon" variant="ghost" className="text-destructive hover:text-destructive"
                                  aria-label={`Eliminar ${p.nombre}`} disabled={p.bloqueado}
                                  title={p.bloqueado ? 'Desbloquéalo para eliminarlo' : 'Eliminar'} onClick={() => eliminar(p)}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {form && (
        <PlanFormDialog plan={form.plan} añoInicial={año} onClose={() => setForm(null)}
          onSaved={id => {
            if (!form.plan) { navigate(`/panel/planes-operativos/${id}`); return; }
            setForm(null);
            void cargar();
          }} />
      )}
      {/* Los títulos o nombres de tipo pueden haber cambiado */}
      {verTipos && <TiposPlanDialog onClose={() => { setVerTipos(false); void cargar(); }} />}
    </div>
  );
}
