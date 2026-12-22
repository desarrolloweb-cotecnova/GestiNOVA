// Evaluación de Desempeño — listado por periodo. RLS (00014) decide qué llega:
// la propia, las del equipo, las del proceso (líder) o todas (Talento Humano y Rector).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CalendarPlus, CheckCircle2, ClipboardCheck, Clock, FileSpreadsheet, Pencil, Settings2, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { deleteEvaluacionDesempeno, getEvaluacionesDesempeno, getPeriodosDesempeno } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayInColombia } from '@/lib/dateUtils';
import { ETAPAS, NIVELES, actaFirmada, nota, situacion, vencida } from '@/lib/desempeno';
import type { EvaluacionDesempeno, NivelDesempeno, PeriodoDesempeno } from '@/types/types';
import { StatTile } from '@/components/common/StatTile';
import { AgregarColaboradoresDialog, EditarAsignacionDialog } from '@/components/di/desempeno/AsignarDialogs';
import { NivelBadge } from '@/components/di/desempeno/comunes';
import { PeriodoDialog } from '@/components/di/desempeno/PeriodoDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Vista = 'mia' | 'equipo' | 'todas';

async function exportarExcel(periodo: PeriodoDesempeno, lista: EvaluacionDesempeno[]) {
  const XLSX = await import('xlsx');
  const hoja = XLSX.utils.json_to_sheet(lista.map(e => {
    const final = actaFirmada(e, 3); // antes de la firma el resultado es provisional
    return {
      Colaborador: e.evaluado_nombre, Cargo: e.evaluado_cargo ?? '', Proceso: e.proceso_nombre ?? '', 'Jefe inmediato': e.jefe_nombre,
      KPI: e.aplica_kpi ? 'Sí' : 'No', Etapa: ETAPAS[e.etapa - 1].titulo, Situación: situacion(e),
      Calificación: final ? Number(e.resultado) : '', Nivel: final && e.nivel ? NIVELES[e.nivel].etiqueta : '',
      Fortalezas: final ? e.fortalezas ?? '' : '', 'Aspectos a mejorar': final ? e.aspectos_mejorar ?? '' : '',
      'Necesidades de formación': final ? e.necesidades_formacion ?? '' : '',
    };
  }));
  hoja['!cols'] = [30, 26, 32, 30, 6, 20, 28, 12, 16, 45, 45, 45].map(wch => ({ wch }));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Evaluaciones');
  XLSX.writeFile(libro, `Evaluacion_desempeno_${periodo.nombre.replace(/[^\p{L}\p{N}]+/gu, '_')}.xlsx`);
}

