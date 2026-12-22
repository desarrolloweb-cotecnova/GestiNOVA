// Etapa 2: seguimiento del Plan Operativo de Desempeño a mitad del periodo.
import { nota } from '@/lib/desempeno';
import type { CalculoDesempeno, EvaluacionCompleta } from '@/types/types';
import { CampoNumero, CampoTexto, DatosCompromiso, DatosKpi, Seccion } from './comunes';
import { Evidencias } from './Evidencias';
import type { Borrador } from './useBorrador';

export function EtapaIntermedia({ e, calculo, borrador, editaJefe, aportaEvidencia, onCambio }: {
  /** Con los cambios sin guardar encima. */
  e: EvaluacionCompleta; calculo: CalculoDesempeno | null; borrador: Borrador;
  editaJefe: boolean; aportaEvidencia: boolean; onCambio: () => void;
}) {
  const { cambiar, cambiarTexto } = borrador;
  return (
    <div className="space-y-4">
      <Seccion titulo="Seguimiento del Plan Operativo de Desempeño"
        descripcion={<>Avance de cada compromiso frente a la meta de todo el periodo. Avance ponderado: <strong className="text-foreground">{nota(calculo?.compromisos_intermedio)} %</strong></>}>
        <ul className="divide-y rounded-lg border">
          {e.compromisos.map(c => (
            <li key={c.id} className="grid gap-4 p-3 lg:grid-cols-2">
              <div className="space-y-3">
                <DatosCompromiso c={c} />
                <Evidencias e={e} compromisoId={c.id} editable={aportaEvidencia} onCambio={onCambio} />
              </div>
              <div className="space-y-3">
                <CampoNumero id={`av-${c.id}`} label="Avance" sufijo="%" max={100} valor={c.avance_intermedio} editable={editaJefe}
                  onChange={v => cambiar('compromisos_desempeno', c.id, { avance_intermedio: v })} />
                <CampoTexto id={`oi-${c.id}`} label="Observación" filas={2} valor={c.observacion_intermedia} editable={editaJefe}
                  onChange={v => cambiar('compromisos_desempeno', c.id, { observacion_intermedia: v })} />
              </div>
            </li>
          ))}
        </ul>
      </Seccion>

      {e.aplica_kpi && (
        <Seccion titulo="KPI del área o proceso"
          descripcion={<>Resultado a la fecha. Cumplimiento ponderado: <strong className="text-foreground">{nota(calculo?.kpi_intermedio)} %</strong></>}>
          <ul className="divide-y rounded-lg border">
            {e.kpis.map(k => (
              <li key={k.id} className="grid gap-4 p-3 lg:grid-cols-2">
                <DatosKpi k={k} />
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start gap-6">
                    <CampoNumero id={`ki-${k.id}`} label="Resultado" sufijo={k.unidad} valor={k.resultado_intermedio} editable={editaJefe}
                      onChange={v => cambiar('kpi_desempeno', k.id, { resultado_intermedio: v })} />
                    <CampoNumero id="" label="Cumplimiento" sufijo="%" valor={k.cumplimiento_intermedio} editable={false} onChange={() => undefined} />
                  </div>
                  <CampoTexto id={`ko-${k.id}`} label="Observación" filas={2} valor={k.observacion_intermedia} editable={editaJefe}
                    onChange={v => cambiar('kpi_desempeno', k.id, { observacion_intermedia: v })} />
                </div>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <Seccion titulo="Potencialidades a desarrollar">
        <ul className="divide-y rounded-lg border">
          {e.potencialidades.map(p => (
            <li key={p.id} className="grid gap-4 p-3 text-sm lg:grid-cols-2">
              <div>
                <p className="font-medium">{p.concepto.nombre}</p>
                <p className="break-words text-muted-foreground">{p.accion_mejora}</p>
              </div>
              <CampoTexto id={`po-${p.id}`} label="Progreso observado" filas={2} valor={p.observacion_intermedia} editable={editaJefe}
                onChange={v => cambiar('potencialidades_desempeno', p.id, { observacion_intermedia: v })} />
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion titulo="Acta de seguimiento">
        <div className="space-y-4">
          <CampoTexto id="conclusiones" label="Conclusiones del seguimiento" valor={e.conclusiones_intermedia} editable={editaJefe}
            onChange={v => cambiarTexto({ conclusiones_intermedia: v })} />
          <CampoTexto id="acuerdos" label="Acuerdos y acciones para el segundo semestre (opcional)" valor={e.acuerdos_intermedia} editable={editaJefe}
            onChange={v => cambiarTexto({ acuerdos_intermedia: v })} />
        </div>
      </Seccion>
    </div>
  );
}
