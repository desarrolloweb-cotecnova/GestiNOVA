// Indicadores — listado de un año con el semáforo de cada periodo.
// Ficha: planeadores y líder (su proceso). Datos: además, el responsable.
// Cierre de semestres: Rector y Admin General. La barrera real es RLS (00015).
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, FileSpreadsheet, FileUp, Gauge, Lock, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { deleteIndicador, getCierresIndicadores, getIndicador, getIndicadores } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayInColombia } from '@/lib/dateUtils';
import { FRECUENCIAS, conUnidad, enVigencia, etiquetaPeriodo, periodosDelAño, semaforo, textoMeta } from '@/lib/indicadores';
import { pct } from '@/lib/planesOperativos';
import type { CierreIndicadores, Indicador } from '@/types/types';
import { StatTile } from '@/components/common/StatTile';
import { CierresDialog, PRIMER_AÑO } from '@/components/di/indicadores/CierresDialog';
import { ImportarDialog } from '@/components/di/indicadores/ImportarDialog';
import { IndicadorFormDialog } from '@/components/di/indicadores/IndicadorFormDialog';
import { PeriodosAño, SemaforoBadge } from '@/components/di/indicadores/SemaforoBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function IndicadoresPage() {
  const { profile, isPlanner, isFullAccess } = useAuth();
  const navigate = useNavigate();
  const añoActual = Number(getTodayInColombia().slice(0, 4));

  const [año, setAño] = useState(añoActual);
  const [lista, setLista] = useState<Indicador[] | null>(null);
  const [cierres, setCierres] = useState<CierreIndicadores[]>([]);
  const [filtro, setFiltro] = useState('todos');
  const [estado, setEstado] = useState<'vigentes' | 'todos'>('vigentes');
  const [busqueda, setBusqueda] = useState('');
  const [form, setForm] = useState<{ indicador: Indicador | null; conMediciones: boolean } | null>(null);
  const [verCierres, setVerCierres] = useState(false);
  const [importando, setImportando] = useState(false);

  const esLiderDe = (procesoId: string) => profile?.role === 'lider' && profile.proceso_id === procesoId;
  const puedeCrear = isPlanner || (profile?.role === 'lider' && !!profile.proceso_id);

  const cargar = useCallback(async () => {
    try {
      const [i, c] = await Promise.all([getIndicadores(año), getCierresIndicadores()]);
      setLista(i);
      setCierres(c);
    } catch (e) {
      toast.error('No se pudieron cargar los indicadores', { description: (e as Error).message });
      setLista([]);
    }
  }, [año]);

  useEffect(() => { setLista(null); void cargar(); }, [cargar]);

  const años = Array.from({ length: añoActual - PRIMER_AÑO + 1 }, (_, k) => añoActual - k);
  const procesos = Array.from(new Map((lista ?? []).map(i => [i.proceso_id, i.proceso.nombre]))).sort((a, b) => a[1].localeCompare(b[1]));
  const visibles = (lista ?? [])
    // Uno desactivado sigue saliendo en los años en que sí se midió.
    .filter(i => estado === 'todos' || i.mediciones.length > 0 || (i.activo && enVigencia(i, `${año}-01-01`, `${año}-12-31`)))
    .filter(i => filtro === 'todos' || (filtro === 'mios' ? i.responsable_id === profile?.id : i.proceso_id === filtro))
    .filter(i => normalizar(`${i.codigo} ${i.nombre} ${i.responsable?.nombre_completo ?? ''}`).includes(normalizar(busqueda.trim())))
    .map(i => ({ i, periodos: periodosDelAño(i, año, cierres), ultima: i.mediciones[i.mediciones.length - 1] }));

  const medidos = visibles.filter(v => v.ultima);
  const promedio = medidos.reduce((s, v) => s + Number(v.ultima.cumplimiento), 0) / medidos.length;
  const cumplen = medidos.filter(v => semaforo(v.ultima.cumplimiento) === 'verde').length;
  const pendientes = visibles.reduce((s, v) => s + v.periodos.filter(p => p.pendiente).length, 0);

  const exportar = async () => {
    try {
      const { exportarIndicadores } = await import('@/lib/indicadoresArchivo');
      const elegidos = new Set(visibles.map(v => v.i.id));
      await exportarIndicadores((await getIndicadores()).filter(i => elegidos.has(i.id)));
    } catch (e) {
      toast.error('No se pudo exportar', { description: (e as Error).message });
    }
  };

  // El listado solo trae las mediciones del año: hay que mirar toda la historia.
  const conHistoria = async (id: string, accion: (total: number) => void) => {
    try {
      accion((await getIndicador(id))?.mediciones.length ?? 0);
    } catch (e) {
      toast.error('No se pudo abrir el indicador', { description: (e as Error).message });
    }
  };

  const eliminar = (i: Indicador) => conHistoria(i.id, async total => {
    if (total > 0 && !isFullAccess) {
      toast.error('Ya tiene mediciones: desactívalo, o pide a Rectoría o al Admin General que lo elimine');
      return;
    }
    if (!confirm(`¿Eliminar "${i.nombre}"?${total ? ` Se borrarán también sus ${total} mediciones de todos los años.` : ''} No se puede deshacer.`)) return;
    try {
      await deleteIndicador(i.id);
      toast.success('Indicador eliminado');
      await cargar();
    } catch (e) {
      toast.error('No se pudo eliminar', { description: (e as Error).message });
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Select value={String(año)} onValueChange={v => setAño(Number(v))}>
            <SelectTrigger className="w-24" aria-label="Año"><SelectValue /></SelectTrigger>
            <SelectContent>{años.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={filtro} onValueChange={setFiltro}>
            <SelectTrigger className="w-60" aria-label="Proceso"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los procesos</SelectItem>
              <SelectItem value="mios">A mi cargo</SelectItem>
              {procesos.map(([id, nombre]) => <SelectItem key={id} value={id}>{nombre}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={estado} onValueChange={v => setEstado(v as 'vigentes' | 'todos')}>
            <SelectTrigger className="w-44" aria-label="Estado"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="vigentes">Vigentes en {año}</SelectItem>
              <SelectItem value="todos">Incluir inactivos</SelectItem>
            </SelectContent>
          </Select>
          <Input className="w-52" placeholder="Buscar indicador…" aria-label="Buscar indicador" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {visibles.length > 0 && <Button variant="outline" onClick={exportar}><FileSpreadsheet className="mr-2 h-4 w-4" /> Exportar</Button>}
          {isPlanner && <Button variant="outline" onClick={() => setImportando(true)}><FileUp className="mr-2 h-4 w-4" /> Importar</Button>}
          {isFullAccess && <Button variant="outline" onClick={() => setVerCierres(true)}><Lock className="mr-2 h-4 w-4" /> Cierres</Button>}
          {puedeCrear && <Button onClick={() => setForm({ indicador: null, conMediciones: false })}><Plus className="mr-2 h-4 w-4" /> Crear indicador</Button>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!lista ? [0, 1, 2, 3].map(k => <Skeleton key={k} className="h-24" />) : (
          <>
            <StatTile icon={Gauge} label="Indicadores" value={visibles.length} hint={`${medidos.length} con datos en ${año}`} />
            <StatTile icon={TrendingUp} label="Cumplimiento promedio" value={medidos.length ? pct(promedio) : '—'} hint="Última medición de cada indicador" />
            <StatTile icon={CheckCircle2} label="Cumplen" value={cumplen} hint={`de ${medidos.length} medidos (90 % o más)`} tone="good" />
            <StatTile icon={Clock} label="Periodos sin registrar" value={pendientes} hint="Ya terminaron y no tienen datos" tone={pendientes ? 'warning' : 'default'} />
          </>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {!lista ? <Skeleton className="m-6 h-40" /> : visibles.length === 0 ? (
            <div className="py-14 text-center text-sm text-muted-foreground">
              <p>{lista.length ? 'Ningún indicador coincide con los filtros.' : 'Aún no hay indicadores.'}</p>
              {!lista.length && puedeCrear && <p className="mt-1">Usa «Crear indicador»{isPlanner && ' o «Importar»'} para agregar los primeros.</p>}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-64">Indicador</TableHead>
                    <TableHead className="min-w-36">Responsable</TableHead>
                    <TableHead>Periodos {año}</TableHead>
                    <TableHead className="min-w-36">Último resultado</TableHead>
                    <TableHead>Cumplimiento</TableHead>
                    <TableHead><span className="sr-only">Acciones</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map(({ i, periodos, ultima }) => (
                    <TableRow key={i.id}>
                      <TableCell>
                        <Link to={`/panel/indicadores/${i.id}`} className="font-medium hover:underline">{i.nombre}</Link>
                        {!i.activo && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Inactivo</span>}
                        <p className="text-xs text-muted-foreground">{i.codigo} · {i.proceso.nombre} · {FRECUENCIAS[i.frecuencia].etiqueta}</p>
                      </TableCell>
                      <TableCell>{i.responsable?.nombre_completo ?? <span className="text-destructive">Sin responsable</span>}</TableCell>
                      <TableCell><PeriodosAño indicador={i} periodos={periodos} /></TableCell>
                      <TableCell className="tabular-nums">
                        {ultima ? (
                          <>
                            <span className="font-semibold">{conUnidad(ultima.resultado, i.unidad)}</span>
                            <p className="text-xs text-muted-foreground">
                              {etiquetaPeriodo(i.frecuencia, ultima.año, ultima.periodo)} · Meta {textoMeta(i.sentido, ultima.meta, i.unidad)}
                            </p>
                          </>
                        ) : <span className="text-xs text-muted-foreground">Sin datos</span>}
                      </TableCell>
                      <TableCell>{ultima && <SemaforoBadge cumplimiento={ultima.cumplimiento} />}</TableCell>
                      <TableCell>
                        {(isPlanner || esLiderDe(i.proceso_id)) && (
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" title="Editar ficha" aria-label={`Editar ${i.nombre}`}
                              onClick={() => conHistoria(i.id, total => setForm({ indicador: i, conMediciones: total > 0 }))}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" title="Eliminar" aria-label={`Eliminar ${i.nombre}`}
                              className="text-destructive hover:text-destructive" onClick={() => eliminar(i)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {visibles.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-primary" /> Cumple (90 % o más)</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-secondary" /> En alerta (70 a 89,9 %)</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-destructive" /> No cumple (menos de 70 %)</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded ring-1 ring-inset ring-secondary" /> Sin registrar</span>
            </div>
          )}
        </CardContent>
      </Card>

      {form && (
        <IndicadorFormDialog indicador={form.indicador} conMediciones={form.conMediciones} año={año} onClose={() => setForm(null)}
          onSaved={id => {
            if (!form.indicador) { navigate(`/panel/indicadores/${id}`); return; }
            setForm(null);
            void cargar();
          }} />
      )}
      {verCierres && <CierresDialog cierres={cierres} onClose={() => setVerCierres(false)} onChange={cargar} />}
      {importando && <ImportarDialog cierres={cierres} onClose={() => setImportando(false)} onSaved={() => { setImportando(false); void cargar(); }} />}
    </div>
  );
}
