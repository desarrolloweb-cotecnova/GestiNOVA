// Etapa 3: calificación del jefe (90°), autoevaluación (180°), resultado y conclusiones.
import { nota, pesosDe } from '@/lib/desempeno';
import type { CalculoDesempeno, EvaluacionCompleta } from '@/types/types';
import { cn } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CampoNumero, CampoTexto, DatosCompromiso, DatosKpi, NivelBadge, Seccion } from './comunes';
import { Evidencias } from './Evidencias';
import type { Borrador } from './useBorrador';

/** Escala de 1 a 5 del instructivo. */
function Escala({ label, valor, editable, onChange }: {
  label: string; valor: number | null; editable: boolean; onChange: (v: number) => void;
}) {
  if (!editable) return <CampoNumero id="" label={label} sufijo="de 5" valor={valor} editable={false} onChange={() => undefined} />;
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-muted-foreground">{label}</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" aria-pressed={valor === n} onClick={() => onChange(n)}
            className={cn('h-9 w-9 rounded-md border text-sm font-medium tabular-nums transition-colors',
              valor === n ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}>
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Resultado({ e, calculo, sinGuardar }: { e: EvaluacionCompleta; calculo: CalculoDesempeno; sinGuardar: boolean }) {
  const pesos = pesosDe(e.periodo, e.aplica_kpi);
  const auto = e.periodo.peso_coevaluacion;
  const filas: [string, number, number | null, number | null][] = [
    ['Plan Operativo de Desempeño', pesos.compromisos, calculo.compromisos_jefe, calculo.compromisos_auto],
    ...(e.aplica_kpi ? [['KPI', pesos.kpi, calculo.kpi_final, calculo.kpi_final] as [string, number, number | null, number | null]] : []),
    ['Potencialidades', pesos.potencialidades, calculo.potencialidades_jefe, calculo.potencialidades_auto],
  ];
  return (
    <Seccion titulo="Resultado" descripcion={e.coevaluacion_omitida
      ? 'La autoevaluación se omitió: cuenta solo la calificación del jefe inmediato.'
      : `Jefe inmediato ${100 - auto} % y autoevaluación ${auto} %. Destacado desde 90; satisfactorio desde 66.`}>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Componente</TableHead><TableHead className="text-right">Peso</TableHead>
              <TableHead className="text-right">Jefe (90°)</TableHead><TableHead className="text-right"><span className="sm:hidden">Autoeval.</span><span className="hidden sm:inline">Autoevaluación (180°)</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {filas.map(([nombre, peso, jefe, propia]) => (
              <TableRow key={nombre}>
                <TableCell>{nombre}</TableCell><TableCell className="whitespace-nowrap text-right">{peso} %</TableCell>
                <TableCell className="text-right">{nota(jefe)}</TableCell><TableCell className="text-right">{nota(propia)}</TableCell>
              </TableRow>
            ))}
            <TableRow className="font-semibold">
              <TableCell>Total</TableCell><TableCell className="whitespace-nowrap text-right">100 %</TableCell>
              <TableCell className="text-right">{nota(calculo.nota_jefe)}</TableCell><TableCell className="text-right">{nota(calculo.nota_auto)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">Calificación definitiva</span>
        <span className="text-2xl font-bold tabular-nums">{nota(calculo.resultado)}</span>
        {calculo.nivel ? <NivelBadge nivel={calculo.nivel} /> : <span className="text-sm text-muted-foreground">Falta calificar</span>}
        {sinGuardar && <span className="text-xs text-secondary">Guarda los cambios para actualizarla.</span>}
      </div>
    </Seccion>
  );
}

export function EtapaFinal({ e, calculo, borrador, editaJefe, autoevalua, onCambio }: {
  e: EvaluacionCompleta; calculo: CalculoDesempeno | null; borrador: Borrador;
  editaJefe: boolean; autoevalua: boolean; onCambio: () => void;
}) {
  const { cambiar, cambiarTexto } = borrador;
  return (
    <div className="space-y-4">
      <Seccion titulo="Plan Operativo de Desempeño" descripcion="Porcentaje de cumplimiento de cada compromiso al cierre del periodo.">
        <ul className="divide-y rounded-lg border">
          {e.compromisos.map(c => (
            <li key={c.id} className="grid gap-4 p-3 lg:grid-cols-2">
              <div className="space-y-3">
                <DatosCompromiso c={c} />
                <Evidencias e={e} compromisoId={c.id} editable={editaJefe || autoevalua} onCambio={onCambio} />
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-start gap-6">
                  <CampoNumero id="" label="Avance intermedio" sufijo="%" valor={c.avance_intermedio} editable={false} onChange={() => undefined} />
                  <CampoNumero id={`cj-${c.id}`} label="Jefe inmediato" sufijo="%" max={100} valor={c.cumplimiento_jefe} editable={editaJefe}
                    onChange={v => cambiar('compromisos_desempeno', c.id, { cumplimiento_jefe: v })} />
                  <CampoNumero id={`ca-${c.id}`} label={autoevalua ? 'Tu autoevaluación' : 'Autoevaluación'} sufijo="%" max={100}
                    valor={c.cumplimiento_auto} editable={autoevalua}
                    onChange={v => cambiar('compromisos_desempeno', c.id, { cumplimiento_auto: v })} />
                </div>
                <CampoTexto id={`of-${c.id}`} label="Observación del jefe" filas={2} valor={c.observacion_final} editable={editaJefe}
                  onChange={v => cambiar('compromisos_desempeno', c.id, { observacion_final: v })} />
              </div>
            </li>
          ))}
        </ul>
      </Seccion>

      {e.aplica_kpi && (
        <Seccion titulo="KPI del área o proceso" descripcion="Es un dato medido: vale lo mismo para el jefe y para la autoevaluación.">
          <ul className="divide-y rounded-lg border">
            {e.kpis.map(k => (
              <li key={k.id} className="grid gap-4 p-3 lg:grid-cols-2">
                <DatosKpi k={k} />
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start gap-6">
                    <CampoNumero id="" label="Resultado intermedio" sufijo={k.unidad} valor={k.resultado_intermedio} editable={false} onChange={() => undefined} />
                    <CampoNumero id={`kf-${k.id}`} label="Resultado final" sufijo={k.unidad} valor={k.resultado_final} editable={editaJefe}
                      onChange={v => cambiar('kpi_desempeno', k.id, { resultado_final: v })} />
                    <CampoNumero id="" label="Cumplimiento" sufijo="%" valor={k.cumplimiento_final} editable={false} onChange={() => undefined} />
                  </div>
                  <CampoTexto id={`kof-${k.id}`} label="Observación del jefe" filas={2} valor={k.observacion_final} editable={editaJefe}
                    onChange={v => cambiar('kpi_desempeno', k.id, { observacion_final: v })} />
                </div>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <Seccion titulo="Potencialidades desarrolladas" descripcion="De 1 (mínimo) a 5 (máximo).">
        <ul className="divide-y rounded-lg border">
          {e.potencialidades.map(p => (
            <li key={p.id} className="grid gap-4 p-3 text-sm lg:grid-cols-2">
              <div className="space-y-1">
                <p className="font-medium">{p.concepto.nombre}</p>
                <p className="text-xs text-muted-foreground">{p.concepto.definicion}</p>
                <p className="break-words"><span className="text-muted-foreground">Compromiso:</span> {p.accion_mejora}</p>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-6">
                  <Escala label="Jefe inmediato" valor={p.valor_jefe} editable={editaJefe}
                    onChange={v => cambiar('potencialidades_desempeno', p.id, { valor_jefe: v })} />
                  <Escala label={autoevalua ? 'Tu autoevaluación' : 'Autoevaluación'} valor={p.valor_auto} editable={autoevalua}
                    onChange={v => cambiar('potencialidades_desempeno', p.id, { valor_auto: v })} />
                </div>
                <CampoTexto id={`pof-${p.id}`} label="Observación del jefe" filas={2} valor={p.observacion_final} editable={editaJefe}
                  onChange={v => cambiar('potencialidades_desempeno', p.id, { observacion_final: v })} />
              </div>
            </li>
          ))}
        </ul>
      </Seccion>

      {calculo && <Resultado e={e} calculo={calculo} sinGuardar={borrador.hayCambios} />}

      <Seccion titulo="Conclusiones" descripcion="Las escribe el jefe inmediato después de conversar con el colaborador.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <CampoTexto id="sintesis" label="Síntesis de resultados del Plan Operativo de Desempeño" valor={e.sintesis_resultados} editable={editaJefe}
              onChange={v => cambiarTexto({ sintesis_resultados: v })} />
          </div>
          <CampoTexto id="fortalezas" label="Fortalezas" valor={e.fortalezas} editable={editaJefe} onChange={v => cambiarTexto({ fortalezas: v })} />
          <CampoTexto id="mejorar" label="Aspectos a mejorar" valor={e.aspectos_mejorar} editable={editaJefe} onChange={v => cambiarTexto({ aspectos_mejorar: v })} />
          <CampoTexto id="formacion" label="Necesidades de formación" valor={e.necesidades_formacion} editable={editaJefe}
            onChange={v => cambiarTexto({ necesidades_formacion: v })} />
          <CampoTexto id="observaciones" label="Observaciones generales del proceso (opcional)" valor={e.observaciones_finales} editable={editaJefe}
            onChange={v => cambiarTexto({ observaciones_finales: v })} />
        </div>
      </Seccion>
    </div>
  );
}
