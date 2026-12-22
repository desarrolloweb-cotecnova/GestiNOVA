// Firmas de un acta y las acciones que cada persona puede hacer sobre ella.
// Quién puede qué lo valida `accion_acta_desempeno` (00014); aquí solo se muestra.
import { useState } from 'react';
import { CheckCircle2, CircleDashed, FileDown } from 'lucide-react';
import { toast } from 'sonner';
import { accionActaDesempeno } from '@/db/api';
import { useAuth } from '@/contexts/AuthContext';
import { ACCIONES, actaFirmada, fechaHora, firmasDeActa } from '@/lib/desempeno';
import { generarActaPdf } from '@/lib/desempenoPdf';
import type { AccionActa, CalculoDesempeno, EtapaDesempeno, EvaluacionCompleta, EventoDesempeno } from '@/types/types';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Seccion } from './comunes';

interface Boton {
  accion: AccionActa; texto: string; explicacion: string;
  variante?: 'default' | 'outline' | 'ghost'; comentario: 'opcional' | 'obligatorio';
}

function Firma({ papel, nombre, evento, pendiente }: { papel: string; nombre: string; evento: EventoDesempeno | null; pendiente: string }) {
  const sinFirma = evento?.accion === 'cierre_sin_firma';
  return (
    <div className="flex items-start gap-3 rounded-lg border p-3">
      {evento && !sinFirma ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> : <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />}
      <div className="min-w-0 text-sm">
        <p className="text-xs text-muted-foreground">{papel}</p>
        <p className="font-medium">{evento && !sinFirma ? evento.nombre : nombre}</p>
        {evento ? (
          <>
            <p className="text-xs text-muted-foreground">
              {sinFirma ? `No firmó. Cerrada por ${evento.nombre}` : ACCIONES[evento.accion]} · {fechaHora(evento.created_at)}
            </p>
            {evento.comentario && <p className="mt-1 whitespace-pre-wrap break-words">{evento.comentario}</p>}
          </>
        ) : <p className="text-xs text-muted-foreground">{pendiente}</p>}
      </div>
    </div>
  );
}

