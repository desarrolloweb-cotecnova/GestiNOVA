// Plan operativo — formato único: las tareas y su avance mes a mes en una sola
// pantalla. Se elige el mes y se registra el avance de cada tarea.
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, ExternalLink, ListChecks, Lock, Pencil, Plus,
  Trash2, TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteAvanceOperativo, deleteTareaOperativa, getActividadesDePlanOperativo, getActiveProfiles, getPerfilesBasicos, getPlanOperativo,
  getTareasOperativas, type PerfilBasico,
} from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { MESES, ejecutado, esperado, estado, mesDeCorte, pct } from '@/lib/planesOperativos';
import type { AvanceOperativo, PlanOperativo, Profile, TareaOperativa } from '@/types/types';
import { cn } from '@/lib/utils';
import { StatTile } from '@/components/common/StatTile';
import { AvanceOperativoDialog } from '@/components/di/planes-operativos/AvanceOperativoDialog';
import { BarraAvance, EstadoBadge } from '@/components/di/planes-operativos/EstadoBadge';
import { TareaOperativaDialog } from '@/components/di/planes-operativos/TareaOperativaDialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

/** Los 12 meses: programado, reportado o pendiente de reportar. */
function Programacion({ tarea, corte }: { tarea: TareaOperativa; corte: number }) {
  return (
    <div className="flex gap-0.5">
      {MESES.map((nombre, i) => {
        const m = i + 1;
        const avance = tarea.avances.find(a => a.mes === m);
        const programado = tarea.meses.includes(m);
        const pendiente = programado && !avance && m <= corte;
        const texto = avance ? `reportado ${pct(avance.porcentaje)}`
          : pendiente ? 'sin reportar' : programado ? 'programado' : 'no programado';
        return (
          <span key={nombre} title={`${nombre}: ${texto}`} aria-label={`${nombre}: ${texto}`} role="img"
            className={cn('flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold',
              avance ? 'bg-primary text-primary-foreground'
                : pendiente ? 'bg-secondary/20 text-secondary ring-1 ring-inset ring-secondary'
                  : programado ? 'bg-primary/10 text-primary' : 'text-muted-foreground/40')}>
            {nombre[0]}
          </span>
        );
      })}
    </div>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string | null }) {
  if (!valor) return null;
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{titulo}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm">{valor}</dd>
    </div>
  );
}

