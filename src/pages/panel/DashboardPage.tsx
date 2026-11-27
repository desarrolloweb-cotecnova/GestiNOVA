// Inicio — Panel de Desarrollo Institucional
// Para todos: resumen de "Mis tareas". Para planeadores y líderes: ejecución
// por proceso frente a lo proyectado. Para Rector / Admin General: avances
// pendientes de revisión de dirección.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Clock, ListChecks, TrendingDown,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { getMisTareas, getProcesoEjecucionReporte, type ProcesoEjecucionReporte } from '@/db/api';
import { formatDate, getTodayInColombia } from '@/lib/dateUtils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

interface MiTarea {
  id: string;
  descripcion: string;
  fecha_inicio: string;
  fecha_fin: string;
  proceso: string;
  ejecucion: number;
}

function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const f = new Date(a, m - 1, d + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

function StatTile({ icon: Icon, label, value, hint, tone = 'default' }: {
  icon: React.ElementType; label: string; value: string | number; hint?: string;
  tone?: 'default' | 'warning' | 'critical' | 'good';
}) {
  const tones = {
    default: 'bg-primary/10 text-primary',
    good: 'bg-primary/10 text-primary',
    warning: 'bg-secondary/15 text-secondary',
    critical: 'bg-destructive/10 text-destructive',
  };
  return (
    <Card>
      <CardContent className="flex items-center gap-4 pt-6">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold tabular-nums leading-none">{value}</p>
          <p className="mt-1 text-sm text-muted-foreground">{label}</p>
          {hint && <p className="text-xs text-muted-foreground/80">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Barra de ejecución con marca del proyectado (un solo eje 0–100 %). */
function BarraEjecucion({ p, resaltado }: { p: ProcesoEjecucionReporte; resaltado: boolean }) {
  const ejec = Math.min(100, Number(p.porcentaje_ejecucion) || 0);
  const proy = Math.min(100, Number(p.porcentaje_proyectado) || 0);
  const brecha = proy - ejec;
  const estado = brecha <= 5 ? 'good' : brecha <= 20 ? 'warning' : 'critical';
  const etiqueta = { good: 'Al día', warning: 'Atraso leve', critical: 'Atraso' }[estado];
  return (
    <li
      className={cn('grid gap-1 rounded-lg px-2 py-2 sm:grid-cols-[minmax(0,14rem)_1fr_auto] sm:items-center sm:gap-3',
        resaltado && 'bg-primary/5 ring-1 ring-primary/20')}
      title={`${p.proceso_nombre}\nEjecutado: ${ejec.toFixed(1)} %\nProyectado: ${proy.toFixed(1)} %`}
    >
      <span className="truncate text-sm" >{p.proceso_nombre}</span>
      <div className="relative h-3 rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${ejec}%` }} />
        <div className="absolute -top-1 h-5 w-0.5 rounded bg-foreground/70" style={{ left: `calc(${proy}% - 1px)` }} />
      </div>
      <span className="flex items-center gap-2 text-xs tabular-nums sm:justify-end">
        <span className="font-semibold text-foreground">{ejec.toFixed(1)} %</span>
        <span className="text-muted-foreground">/ {proy.toFixed(1)} %</span>
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium',
          estado === 'good' && 'bg-primary/10 text-primary',
          estado === 'warning' && 'bg-secondary/15 text-secondary',
          estado === 'critical' && 'bg-destructive/10 text-destructive')}>
          {estado === 'good' ? <CheckCircle2 className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {etiqueta}
        </span>
      </span>
    </li>
  );
}

export default function DashboardPage() {
  const { profile, isPlanner, isFullAccess } = useAuth();
  const hoy = getTodayInColombia();
  const [añoActual, mesActual] = hoy.split('-').map(Number);

  const [tareas, setTareas] = useState<MiTarea[] | null>(null);
  const [años, setAños] = useState<number[]>([]);
  const [año, setAño] = useState<number>(añoActual);
  const [procesos, setProcesos] = useState<ProcesoEjecucionReporte[] | null>(null);
  const [pendientesRevision, setPendientesRevision] = useState<number | null>(null);

  const veEjecucion = isPlanner || profile?.role === 'lider';
  // Mes de corte: el mes actual si se mira el año en curso, si no diciembre.
  const mesCorte = año === añoActual ? mesActual : año < añoActual ? 12 : 1;

  // Mis tareas + su ejecución (una sola consulta de avances)
  useEffect(() => {
    if (!profile) return;
    (async () => {
      try {
        const data = await getMisTareas(profile.id);
        const ids = data.map(t => t.id);
        const suma: Record<string, number> = {};
        if (ids.length) {
          const { data: segs } = await supabase
            .from('seguimiento_tareas')
            .select('tarea_id, medicion_avance')
            .in('tarea_id', ids);
          (segs || []).forEach((s: { tarea_id: string; medicion_avance: number }) => {
            suma[s.tarea_id] = (suma[s.tarea_id] || 0) + Number(s.medicion_avance);
          });
        }
        setTareas(data.map(t => ({
          id: t.id,
          descripcion: t.descripcion,
          fecha_inicio: t.fecha_inicio,
          fecha_fin: t.fecha_fin,
          proceso: t.actividad?.estrategia?.proyecto?.periodo?.proceso ?? '',
          ejecucion: Math.min(100, suma[t.id] || 0),
        })));
      } catch (e) {
        console.error(e);
        setTareas([]);
      }
    })();
  }, [profile]);

  // Años con planes de acción
  useEffect(() => {
    if (!veEjecucion) return;
    supabase.from('periodos_planeacion').select('año').then(({ data }) => {
      const filas = (data || []) as unknown as { año: number }[];
      const lista = Array.from(new Set(filas.map(p => p.año))).sort((a, b) => b - a);
      setAños(lista);
      if (lista.length && !lista.includes(añoActual)) setAño(lista.find(a => a <= añoActual + 1) ?? lista[0]);
    });
  }, [veEjecucion, añoActual]);

  useEffect(() => {
    if (!veEjecucion) return;
    setProcesos(null);
    getProcesoEjecucionReporte(año, mesCorte).then(setProcesos).catch(() => setProcesos([]));
  }, [veEjecucion, año, mesCorte]);

  useEffect(() => {
    if (!isFullAccess) return;
    supabase
      .from('seguimiento_tareas')
      .select('id', { count: 'exact', head: true })
      .eq('revision_direccion', 'Pendiente revisión')
      .then(({ count }) => setPendientesRevision(count ?? 0));
  }, [isFullAccess]);

  const resumen = useMemo(() => {
    if (!tareas) return null;
    const limite = sumarDias(hoy, 7);
    const abiertas = tareas.filter(t => t.ejecucion < 100);
    return {
      total: tareas.length,
      completadas: tareas.length - abiertas.length,
      vencidas: abiertas.filter(t => t.fecha_fin < hoy),
      porVencer: abiertas.filter(t => t.fecha_fin >= hoy && t.fecha_fin <= limite),
      promedio: tareas.length ? tareas.reduce((s, t) => s + t.ejecucion, 0) / tareas.length : 0,
    };
  }, [tareas, hoy]);

  const promedioInstitucional = procesos && procesos.length
    ? procesos.reduce((s, p) => s + Number(p.porcentaje_ejecucion), 0) / procesos.length
    : null;

  const atencion = resumen ? [...resumen.vencidas, ...resumen.porVencer].slice(0, 6) : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-balance">Hola, {profile?.nombre_completo.split(' ')[0]}</h2>
        <p className="text-sm text-muted-foreground">
          {profile?.proceso ? `${profile.proceso} · ` : ''}{formatDate(hoy)}
        </p>
      </div>

      {/* Mis tareas */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!resumen ? [0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />) : (
          <>
            <StatTile icon={ClipboardList} label="Mis tareas" value={resumen.total}
              hint={`${resumen.completadas} completadas`} />
            <StatTile icon={CheckCircle2} label="Ejecución promedio" value={`${resumen.promedio.toFixed(0)} %`} tone="good" />
            <StatTile icon={Clock} label="Por vencer (7 días)" value={resumen.porVencer.length}
              tone={resumen.porVencer.length ? 'warning' : 'default'} />
            <StatTile icon={AlertTriangle} label="Vencidas sin completar" value={resumen.vencidas.length}
              tone={resumen.vencidas.length ? 'critical' : 'default'} />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">Requieren atención</CardTitle>
              <CardDescription>Tareas vencidas o que vencen en los próximos 7 días</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link to="/panel/tareas">Ver todas <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
          </CardHeader>
          <CardContent>
            {!resumen ? <Skeleton className="h-32" /> : atencion.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {resumen.total === 0 ? 'Aún no tienes tareas asignadas.' : 'Todo al día. No hay tareas urgentes.'}
              </p>
            ) : (
              <ul className="divide-y">
                {atencion.map(t => {
                  const vencida = t.fecha_fin < hoy;
                  return (
                    <li key={t.id} className="flex items-start gap-3 py-2.5">
                      {vencida
                        ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                        : <Clock className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-medium">{t.descripcion}</p>
                        <p className="text-xs text-muted-foreground">
                          {vencida ? 'Venció' : 'Vence'} el {formatDate(t.fecha_fin)} · {t.ejecucion.toFixed(0)} % ejecutado
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {veEjecucion ? (
          <Card className="xl:col-span-3">
            <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="text-base">Ejecución por proceso</CardTitle>
                <CardDescription>
                  Corte a {MESES[mesCorte - 1].toLowerCase()} de {año}
                  {promedioInstitucional !== null && ` · promedio institucional ${promedioInstitucional.toFixed(1)} %`}
                </CardDescription>
              </div>
              {años.length > 0 && (
                <Select value={String(año)} onValueChange={v => setAño(Number(v))}>
                  <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>{años.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
                </Select>
              )}
            </CardHeader>
            <CardContent>
              {!procesos ? <Skeleton className="h-48" /> : procesos.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No hay planes de acción para {año}.{isPlanner && ' Créalos en Planes de Acción.'}
                </p>
              ) : (
                <>
                  <div className="mb-2 flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-full bg-primary" /> Ejecutado</span>
                    <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 rounded bg-foreground/70" /> Proyectado</span>
                  </div>
                  <ul className="space-y-1">
                    {procesos.map(p => (
                      <BarraEjecucion key={p.proceso_nombre} p={p} resaltado={p.proceso_nombre === profile?.proceso} />
                    ))}
                  </ul>
                  <div className="mt-3 text-right">
                    <Button asChild variant="ghost" size="sm"><Link to="/panel/reportes">Ver reportes <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card className="xl:col-span-3">
            <CardHeader>
              <CardTitle className="text-base">Registro de avances</CardTitle>
              <CardDescription>Registra tus avances mensuales desde Mis Tareas.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link to="/panel/tareas"><ClipboardList className="mr-2 h-4 w-4" />Ir a Mis Tareas</Link></Button>
            </CardContent>
          </Card>
        )}
      </div>

      {isFullAccess && pendientesRevision !== null && pendientesRevision > 0 && (
        <Card className="border-secondary/30 bg-secondary/5">
          <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <ListChecks className="h-5 w-5 text-secondary" />
              <p className="text-sm">
                Hay <span className="font-semibold">{pendientesRevision}</span> avances pendientes de revisión de dirección.
              </p>
            </div>
            <Button asChild variant="outline" size="sm"><Link to="/panel/seguimiento">Ir a Seguimiento</Link></Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