export function FirmasActa({ e, etapa, calculo, antes, onCambio }: {
  e: EvaluacionCompleta; etapa: EtapaDesempeno; calculo: CalculoDesempeno | null;
  /** Guarda lo pendiente antes de firmar. */
  antes: () => Promise<void>; onCambio: () => Promise<void>;
}) {
  const { profile, gestionaDesempeno } = useAuth();
  const [abierto, setAbierto] = useState<Boton | null>(null);
  const [comentario, setComentario] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const firmas = firmasDeActa(e, e.eventos, etapa);
  const firmada = actaFirmada(e, etapa);
  const actual = e.etapa === etapa;
  const esJefe = e.jefe_id === profile?.id;
  const esEvaluado = e.evaluado_id === profile?.id;
  const gestiona = gestionaDesempeno && !esEvaluado;
  const esRector = profile?.role === 'rector';
  const yaResuelta = e.eventos[e.eventos.length - 1]?.accion === 'confirma_resultado';

  const botones: Boton[] = [];
  if (actual && e.estado === 'borrador') {
    if (esJefe) botones.push({ accion: 'firma_jefe', texto: 'Firmar y enviar al colaborador', comentario: 'opcional',
      explicacion: 'El acta queda congelada y el colaborador recibe un aviso para revisarla y firmarla.' });
    if (gestiona && etapa === 3 && !e.coevaluacion_omitida) botones.push({ accion: 'omite_coevaluacion', texto: 'Omitir autoevaluación', variante: 'ghost', comentario: 'obligatorio',
      explicacion: 'Úsalo solo si el colaborador no va a autoevaluarse. La nota será únicamente la del jefe inmediato.' });
  }
  if (actual && e.estado === 'por_aceptar') {
    if (esEvaluado) botones.push(
      { accion: 'acepta', texto: 'Aceptar y firmar', comentario: 'opcional', explicacion: 'Confirmas que revisaste el acta y estás de acuerdo. Queda registrada la fecha y la hora.' },
      { accion: 'devuelve', texto: 'Devolver para ajustes', variante: 'outline', comentario: 'obligatorio', explicacion: 'El acta vuelve a tu jefe inmediato para que la corrija.' },
      { accion: 'desacuerdo', texto: 'Firmar en desacuerdo', variante: 'ghost', comentario: 'obligatorio', explicacion: 'El acta se cierra, pero queda constancia de tu desacuerdo y del motivo.' },
    );
    if (gestiona) botones.push({ accion: 'cierre_sin_firma', texto: 'Cerrar sin la firma', variante: 'outline', comentario: 'obligatorio',
      explicacion: 'Úsalo si el colaborador no va a firmar. Queda constancia de quién la cerró y por qué.' });
  }
  if (etapa === 3 && e.estado === 'cerrada' && esEvaluado && !yaResuelta) botones.push({ accion: 'solicita_revision', texto: 'Pedir revisión', variante: 'outline', comentario: 'obligatorio',
    explicacion: 'El Rector revisará tu caso y podrá confirmar el resultado o reabrir la evaluación.' });
  if (etapa === 3 && e.estado === 'en_revision' && esRector) botones.push({ accion: 'confirma_resultado', texto: 'Confirmar resultado', comentario: 'obligatorio',
    explicacion: 'La revisión termina y el resultado queda en firme. Para cambiarlo, reabre el acta.' });
  if (gestiona && (firmada || (actual && e.estado === 'por_aceptar')) && (e.estado !== 'en_revision' || esRector)) {
    botones.push({ accion: 'reabre', texto: 'Reabrir acta', variante: 'ghost', comentario: 'obligatorio',
      explicacion: etapa === 3 ? 'Se podrá corregir la evaluación final, y ambos deberán firmarla de nuevo.'
        : 'Se podrá corregir esta acta. Esta y las siguientes deberán firmarse de nuevo; lo ya registrado se conserva.' });
  }

  const confirmar = async () => {
    if (!abierto) return;
    if (abierto.comentario === 'obligatorio' && !comentario.trim()) { toast.error('Escribe el motivo'); return; }
    setOcupado(true);
    try {
      if (abierto.accion === 'firma_jefe') await antes();
      await accionActaDesempeno(e.id, abierto.accion, comentario, etapa);
      toast.success('Listo', { description: abierto.accion === 'firma_jefe' ? 'El colaborador ya puede revisar el acta.' : undefined });
      setAbierto(null);
    } catch (err) {
      toast.error('No se pudo completar', { description: (err as Error).message });
    } finally {
      // También si falló: lo pendiente pudo quedar guardado antes del error.
      await onCambio();
      setOcupado(false);
    }
  };
  const descargar = () => generarActaPdf(e, etapa, calculo)
    .catch(err => toast.error('No se pudo generar el PDF', { description: (err as Error).message }));

  return (
    <Seccion titulo="Firmas"
      accion={(firmada || (actual && e.estado === 'por_aceptar')) && (
        <Button size="sm" variant="outline" onClick={descargar}><FileDown className="mr-1.5 h-4 w-4" /> Descargar acta</Button>
      )}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Firma papel="Jefe inmediato" nombre={e.jefe_nombre} evento={firmas.jefe} pendiente="Pendiente de firma" />
        <Firma papel="Colaborador" nombre={e.evaluado_nombre} evento={firmas.colaborador}
          pendiente={firmas.jefe ? 'Pendiente de firma' : 'Firma después del jefe inmediato'} />
      </div>
      {botones.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {botones.map(b => (
            <Button key={b.accion} variant={b.variante ?? 'default'} onClick={() => { setComentario(''); setAbierto(b); }}>{b.texto}</Button>
          ))}
        </div>
      )}

      <AlertDialog open={!!abierto} onOpenChange={o => { if (!o && !ocupado) setAbierto(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{abierto?.texto}</AlertDialogTitle>
            <AlertDialogDescription className="text-pretty">{abierto?.explicacion}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="acta-comentario">{abierto?.comentario === 'obligatorio' ? 'Motivo' : 'Comentario (opcional)'}</Label>
            <Textarea id="acta-comentario" rows={3} value={comentario} onChange={ev => setComentario(ev.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado}>Cancelar</AlertDialogCancel>
            <Button onClick={confirmar} disabled={ocupado}>{ocupado ? 'Guardando…' : abierto?.texto}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Seccion>
  );
}
