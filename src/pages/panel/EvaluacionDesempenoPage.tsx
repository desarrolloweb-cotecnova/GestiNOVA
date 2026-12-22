// Una evaluación de desempeño: sus tres actas, las firmas y la bitácora.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { calcularDesempeno, getEvaluacionDesempeno } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { formatDate } from '@/lib/dateUtils';
import { ACCIONES, ETAPAS, actaFirmada, fechaHora, limiteDeEtapa, nota, situacion, vencida } from '@/lib/desempeno';
import type { CalculoDesempeno, EtapaDesempeno, EvaluacionCompleta } from '@/types/types';
import { cn } from '@/lib/utils';
import { NivelBadge, Seccion } from '@/components/di/desempeno/comunes';
import { EtapaCompromisos } from '@/components/di/desempeno/EtapaCompromisos';
import { EtapaFinal } from '@/components/di/desempeno/EtapaFinal';
import { EtapaIntermedia } from '@/components/di/desempeno/EtapaIntermedia';
import { FirmasActa } from '@/components/di/desempeno/FirmasActa';
import { useBorrador } from '@/components/di/desempeno/useBorrador';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export default function EvaluacionDesempenoPage() {
  const { evaluacionId = '' } = useParams();
  const { profile } = useAuth();
  const [evaluacion, setEvaluacion] = useState<EvaluacionCompleta | null>(null);
  const [calculo, setCalculo] = useState<CalculoDesempeno | null>(null);
  const [cargando, setCargando] = useState(true);
  const [elegida, setElegida] = useState<EtapaDesempeno | null>(null);
  const [guardando, setGuardando] = useState(false);
  const borrador = useBorrador(evaluacion);

  const cargar = useCallback(async () => {
    try {
      const [ev, calc] = await Promise.all([getEvaluacionDesempeno(evaluacionId), calcularDesempeno(evaluacionId)]);
      setEvaluacion(ev);
      setCalculo(calc);
    } catch (e) {
      toast.error('No se pudo cargar la evaluación', { description: (e as Error).message });
    } finally {
      setCargando(false);
    }
  }, [evaluacionId]);

  const { descartar } = borrador;
  useEffect(() => { setCargando(true); setElegida(null); descartar(); void cargar(); }, [cargar, descartar]);

  const volver = (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/panel/desempeno"><ArrowLeft className="mr-1.5 h-4 w-4" /> Evaluaciones</Link>
    </Button>
  );
  if (cargando) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-20" /><Skeleton className="h-64" /></div>;
  const e = borrador.conCambios;
  if (!e) return <div className="space-y-4">{volver}<p className="text-sm text-muted-foreground">Esta evaluación no existe o no tienes acceso a ella.</p></div>;

  const etapa = elegida ?? e.etapa;
  const abierta = etapa === e.etapa && e.estado === 'borrador';
  const esJefe = e.jefe_id === profile?.id;
  const esEvaluado = e.evaluado_id === profile?.id;
  const editaJefe = abierta && esJefe;

  const guardar = async () => {
    setGuardando(true);
    try {
      await borrador.guardar();
      await cargar();
      borrador.descartar();
      toast.success('Cambios guardados');
    } catch (err) {
      toast.error('No se pudo guardar', { description: (err as Error).message });
    } finally {
      setGuardando(false);
    }
  };
  /** Guarda antes de firmar; si falla, los cambios siguen en pantalla. */
  const antesDeFirmar = async () => { await borrador.guardar(); borrador.descartar(); };

  const indicacion = !abierta ? null
    : etapa === 1 && (esJefe || esEvaluado) ? 'Defínanlos juntos: los dos pueden agregar y editar. Cuando estén de acuerdo, firma primero el jefe inmediato.'
      : etapa === 2 && esJefe ? 'Registra el avance de cada compromiso y las conclusiones de la reunión de seguimiento. Puedes guardar y continuar después.'
        : etapa === 2 && esEvaluado ? 'Agrega aquí las evidencias de tus compromisos a medida que avanzas. Tu jefe inmediato registra el avance.'
          : etapa === 3 && esJefe ? 'Califica compromisos, KPI y potencialidades. Para firmar se necesita la autoevaluación del colaborador.'
            : etapa === 3 && esEvaluado ? 'Completa tu autoevaluación en cada compromiso y potencialidad, y guarda los cambios.' : null;

  return (
    <div className="space-y-5">
      <div>
        {volver}
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-bold text-balance">{e.evaluado_nombre}</h2>
          {e.nivel && actaFirmada(e, 3) && <><span className="font-semibold tabular-nums">{nota(e.resultado)}</span><NivelBadge nivel={e.nivel} /></>}
        </div>
        <p className="text-sm text-muted-foreground">
          {[e.evaluado_cargo, e.proceso_nombre].filter(Boolean).join(' · ') || 'Sin cargo ni proceso registrado'}
        </p>
        <p className="text-sm text-muted-foreground">Periodo {e.periodo.nombre} · Jefe inmediato: {e.jefe_nombre}</p>
      </div>

      <nav className="grid gap-2 sm:grid-cols-3" aria-label="Etapas de la evaluación">
        {ETAPAS.map(({ etapa: n, titulo }) => {
          const firmada = actaFirmada(e, n);
          const futura = n > e.etapa;
          return (
            <button key={n} type="button" disabled={futura} aria-current={n === etapa ? 'step' : undefined} onClick={() => setElegida(n)}
              className={cn('flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
                n === etapa ? 'border-primary bg-primary/5' : 'hover:bg-accent', futura && 'cursor-not-allowed opacity-60 hover:bg-transparent')}>
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                firmada || n === etapa ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                {firmada ? <CheckCircle2 className="h-4 w-4" /> : n}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{titulo}</span>
                <span className={cn('block text-xs text-muted-foreground', n === e.etapa && vencida(e, e.periodo) && 'text-destructive')}>
                  {n === e.etapa && e.estado !== 'cerrada' ? situacion(e) : firmada ? 'Firmada' : 'Pendiente'}
                  {!firmada && ` · hasta ${formatDate(limiteDeEtapa(e.periodo, n))}`}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {indicacion && <Alert><AlertDescription>{indicacion}</AlertDescription></Alert>}

      {etapa === 1 && <EtapaCompromisos e={e} editable={abierta && (esJefe || esEvaluado)} onCambio={() => void cargar()} />}
      {etapa === 2 && (
        <EtapaIntermedia e={e} calculo={calculo} borrador={borrador} editaJefe={editaJefe}
          aportaEvidencia={abierta && (esJefe || esEvaluado)} onCambio={() => void cargar()} />
      )}
      {etapa === 3 && (
        <EtapaFinal e={e} calculo={calculo} borrador={borrador} editaJefe={editaJefe}
          autoevalua={abierta && esEvaluado && !e.coevaluacion_omitida} onCambio={() => void cargar()} />
      )}

      <FirmasActa e={e} etapa={etapa} calculo={calculo} antes={antesDeFirmar}
        onCambio={async () => { setElegida(null); await cargar(); }} />

      {e.eventos.length > 0 && (
        <Seccion titulo="Historial" descripcion="Registro de firmas y cambios. No se puede modificar.">
          <ol className="space-y-2 text-sm">
            {[...e.eventos].reverse().map(v => (
              <li key={v.id}>
                <span className="font-medium">{v.nombre}</span> · {ACCIONES[v.accion]} ({ETAPAS[v.etapa - 1].titulo.toLowerCase()})
                <span className="text-xs text-muted-foreground"> · {fechaHora(v.created_at)}</span>
                {v.comentario && <p className="whitespace-pre-wrap break-words text-muted-foreground">{v.comentario}</p>}
              </li>
            ))}
          </ol>
        </Seccion>
      )}

      {borrador.hayCambios && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3 shadow-lg">
          <p className="text-sm">Tienes cambios sin guardar.</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={borrador.descartar} disabled={guardando}>Descartar</Button>
            <Button onClick={guardar} disabled={guardando}><Save className="mr-1.5 h-4 w-4" /> {guardando ? 'Guardando…' : 'Guardar cambios'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
