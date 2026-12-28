// Indicadores — una sola pantalla: lo que falta por registrar, el semáforo del año
// y, para quien administra el módulo, la asignación de responsables.
// Administran: Rector, Admin General y líder de Gestión de Calidad. Registran:
// además, el responsable y el líder del proceso. La barrera real es RLS (00015).
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, MoreHorizontal, Pencil, Plus, Trash2, UserPlus, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteIndicador, esAdminIndicadores, getCierresIndicadores, getIndicador, getIndicadores, getPrimerAñoIndicadores,
} from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { getTodayInColombia } from '@/lib/dateUtils';
import {
  FRECUENCIAS, conUnidad, enVigencia, etiquetaPeriodo, periodosDelAño, puedeRegistrar, semaforo, textoMeta, type PeriodoIndicador,
} from '@/lib/indicadores';
import type { CierreIndicadores, Indicador } from '@/types/types';
import { StatTile } from '@/components/common/StatTile';
import { AsignarDialog } from '@/components/di/indicadores/AsignarDialog';
import { CierresDialog } from '@/components/di/indicadores/CierresDialog';
import { ImportarDialog } from '@/components/di/indicadores/ImportarDialog';
import { IndicadorFormDialog } from '@/components/di/indicadores/IndicadorFormDialog';
import { MedicionDialog } from '@/components/di/indicadores/MedicionDialog';
import { PeriodosAño, SemaforoBadge } from '@/components/di/indicadores/SemaforoBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

type Vista = 'todos' | 'pendiente' | 'verde' | 'amarillo' | 'rojo';
interface Registro { indicador: Indicador; periodo: PeriodoIndicador }

const FILTROS: { vista: Vista; etiqueta: string; icono: React.ElementType; tono: 'warning' | 'good' | 'critical' }[] = [
  { vista: 'pendiente', etiqueta: 'Por registrar', icono: Clock, tono: 'warning' },
  { vista: 'verde', etiqueta: 'Cumplen', icono: CheckCircle2, tono: 'good' },
  { vista: 'amarillo', etiqueta: 'En alerta', icono: AlertTriangle, tono: 'warning' },
  { vista: 'rojo', etiqueta: 'No cumplen', icono: XCircle, tono: 'critical' },
];
const PISTAS: Record<string, string> = {
  pendiente: 'Periodos que ya terminaron', verde: '90 % o más de la meta', amarillo: 'Entre 70 y 89,9 %', rojo: 'Menos del 70 %',
};
const MAX_PENDIENTES = 5;

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const mismo = (a: Registro, b: Registro) =>
  a.indicador.id === b.indicador.id && a.periodo.año === b.periodo.año && a.periodo.periodo === b.periodo.periodo;