export default function DesempenoPage() {
  const { profile, gestionaDesempeno } = useAuth();
  const [periodos, setPeriodos] = useState<PeriodoDesempeno[] | null>(null);
  const [periodoId, setPeriodoId] = useState('');
  const [lista, setLista] = useState<EvaluacionDesempeno[] | null>(null);
  const [vistaElegida, setVista] = useState<Vista | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [formPeriodo, setFormPeriodo] = useState<{ periodo: PeriodoDesempeno | null } | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [editando, setEditando] = useState<EvaluacionDesempeno | null>(null);

  const cargarPeriodos = useCallback(async (elegir?: string) => {
    try {
      const p = await getPeriodosDesempeno();
      const hoy = getTodayInColombia();
      setPeriodos(p);
      // El vigente o, si no hay, el más reciente.
      setPeriodoId(actual => elegir ?? (actual || (p.find(x => x.fecha_inicio <= hoy && hoy <= x.fecha_fin) ?? p[0])?.id || ''));
    } catch (e) {
      setPeriodos([]);
      toast.error('No se pudieron cargar los periodos', { description: (e as Error).message });
    }
  }, []);
  const cargar = useCallback(async () => {
    if (!periodoId) return;
    try {
      setLista(await getEvaluacionesDesempeno(periodoId));
    } catch (e) {
      setLista([]);
      toast.error('No se pudieron cargar las evaluaciones', { description: (e as Error).message });
    }
  }, [periodoId]);
  useEffect(() => { void cargarPeriodos(); }, [cargarPeriodos]);
  useEffect(() => { setLista(null); void cargar(); }, [cargar]);

  const periodo = periodos?.find(p => p.id === periodoId) ?? null;
  const esLider = profile?.role === 'lider';
  const porVista = useMemo<Record<Vista, EvaluacionDesempeno[]>>(() => ({
    mia: (lista ?? []).filter(e => e.evaluado_id === profile?.id),
    equipo: (lista ?? []).filter(e => e.jefe_id === profile?.id),
    todas: lista ?? [],
  }), [lista, profile?.id]);
  const vistas: { id: Vista; texto: string }[] = [
    ...(gestionaDesempeno || esLider ? [{ id: 'todas' as const, texto: gestionaDesempeno ? 'Institución' : 'Mi proceso' }] : []),
    ...(porVista.equipo.length ? [{ id: 'equipo' as const, texto: 'Mi equipo' }] : []),
    ...(profile?.role !== 'rector' ? [{ id: 'mia' as const, texto: 'Mi evaluación' }] : []),
  ];
  const vista = vistas.some(v => v.id === vistaElegida) ? vistaElegida! : vistas[0]?.id ?? 'mia';
  // El líder también recibe las de su equipo de otros procesos: no son "su proceso".
  const base = vista === 'todas' && !gestionaDesempeno ? porVista.todas.filter(e => e.proceso_id === profile?.proceso_id) : porVista[vista];
  const q = busqueda.trim().toLowerCase();
  const visibles = base.filter(e => !q || [e.evaluado_nombre, e.jefe_nombre, e.proceso_nombre, e.evaluado_cargo].some(v => v?.toLowerCase().includes(q)));

  const cerradas = base.filter(e => actaFirmada(e, 3));
  const vencidas = periodo ? base.filter(e => vencida(e, periodo)).length : 0;
  const niveles = (Object.keys(NIVELES) as NivelDesempeno[]).map(n => `${cerradas.filter(e => e.nivel === n).length} ${NIVELES[n].etiqueta.toLowerCase()}`);

  const eliminar = async (e: EvaluacionDesempeno) => {
    if (!confirm(`¿Eliminar la evaluación de ${e.evaluado_nombre}? Se perderá lo que se haya escrito.`)) return;
    try {
      await deleteEvaluacionDesempeno(e.id);
      toast.success('Evaluación eliminada');
      await cargar();
    } catch (err) {
      toast.error('No se pudo eliminar', { description: (err as Error).message });
    }
  };

  if (!periodos) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-64" /></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {periodos.length > 0 && (
            <Select value={periodoId} onValueChange={setPeriodoId}>
              <SelectTrigger className="w-44" aria-label="Periodo de evaluación"><SelectValue /></SelectTrigger>
              <SelectContent>{periodos.map(p => <SelectItem key={p.id} value={p.id}>Periodo {p.nombre}</SelectItem>)}</SelectContent>
            </Select>
          )}
          {gestionaDesempeno && periodo && (
            <Button size="icon" variant="ghost" aria-label="Editar periodo" title="Editar periodo" onClick={() => setFormPeriodo({ periodo })}><Settings2 className="h-4 w-4" /></Button>
          )}
        </div>
        {gestionaDesempeno && (
          <div className="flex flex-wrap gap-2">
            {periodo && !!lista?.length && (
              <Button variant="outline" onClick={() => void exportarExcel(periodo, lista).catch(() => toast.error('No se pudo generar el Excel'))}>
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel
              </Button>
            )}
            <Button variant={periodo ? 'outline' : 'default'} onClick={() => setFormPeriodo({ periodo: null })}><CalendarPlus className="mr-2 h-4 w-4" /> Crear periodo</Button>
            {periodo && <Button onClick={() => setAgregando(true)}><UserPlus className="mr-2 h-4 w-4" /> Agregar colaboradores</Button>}
          </div>
        )}
      </div>

      {!periodo ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-14 text-center">
          <Award className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">Aún no hay periodos de evaluación</p>
          <p className="text-sm text-muted-foreground">{gestionaDesempeno ? 'Crea el primero para agregar a los colaboradores.' : 'Talento Humano te avisará cuando se abra el primero.'}</p>
        </CardContent></Card>
      ) : !lista ? <Skeleton className="h-64" /> : (
        <>
          {vistas.length > 1 && (
            <Tabs value={vista} onValueChange={v => setVista(v as Vista)}>
              <TabsList>{vistas.map(v => <TabsTrigger key={v.id} value={v.id}>{v.texto}</TabsTrigger>)}</TabsList>
            </Tabs>
          )}

          {vista !== 'mia' && base.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile icon={Users} label="Colaboradores" value={base.length} />
              <StatTile icon={ClipboardCheck} label="Compromisos firmados" value={base.filter(e => e.etapa > 1).length} hint={`de ${base.length}`} tone="good" />
              <StatTile icon={CheckCircle2} label="Evaluaciones finales" value={cerradas.length} hint={cerradas.length ? niveles.join(', ') : `de ${base.length}`} tone="good" />
              <StatTile icon={Clock} label="Actas vencidas" value={vencidas} tone={vencidas ? 'critical' : 'default'} />
            </div>
          )}

          <Card>
            <CardContent className="p-0">
              {vista !== 'mia' && base.length > 5 && (
                <div className="border-b p-3">
                  <Input className="sm:w-80" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar persona, jefe o proceso" aria-label="Buscar evaluaciones" />
                </div>
              )}
              {visibles.length === 0 ? (
                <p className="py-14 text-center text-sm text-muted-foreground">
                  {q ? 'Sin resultados.' : vista === 'mia' ? 'Todavía no tienes una evaluación en este periodo.'
                    : gestionaDesempeno ? 'Este periodo no tiene colaboradores. Agrégalos para empezar.' : 'No hay evaluaciones en este periodo.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-48">Colaborador</TableHead><TableHead>Jefe inmediato</TableHead>
                        <TableHead>Etapa</TableHead><TableHead>Resultado</TableHead><TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibles.map(e => (
                        <TableRow key={e.id}>
                          <TableCell>
                            <p className="font-medium">{e.evaluado_nombre} {e.aplica_kpi && <Badge variant="outline" className="ml-1">KPI</Badge>}</p>
                            <p className="text-xs text-muted-foreground">{[e.evaluado_cargo, e.proceso_nombre].filter(Boolean).join(' · ')}</p>
                          </TableCell>
                          <TableCell className="text-sm">{e.jefe_nombre}</TableCell>
                          <TableCell>
                            <p className="whitespace-nowrap text-sm">{e.etapa}. {ETAPAS[e.etapa - 1].titulo}</p>
                            <p className="whitespace-nowrap text-xs text-muted-foreground">
                              {situacion(e)}{vencida(e, periodo) && <span className="font-medium text-destructive"> · Vencida</span>}
                            </p>
                          </TableCell>
                          <TableCell>
                            {e.nivel && actaFirmada(e, 3)
                              ? <span className="flex items-center gap-2 tabular-nums">{nota(e.resultado)} <NivelBadge nivel={e.nivel} /></span>
                              : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              <Button asChild size="sm" variant="outline"><Link to={`/panel/desempeno/${e.id}`}>Abrir</Link></Button>
                              {gestionaDesempeno && e.evaluado_id !== profile?.id && (
                                <>
                                  {(e.estado === 'borrador' || e.estado === 'por_aceptar') && (
                                    <Button size="icon" variant="ghost" title="Cambiar jefe inmediato o KPI" aria-label={`Cambiar asignación de ${e.evaluado_nombre}`}
                                      onClick={() => setEditando(e)}><Pencil className="h-4 w-4" /></Button>
                                  )}
                                  {e.etapa === 1 && e.estado === 'borrador' && (
                                    <Button size="icon" variant="ghost" title="Eliminar" aria-label={`Eliminar evaluación de ${e.evaluado_nombre}`}
                                      className="text-destructive hover:text-destructive" onClick={() => void eliminar(e)}><Trash2 className="h-4 w-4" /></Button>
                                  )}
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {formPeriodo && (
        <PeriodoDialog periodo={formPeriodo.periodo} onClose={() => setFormPeriodo(null)}
          onSaved={id => { setFormPeriodo(null); void cargarPeriodos(id); }} />
      )}
      {agregando && periodo && lista && (
        <AgregarColaboradoresDialog periodo={periodo} existentes={lista} onClose={() => setAgregando(false)}
          onSaved={() => { setAgregando(false); void cargar(); }} />
      )}
      {editando && (
        <EditarAsignacionDialog evaluacion={editando} onClose={() => setEditando(null)}
          onSaved={() => { setEditando(null); void cargar(); }} />
      )}
    </div>
  );
}
