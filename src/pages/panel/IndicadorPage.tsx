// Indicador — ficha, evolución y periodos con su análisis en una sola pantalla.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Lock, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { deleteMedicionIndicador, esAdminIndicadores, getCierresIndicadores, getIndicador } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { formatDate, getTodayInColombia } from '@/lib/dateUtils';
import {
  FORMULAS, FRECUENCIAS, conUnidad, etiquetaPeriodo, num, periodosDelAño, puedeRegistrar, textoMeta, type PeriodoIndicador,
} from '@/lib/indicadores';
import type { CierreIndicadores, Indicador } from '@/types/types';
import { GraficaIndicador } from '@/components/di/indicadores/GraficaIndicador';
import { IndicadorFormDialog } from '@/components/di/indicadores/IndicadorFormDialog';
import { MedicionDialog } from '@/components/di/indicadores/MedicionDialog';
import { SemaforoBadge } from '@/components/di/indicadores/SemaforoBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

function Dato({ titulo, valor }: { titulo: string; valor: string | null }) {
  if (!valor) return null;
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{titulo}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm">{valor}</dd>
    </div>
  );
}

export default function IndicadorPage() {
  const { indicadorId = '' } = useParams();
  const { profile } = useAuth();
  const [gestiona, setGestiona] = useState(false);
  const añoActual = Number(getTodayInColombia().slice(0, 4));
  const [indicador, setIndicador] = useState<Indicador | null>(null);
  const [cierres, setCierres] = useState<CierreIndicadores[]>([]);
  const [cargando, setCargando] = useState(true);
  const [añoElegido, setAño] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [registro, setRegistro] = useState<PeriodoIndicador | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [i, c, a] = await Promise.all([getIndicador(indicadorId), getCierresIndicadores(), esAdminIndicadores()]);
      setGestiona(a);
      setIndicador(i);
      setCierres(c);
    } catch (e) {
      toast.error('No se pudo cargar el indicador', { description: (e as Error).message });
    } finally {
      setCargando(false);
    }
  }, [indicadorId]);

  useEffect(() => { setCargando(true); setAño(null); void cargar(); }, [cargar]);

  const volver = (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/panel/indicadores"><ArrowLeft className="mr-1.5 h-4 w-4" /> Indicadores</Link>
    </Button>
  );

  if (cargando) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (!indicador) return <div className="space-y-4">{volver}<p className="text-sm text-muted-foreground">Este indicador no existe o fue eliminado.</p></div>;

  const i = indicador;
  const registra = puedeRegistrar(i, profile, gestiona);
  const primerAño = Math.min(añoActual, i.mediciones[0]?.año ?? Number(i.vigencia_inicio.slice(0, 4)));
  const años = Array.from({ length: añoActual - primerAño + 1 }, (_, k) => añoActual - k);
  // Toda la historia a la vista cuando cabe; las frecuencias cortas abren en el año actual.
  const año = añoElegido ?? (FRECUENCIAS[i.frecuencia].n <= 2 ? 'todos' : String(añoActual));
  const periodos = (año === 'todos' ? años : [Number(año)])
    .flatMap(a => periodosDelAño(i, a, cierres).reverse())
    .filter(p => año !== 'todos' || p.medicion || (i.activo && p.iniciado));

  const borrar = async (p: PeriodoIndicador) => {
    const etiqueta = etiquetaPeriodo(i.frecuencia, p.año, p.periodo);
    if (!p.medicion || !confirm(`¿Eliminar los datos y el análisis de ${etiqueta}? No se puede deshacer.`)) return;
    try {
      await deleteMedicionIndicador(p.medicion.id);
      toast.success(`${etiqueta} eliminado`);
      await cargar();
    } catch (e) {
      toast.error('No se pudo eliminar', { description: (e as Error).message });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {volver}
          <h2 className="mt-1 text-balance text-xl font-bold">{i.nombre}</h2>
          <p className="text-sm text-muted-foreground">{i.codigo} · {i.proceso.nombre}{!i.activo && ' · Inactivo'}</p>
        </div>
        {gestiona && <Button variant="outline" onClick={() => setEditando(true)}><Pencil className="mr-2 h-4 w-4" /> Editar ficha</Button>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <Card>
          <CardHeader><CardTitle className="text-base">Ficha</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-3">
              <Dato titulo="Fórmula" valor={FORMULAS[i.formula].texto(i.variables)} />
              <Dato titulo="Propósito" valor={i.proposito} />
              <Dato titulo="Descripción" valor={i.descripcion} />
              <div className="grid grid-cols-2 gap-3">
                <Dato titulo="Meta actual" valor={textoMeta(i.sentido, i.meta, i.unidad)} />
                <Dato titulo="Frecuencia" valor={FRECUENCIAS[i.frecuencia].etiqueta} />
                <Dato titulo="Responsable" valor={i.responsable?.nombre_completo ?? 'Sin asignar'} />
                <Dato titulo="Vigencia" valor={i.vigencia_fin ? `${formatDate(i.vigencia_inicio)} a ${formatDate(i.vigencia_fin)}` : `Desde ${formatDate(i.vigencia_inicio)}`} />
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Evolución{i.unidad && ` (${i.unidad})`}</CardTitle></CardHeader>
          <CardContent>
            {i.mediciones.length ? <GraficaIndicador indicador={i} />
              : <p className="py-14 text-center text-sm text-muted-foreground">La gráfica aparece al registrar el primer periodo.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <h3 className="font-semibold">Datos y análisis</h3>
            <Select value={año} onValueChange={setAño}>
              <SelectTrigger className="w-40" aria-label="Año"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los años</SelectItem>
                {años.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {periodos.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">El indicador no estaba vigente en ese año.</p>
          ) : (
            <ul className="divide-y">
              {periodos.map(p => {
                const m = p.medicion;
                const etiqueta = etiquetaPeriodo(i.frecuencia, p.año, p.periodo);
                const editable = registra && p.iniciado && !p.cerrado && (i.activo || !!m);
                return (
                  <li key={`${p.año}-${p.periodo}`} className="space-y-3 px-4 py-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="w-20 font-semibold tabular-nums">{etiqueta}</span>
                      {m ? (
                        <>
                          {m.resultado !== null && (
                            <span className="text-sm tabular-nums">
                              <strong className="text-base">{conUnidad(m.resultado, i.unidad)}</strong>
                              <span className="text-muted-foreground"> · Meta {textoMeta(i.sentido, m.meta, i.unidad)}</span>
                            </span>
                          )}
                          <SemaforoBadge cumplimiento={m.cumplimiento} />
                        </>
                      ) : (
                        <span className={p.pendiente ? 'text-sm font-medium text-secondary' : 'text-sm text-muted-foreground'}>
                          {p.pendiente ? 'Sin registrar' : p.cerrado || !i.activo ? 'Sin datos' : p.iniciado ? 'En curso' : 'Aún no comienza'}
                        </span>
                      )}
                      {p.cerrado && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" /> Cerrado</span>}
                      {editable && (
                        <span className="ml-auto flex gap-1">
                          <Button size="sm" variant={m ? 'outline' : 'default'} onClick={() => setRegistro(p)}>
                            {!m ? 'Registrar datos' : m.interpretacion ? 'Editar' : 'Agregar análisis'}
                          </Button>
                          {m && (
                            <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive hover:text-destructive" title="Eliminar periodo"
                              aria-label={`Eliminar ${etiqueta}`} onClick={() => borrar(p)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </span>
                      )}
                    </div>
                    {m && (
                      <dl className="grid gap-3 sm:grid-cols-2 sm:pl-24">
                        {i.formula !== 'valor' && !m.no_aplica && i.variables.map((v, k) => <Dato key={v + k} titulo={v} valor={num(m.valores[k])} />)}
                        <Dato titulo={m.analista ? `Interpretación (${m.analista})` : 'Interpretación'} valor={m.interpretacion ?? 'Sin análisis'} />
                        <Dato titulo="Acciones a tomar" valor={m.acciones} />
                        <Dato titulo="Observaciones" valor={m.observaciones} />
                        {m.soporte && (
                          <a href={m.soporte} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-end text-sm text-primary hover:underline">
                            Soporte <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </dl>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {editando && (
        <IndicadorFormDialog indicador={i} conMediciones={i.mediciones.length > 0} año={añoActual} onClose={() => setEditando(false)}
          onSaved={() => { setEditando(false); void cargar(); }} />
      )}
      {registro && (
        <MedicionDialog indicador={i} año={registro.año} periodo={registro.periodo} medicion={registro.medicion} puedeCambiarMeta={gestiona}
          onClose={() => setRegistro(null)} onSaved={() => { setRegistro(null); void cargar(); }} />
      )}
    </div>
  );
}