export default function IndicadoresPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const añoActual = Number(getTodayInColombia().slice(0, 4));

  const [año, setAño] = useState(añoActual);
  const [lista, setLista] = useState<Indicador[] | null>(null);
  const [cierres, setCierres] = useState<CierreIndicadores[]>([]);
  const [administra, setAdministra] = useState(false);
  const [primerAño, setPrimerAño] = useState(añoActual);
  const [proceso, setProceso] = useState('todos');
  const [persona, setPersona] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>('todos');
  const [inactivos, setInactivos] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [todosPendientes, setTodosPendientes] = useState(false);

  const [form, setForm] = useState<{ indicador: Indicador | null; conMediciones: boolean } | null>(null);
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [asignando, setAsignando] = useState<Indicador[] | null>(null);
  const [verCierres, setVerCierres] = useState(false);
  const [importando, setImportando] = useState(false);

  // El año en curso trae también el anterior: lo que termina en diciembre se
  // registra en enero, y no debe desaparecer al cambiar de año.
  const desde = año === añoActual ? año - 1 : año;

  const cargar = useCallback(async () => {
    try {
      const [i, c, a, p] = await Promise.all([
        getIndicadores(desde === año ? [año] : [desde, año]), getCierresIndicadores(), esAdminIndicadores(), getPrimerAñoIndicadores(),
      ]);
      setLista(i);
      setCierres(c);
      setAdministra(a);
      setPrimerAño(Math.min(p ?? añoActual, añoActual));
      // Quien solo registra entra viendo lo suyo; se decide una vez.
      setPersona(actual => actual ?? (!a && i.some(x => x.responsable_id === profile?.id) ? 'mios' : 'todos'));
    } catch (e) {
      toast.error('No se pudieron cargar los indicadores', { description: (e as Error).message });
      setLista([]);
    }
  }, [año, desde, añoActual, profile?.id]);

  useEffect(() => { setLista(null); setMarcados(new Set()); void cargar(); }, [cargar]);

  const filas = (lista ?? []).map(i => ({
    i,
    periodos: periodosDelAño(i, año, cierres),
    pendientes: [...(desde === año ? [] : periodosDelAño(i, desde, cierres)), ...periodosDelAño(i, año, cierres)].filter(p => p.pendiente),
    ultima: [...i.mediciones].reverse().find(m => m.cumplimiento !== null),
    registra: puedeRegistrar(i, profile, administra),
  }));

  const enLista = filas
    // Uno desactivado sigue saliendo en los años en que sí se midió.
    .filter(({ i }) => inactivos || i.mediciones.some(m => m.año === año) || (i.activo && enVigencia(i, `${año}-01-01`, `${año}-12-31`)))
    .filter(({ i }) => proceso === 'todos' || i.proceso_id === proceso)
    .filter(({ i }) => !persona || persona === 'todos' || (persona === 'mios' ? i.responsable_id === profile?.id
      : persona === 'sin' ? !i.responsable_id : i.responsable_id === persona))
    .filter(({ i }) => normalizar(`${i.codigo} ${i.nombre} ${i.responsable?.nombre_completo ?? ''}`).includes(normalizar(busqueda.trim())));
  type Fila = (typeof filas)[number];
  const coincide = (f: Fila, v: Vista) => v === 'todos' || (v === 'pendiente' ? f.pendientes.length > 0
    : !!f.ultima && semaforo(f.ultima.cumplimiento!) === v);
  const visibles = enLista.filter(f => coincide(f, vista));

  const grupos = Array.from(new Set(visibles.map(f => f.i.proceso_id)))
    .map(id => ({ id, filas: visibles.filter(f => f.i.proceso_id === id) }))
    .sort((a, b) => a.filas[0].i.proceso.nombre.localeCompare(b.filas[0].i.proceso.nombre));

  // Lo que le toca a la persona, sin importar los filtros.
  const misPendientes: Registro[] = filas.filter(f => f.i.responsable_id === profile?.id)
    .flatMap(f => f.pendientes.map(periodo => ({ indicador: f.i, periodo })));
  const siguientes = registro && misPendientes.some(p => mismo(p, registro)) ? misPendientes.filter(p => !mismo(p, registro)) : [];

  const procesos = Array.from(new Map((lista ?? []).map(i => [i.proceso_id, i.proceso.nombre]))).sort((a, b) => a[1].localeCompare(b[1]));
  const personas = Array.from(new Map((lista ?? []).flatMap(i => (i.responsable && i.responsable_id !== profile?.id
    ? [[i.responsable_id!, i.responsable.nombre_completo] as [string, string]] : []))))
    .sort((a, b) => a[1].localeCompare(b[1]));
  const cargaPorPersona = new Map<string, number>();
  for (const i of lista ?? []) if (i.activo && i.responsable_id) cargaPorPersona.set(i.responsable_id, (cargaPorPersona.get(i.responsable_id) ?? 0) + 1);

  // Solo lo que está a la vista: nada se asigna sin que se vea marcado.
  const elegidos = visibles.filter(f => marcados.has(f.i.id)).map(f => f.i);
  const marcar = (ids: string[], valor: boolean) => {
    const nuevo = new Set(marcados);
    for (const id of ids) if (valor) nuevo.add(id); else nuevo.delete(id);
    setMarcados(nuevo);
  };
  const estadoMarca = (fs: Fila[]) => {
    const n = fs.filter(f => marcados.has(f.i.id)).length;
    return n === 0 ? false : n === fs.length ? true : 'indeterminate';
  };

  const exportar = async () => {
    try {
      const { exportarIndicadores } = await import('@/lib/indicadoresArchivo');
      const ids = new Set(visibles.map(v => v.i.id));
      await exportarIndicadores((await getIndicadores()).filter(i => ids.has(i.id)));
    } catch (e) {
      toast.error('No se pudo exportar', { description: (e as Error).message });
    }
  };

  // El listado no trae todos los años: hay que mirar toda la historia.
  const conHistoria = async (id: string, accion: (total: number) => void) => {
    try {
      accion((await getIndicador(id))?.mediciones.length ?? 0);
    } catch (e) {
      toast.error('No se pudo abrir el indicador', { description: (e as Error).message });
    }
  };

  const eliminar = (i: Indicador) => conHistoria(i.id, async total => {
    if (!confirm(`¿Eliminar "${i.nombre}"?${total ? ` Se borrarán también sus ${total} mediciones de todos los años. Para conservarlas, desactívalo en «Editar ficha».` : ''} No se puede deshacer.`)) return;
    try {
      await deleteIndicador(i.id);
      toast.success('Indicador eliminado');
      await cargar();
    } catch (e) {
      toast.error('No se pudo eliminar', { description: (e as Error).message });
    }
  });

  const guardado = (seguir: boolean) => {
    setRegistro(seguir ? siguientes[0] ?? null : null);
    void cargar();
  };

  const columnas = cn('lg:grid lg:items-center lg:gap-4',
    administra ? 'lg:grid-cols-[1rem_minmax(0,1fr)_11rem_10rem_11rem_2.25rem]' : 'lg:grid-cols-[minmax(0,1fr)_11rem_10rem_11rem]');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Input className="w-56" placeholder="Buscar indicador…" aria-label="Buscar indicador" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          <Select value={String(año)} onValueChange={v => setAño(Number(v))}>
            <SelectTrigger className="w-24" aria-label="Año"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Array.from({ length: añoActual - primerAño + 1 }, (_, k) => añoActual - k).map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={proceso} onValueChange={setProceso}>
            <SelectTrigger className="w-56" aria-label="Proceso"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los procesos</SelectItem>
              {procesos.map(([id, nombre]) => <SelectItem key={id} value={id}>{nombre}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={persona ?? 'todos'} onValueChange={setPersona}>
            <SelectTrigger className="w-52" aria-label="Responsable"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los responsables</SelectItem>
              <SelectItem value="mios">A mi cargo</SelectItem>
              <SelectItem value="sin">Sin responsable</SelectItem>
              {personas.map(([id, nombre]) => <SelectItem key={id} value={id}>{nombre}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          {administra && <Button onClick={() => setForm({ indicador: null, conMediciones: false })}><Plus className="mr-2 h-4 w-4" /> Crear indicador</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Más opciones" title="Más opciones"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuCheckboxItem checked={inactivos} onCheckedChange={setInactivos}>Mostrar inactivos</DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!visibles.length} onSelect={exportar}>Exportar a Excel</DropdownMenuItem>
              {administra && (
                <>
                  <DropdownMenuItem onSelect={() => setImportando(true)}>Importar desde archivo</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setVerCierres(true)}>Cierre de semestres</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {misPendientes.length > 0 && (
        <Card className="border-secondary/50">
          <CardContent className="p-0">
            <h2 className="flex items-center gap-2 px-4 pt-4 font-semibold">
              <Clock className="h-4 w-4 text-secondary" />
              Te {misPendientes.length === 1 ? 'falta 1 periodo' : `faltan ${misPendientes.length} periodos`} por registrar
            </h2>
            <ul className="mt-2 divide-y">
              {(todosPendientes ? misPendientes : misPendientes.slice(0, MAX_PENDIENTES)).map(p => (
                <li key={`${p.indicador.id}-${p.periodo.año}-${p.periodo.periodo}`} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-20 shrink-0 text-sm font-semibold tabular-nums">{etiquetaPeriodo(p.indicador.frecuencia, p.periodo.año, p.periodo.periodo)}</span>
                  <span className="min-w-0 flex-1 text-sm">{p.indicador.nombre}</span>
                  <Button size="sm" onClick={() => setRegistro(p)}>Registrar</Button>
                </li>
              ))}
            </ul>
            {misPendientes.length > MAX_PENDIENTES && (
              <Button variant="ghost" size="sm" className="m-2" onClick={() => setTodosPendientes(!todosPendientes)}>
                {todosPendientes ? 'Ver menos' : `Ver los ${misPendientes.length}`}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {FILTROS.map(({ vista: v, etiqueta, icono, tono }) => !lista ? <Skeleton key={v} className="h-24" /> : (
          <button key={v} type="button" aria-pressed={vista === v} title={vista === v ? 'Quitar el filtro' : `Ver solo: ${etiqueta.toLowerCase()}`}
            onClick={() => setVista(vista === v ? 'todos' : v)}
            className={cn('rounded-xl text-left transition [&>div]:h-full hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              vista === v && 'ring-2 ring-primary', vista !== 'todos' && vista !== v && 'opacity-60')}>
            <StatTile icon={icono} label={etiqueta} hint={PISTAS[v]} tone={tono}
              value={enLista.filter(f => coincide(f, v)).length} />
          </button>
        ))}
      </div>

      {!lista ? <Skeleton className="h-64" /> : visibles.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center text-sm text-muted-foreground">
            <p>{lista.length ? 'Ningún indicador coincide con los filtros.' : 'Aún no hay indicadores.'}</p>
            {!lista.length && administra && <p className="mt-1">Usa «Crear indicador», o «Importar desde archivo» en el menú de opciones.</p>}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="flex items-center gap-3 border-b px-4 py-3 text-sm text-muted-foreground">
              {administra && (
                <Checkbox checked={estadoMarca(visibles)} aria-label="Seleccionar todos los indicadores de la lista"
                  onCheckedChange={v => marcar(visibles.map(f => f.i.id), v === true)} />
              )}
              <span>
                {visibles.length === 1 ? '1 indicador' : `${visibles.length} indicadores`}
                {administra && ' · marca varios para asignarlos a una persona'}
              </span>
            </div>
            {grupos.map(g => {
              const medidos = g.filas.filter(f => f.ultima);
              return (
                <section key={g.id}>
                  <div className="flex items-center gap-3 border-b bg-muted/60 px-4 py-2">
                    {administra && (
                      <Checkbox checked={estadoMarca(g.filas)} aria-label={`Seleccionar los indicadores de ${g.filas[0].i.proceso.nombre}`}
                        onCheckedChange={v => marcar(g.filas.map(f => f.i.id), v === true)} />
                    )}
                    <h3 className="min-w-0 flex-1 text-sm font-semibold">{g.filas[0].i.proceso.nombre}</h3>
                    {medidos.length > 0 && (
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {medidos.filter(f => semaforo(f.ultima!.cumplimiento!) === 'verde').length} de {medidos.length} cumplen
                      </span>
                    )}
                  </div>
                  <ul className="divide-y border-b">
                    {g.filas.map(({ i, periodos, ultima, registra }) => (
                      <li key={i.id} className={cn('relative space-y-2 px-4 py-3 lg:space-y-0', columnas, administra && 'pl-11 lg:pl-4', marcados.has(i.id) && 'bg-primary/5')}>
                        {administra && (
                          <Checkbox className="absolute left-4 top-4 lg:static" checked={marcados.has(i.id)} aria-label={`Seleccionar ${i.nombre}`}
                            onCheckedChange={v => marcar([i.id], v === true)} />
                        )}
                        <div className={cn('min-w-0', administra && 'pr-10 lg:pr-0')}>
                          <Link to={`/panel/indicadores/${i.id}`} className="font-medium hover:underline">{i.nombre}</Link>
                          <p className="text-xs text-muted-foreground">
                            {i.codigo} · {FRECUENCIAS[i.frecuencia].etiqueta}{!i.activo && ' · Inactivo'}
                          </p>
                        </div>
                        <PeriodosAño indicador={i} periodos={periodos}
                          onElegir={registra ? periodo => setRegistro({ indicador: i, periodo }) : undefined} />
                        <div className="text-sm tabular-nums">
                          {ultima ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-semibold">{conUnidad(ultima.resultado!, i.unidad)}</span>
                              <SemaforoBadge cumplimiento={ultima.cumplimiento} />
                              <span className="w-full text-xs text-muted-foreground">
                                {etiquetaPeriodo(i.frecuencia, ultima.año, ultima.periodo)} · Meta {textoMeta(i.sentido, ultima.meta, i.unidad)}
                              </span>
                            </div>
                          ) : <span className="text-xs text-muted-foreground">Sin resultados</span>}
                        </div>
                        {administra ? (
                          <button type="button" onClick={() => setAsignando([i])} title="Cambiar responsable"
                            className={cn('flex max-w-full items-center gap-1.5 text-left text-sm hover:underline', !i.responsable && 'text-secondary')}>
                            <UserPlus className="h-3.5 w-3.5 shrink-0" /> {i.responsable?.nombre_completo ?? 'Asignar'}
                          </button>
                        ) : <span className="block text-sm text-muted-foreground">{i.responsable?.nombre_completo ?? 'Sin responsable'}</span>}
                        {administra && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" className="absolute right-2 top-1 h-9 w-9 lg:static" aria-label={`Opciones de ${i.nombre}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => conHistoria(i.id, total => setForm({ indicador: i, conMediciones: total > 0 }))}>
                                <Pencil className="mr-2 h-4 w-4" /> Editar ficha
                              </DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => eliminar(i)}>
                                <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2.5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-primary" /> Cumple</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-secondary" /> En alerta</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-destructive" /> No cumple</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded ring-1 ring-inset ring-secondary" /> Sin registrar</span>
              <span>Haz clic en un periodo para registrar sus datos.</span>
            </div>
          </CardContent>
        </Card>
      )}

      {elegidos.length > 0 && (
        <div className="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center gap-3 rounded-xl border bg-background px-4 py-2.5 shadow-lg" role="status">
          <span className="text-sm font-medium">{elegidos.length === 1 ? '1 seleccionado' : `${elegidos.length} seleccionados`}</span>
          <Button size="sm" onClick={() => setAsignando(elegidos)}><UserPlus className="mr-2 h-4 w-4" /> Asignar responsable</Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Quitar la selección" onClick={() => setMarcados(new Set())}><X className="h-4 w-4" /></Button>
        </div>
      )}

      {registro && (
        <MedicionDialog key={`${registro.indicador.id}-${registro.periodo.año}-${registro.periodo.periodo}`}
          indicador={registro.indicador} año={registro.periodo.año} periodo={registro.periodo.periodo} medicion={registro.periodo.medicion}
          puedeCambiarMeta={administra} siguientes={siguientes.length} onClose={() => setRegistro(null)} onSaved={guardado} />
      )}
      {asignando && (
        <AsignarDialog elegidos={asignando} cargaPorPersona={cargaPorPersona} onClose={() => setAsignando(null)}
          onSaved={() => { setAsignando(null); setMarcados(new Set()); void cargar(); }} />
      )}
      {form && (
        <IndicadorFormDialog indicador={form.indicador} conMediciones={form.conMediciones} año={año} onClose={() => setForm(null)}
          onSaved={id => {
            if (!form.indicador) { navigate(`/panel/indicadores/${id}`); return; }
            setForm(null);
            void cargar();
          }} />
      )}
      {verCierres && <CierresDialog cierres={cierres} primerAño={primerAño} onClose={() => setVerCierres(false)} onChange={cargar} />}
      {importando && <ImportarDialog cierres={cierres} onClose={() => setImportando(false)} onSaved={() => { setImportando(false); void cargar(); }} />}
    </div>
  );
}