export default function PlanOperativoPage() {
  const { planId = '' } = useParams();
  const { profile, isPlanner } = useAuth();
  const [plan, setPlan] = useState<PlanOperativo | null>(null);
  const [tareas, setTareas] = useState<TareaOperativa[]>([]);
  const [nombres, setNombres] = useState<Record<string, PerfilBasico>>({});
  const [actividades, setActividades] = useState<{ id: string; descripcion: string }[]>([]);
  const [personas, setPersonas] = useState<Profile[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mesElegido, setMesElegido] = useState<number | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [formTarea, setFormTarea] = useState<{ tarea: TareaOperativa | null } | null>(null);
  const [formAvance, setFormAvance] = useState<TareaOperativa | null>(null);

  const cargar = useCallback(async () => {
    try {
      const p = await getPlanOperativo(planId);
      if (p) {
        const [lista, vinculadas] = await Promise.all([getTareasOperativas(planId), getActividadesDePlanOperativo(planId)]);
        setActividades(vinculadas);
        setNombres(await getPerfilesBasicos(lista.flatMap(t => t.responsables_ids)));
        setTareas(lista);
      }
      setPlan(p);
    } catch (e) {
      toast.error('No se pudo cargar el plan operativo', { description: (e as Error).message });
    } finally {
      setCargando(false);
    }
  }, [planId]);

  useEffect(() => { setCargando(true); setMesElegido(null); void cargar(); }, [cargar]);

  const esRector = profile?.role === 'rector';
  const gestiona = !!plan && !plan.bloqueado && (isPlanner
    || (profile?.role === 'lider' && profile.proceso_id === plan.proceso_id)
    || plan.responsable_id === profile?.id);

  useEffect(() => {
    if (gestiona) getActiveProfiles().then(setPersonas).catch(() => toast.error('No se pudo cargar la lista de personas'));
  }, [gestiona]);

  const volver = (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/panel/planes-operativos"><ArrowLeft className="mr-1.5 h-4 w-4" /> Planes operativos</Link>
    </Button>
  );

  if (cargando) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  if (!plan) return <div className="space-y-4">{volver}<p className="text-sm text-muted-foreground">Este plan operativo no existe o fue eliminado.</p></div>;

  const corte = mesDeCorte(plan.año);
  const mes = mesElegido ?? corte;
  const filas = tareas.map(t => {
    const ejec = ejecutado(t, mes);
    const esp = esperado(t.meses, mes);
    return { t, ejec, esp, estado: estado(ejec, esp) };
  });
  const promedio = (campo: 'ejec' | 'esp') => filas.length ? filas.reduce((s, f) => s + f[campo], 0) / filas.length : 0;
  const reportadas = tareas.filter(t => t.avances.some(a => a.mes === mes)).length;
  const programadasMes = tareas.filter(t => t.meses.includes(mes));
  const pendientesMes = programadasMes.filter(t => !t.avances.some(a => a.mes === mes)).length;
  const atrasadas = filas.filter(f => f.estado === 'atrasada').length;
  const puedeReportar = (t: TareaOperativa) =>
    mes > 0 && !plan.bloqueado && (gestiona || (!!profile && t.responsables_ids.includes(profile.id)));

  const borrar = async (accion: () => Promise<void>, ok: string) => {
    try {
      await accion();
      toast.success(ok);
      await cargar();
    } catch (e) {
      toast.error('No se pudo eliminar', { description: (e as Error).message });
    }
  };
  const borrarTarea = (t: TareaOperativa) => {
    const extra = t.avances.length ? ` Se perderán sus ${t.avances.length} avances.` : '';
    if (confirm(`¿Eliminar la tarea "${t.descripcion}"?${extra}`)) void borrar(() => deleteTareaOperativa(t.id), 'Tarea eliminada');
  };
  const borrarAvance = (a: AvanceOperativo) => {
    if (confirm(`¿Eliminar el avance de ${MESES[a.mes - 1].toLowerCase()}?`)) void borrar(() => deleteAvanceOperativo(a.id), 'Avance eliminado');
  };

  return (
    <div className="space-y-5">
      <div>
        {volver}
        <h2 className="mt-1 text-xl font-bold text-balance">{plan.nombre} {plan.año}</h2>
        <p className="text-sm text-muted-foreground">
          {plan.proceso.nombre} · Responsable: {plan.responsable?.nombre_completo ?? 'sin asignar'}
        </p>
        {plan.objetivo && <p className="mt-1 text-sm">{plan.objetivo}</p>}
        {actividades.length > 0 && (
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">Mide la ejecución en el plan de acción de:</span>{' '}
            {actividades.map(a => a.descripcion).join(' · ')}
          </p>
        )}
      </div>

      {plan.bloqueado && (
        <Alert>
          <Lock className="h-4 w-4" />
          <AlertDescription>Este plan está bloqueado: solo se puede consultar. El Rector puede desbloquearlo desde el listado.</AlertDescription>
        </Alert>
      )}
      {corte === 0 && !plan.bloqueado && (
        <Alert>
          <AlertDescription>Los avances se podrán registrar desde enero de {plan.año}. Mientras tanto, agrega las tareas del plan.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={TrendingUp} label="Ejecución del plan" value={pct(promedio('ejec'))} hint={`Esperado: ${pct(promedio('esp'))}`} />
        <StatTile icon={CheckCircle2} label="Tareas cumplidas" value={filas.filter(f => f.estado === 'cumplida').length}
          hint={`de ${tareas.length} tareas`} tone="good" />
        <StatTile icon={ListChecks} label={mes ? `Sin reportar en ${MESES[mes - 1].toLowerCase()}` : 'Sin reportar'} value={pendientesMes}
          hint={`${reportadas} con avance`} tone={pendientesMes ? 'warning' : 'default'} />
        <StatTile icon={AlertTriangle} label="Tareas atrasadas" value={atrasadas}
          hint="Menos de la mitad de lo esperado" tone={atrasadas ? 'critical' : 'default'} />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            {corte > 0 ? (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Mes a reportar</span>
                <Select value={String(mes)} onValueChange={v => setMesElegido(Number(v))}>
                  <SelectTrigger className="w-36" aria-label="Mes a reportar"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.slice(0, corte).map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : <span className="text-sm font-medium">Tareas</span>}
            {gestiona && (
              <Button variant="outline" onClick={() => setFormTarea({ tarea: null })}><Plus className="mr-2 h-4 w-4" /> Agregar tarea</Button>
            )}
          </div>

          {tareas.length === 0 ? (
            <p className="py-14 text-center text-sm text-muted-foreground">Este plan aún no tiene tareas.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"><span className="sr-only">Ver detalle</span></TableHead>
                    <TableHead className="min-w-64">Tarea</TableHead>
                    <TableHead>Programación</TableHead>
                    <TableHead className="min-w-40">Ejecución</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filas.map(({ t, ejec, esp, estado: est }) => {
                    const avanceMes = t.avances.find(a => a.mes === mes);
                    const desplegada = abierta === t.id;
                    return (
                      <Fragment key={t.id}>
                        <TableRow className={cn(desplegada && 'border-b-0')}>
                          <TableCell className="pr-0">
                            <Button size="icon" variant="ghost" className="h-7 w-7" aria-expanded={desplegada}
                              aria-label={`${desplegada ? 'Ocultar' : 'Ver'} detalle de ${t.descripcion}`}
                              onClick={() => setAbierta(desplegada ? null : t.id)}>
                              {desplegada ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </Button>
                          </TableCell>
                          <TableCell>
                            <p className="font-medium">{t.descripcion}</p>
                            <p className="text-xs text-muted-foreground">{t.origen}</p>
                            <p className="mt-1 text-xs">
                              <span className="text-muted-foreground">Responsables: </span>
                              {t.responsables_ids.map(id => nombres[id]?.nombre_completo ?? 'Cuenta eliminada').join(', ')}
                            </p>
                          </TableCell>
                          <TableCell><Programacion tarea={t} corte={corte} /></TableCell>
                          <TableCell className="space-y-2">
                            <BarraAvance ejecutado={ejec} esperado={esp} />
                            <EstadoBadge estado={est} />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {puedeReportar(t) && (avanceMes || ejec < 100) && (
                                <Button size="sm" variant={avanceMes ? 'outline' : 'default'} onClick={() => setFormAvance(t)}>
                                  {avanceMes ? 'Editar avance' : 'Registrar avance'}
                                </Button>
                              )}
                              {gestiona && (
                                <>
                                  <Button size="icon" variant="ghost" title="Editar tarea" aria-label={`Editar tarea ${t.descripcion}`} onClick={() => setFormTarea({ tarea: t })}>
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  {(esRector || t.avances.length === 0) && (
                                    <Button size="icon" variant="ghost" title="Eliminar tarea" aria-label={`Eliminar tarea ${t.descripcion}`}
                                      className="text-destructive hover:text-destructive" onClick={() => borrarTarea(t)}>
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                        {desplegada && (
                          <TableRow className="hover:bg-transparent">
                            <TableCell />
                            <TableCell colSpan={4} className="space-y-4 pb-5">
                              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <Dato titulo="Meta" valor={t.meta} />
                                <Dato titulo="Indicador" valor={t.indicador} />
                                <Dato titulo="Recursos" valor={t.recursos} />
                                <Dato titulo={plan.tipo.etiqueta_origen} valor={t.origen} />
                                <Dato titulo="Clasificación" valor={t.clasificacion} />
                                <Dato titulo={plan.tipo.etiqueta_detalle} valor={t.detalle} />
                              </dl>
                              {t.avances.length === 0 ? <p className="text-sm text-muted-foreground">Sin avances registrados.</p> : (
                                <ul className="divide-y rounded-lg border">
                                  {t.avances.map(a => (
                                    <li key={a.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                                      <span className="w-20 shrink-0 font-medium">{MESES[a.mes - 1]}</span>
                                      <Badge variant="secondary" className="shrink-0 tabular-nums">{pct(a.porcentaje)}</Badge>
                                      <div className="min-w-0 flex-1">
                                        <p className="whitespace-pre-wrap break-words">{a.descripcion}</p>
                                        {a.observaciones && <p className="break-words text-xs text-muted-foreground">Observaciones: {a.observaciones}</p>}
                                      </div>
                                      {a.evidencia && (
                                        <a href={a.evidencia} target="_blank" rel="noopener noreferrer"
                                          className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline">
                                          Evidencia <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                      {puedeReportar(t) && (
                                        <button type="button" className="shrink-0 text-destructive" title="Eliminar avance"
                                          aria-label={`Eliminar avance de ${MESES[a.mes - 1]}`} onClick={() => borrarAvance(a)}>
                                          <Trash2 className="h-4 w-4" />
                                        </button>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {tareas.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-primary" /> Reportado</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-secondary/20 ring-1 ring-inset ring-secondary" /> Sin reportar</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-primary/10" /> Programado</span>
            </div>
          )}
        </CardContent>
      </Card>

      {formTarea && (
        <TareaOperativaDialog plan={plan} tarea={formTarea.tarea} personas={personas}
          onClose={() => setFormTarea(null)} onSaved={() => { setFormTarea(null); void cargar(); }} />
      )}
      {formAvance && (
        <AvanceOperativoDialog tarea={formAvance} mes={mes}
          onClose={() => setFormAvance(null)} onSaved={() => { setFormAvance(null); void cargar(); }} />
      )}
    </div>
  );
}
