// Etapa 1: Plan Operativo de Desempeño, KPI (solo jefes) y potencialidades.
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { quitarDeDesempeno, type TablaDesempeno } from '@/db/api';
import type { EvaluacionCompleta } from '@/types/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DatosCompromiso, DatosKpi, Seccion, Vacio } from './comunes';
import { CompromisoDialog, KpiDialog, PotencialidadDialog } from './DialogosPactar';

type Abierto = { tipo: 'compromiso' | 'kpi' | 'potencialidad'; id: string | null };

function TotalPesos({ total }: { total: number }) {
  return (
    <p className={cn('mt-3 text-right text-sm font-medium tabular-nums', total === 100 ? 'text-primary' : 'text-destructive')}>
      Total: {total} % {total !== 100 && '(debe ser 100 %)'}
    </p>
  );
}

export function EtapaCompromisos({ e, editable, onCambio }: {
  e: EvaluacionCompleta; editable: boolean; onCambio: () => void;
}) {
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const suma = (filas: { peso: number }[]) => filas.reduce((s, f) => s + f.peso, 0);
  const totalComp = suma(e.compromisos);
  const totalKpi = suma(e.kpis);

  const quitar = async (tabla: TablaDesempeno, id: string, nombre: string) => {
    if (!confirm(`¿Eliminar «${nombre}»?`)) return;
    try {
      await quitarDeDesempeno(tabla, id);
      onCambio();
    } catch (err) {
      toast.error('No se pudo eliminar', { description: (err as Error).message });
    }
  };
  const agregar = (tipo: Abierto['tipo'], texto: string) => editable && (
    <Button size="sm" variant="outline" onClick={() => setAbierto({ tipo, id: null })}><Plus className="mr-1.5 h-4 w-4" /> {texto}</Button>
  );
  const acciones = (tipo: Abierto['tipo'], tabla: TablaDesempeno, id: string, nombre: string) => editable && (
    <div className="flex shrink-0">
      <Button size="icon" variant="ghost" aria-label={`Editar ${nombre}`} onClick={() => setAbierto({ tipo, id })}><Pencil className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" aria-label={`Eliminar ${nombre}`} className="text-destructive hover:text-destructive"
        onClick={() => quitar(tabla, id, nombre)}><Trash2 className="h-4 w-4" /></Button>
    </div>
  );
  const comun = { evaluacionId: e.id, onClose: () => setAbierto(null), onSaved: () => { setAbierto(null); onCambio(); } };

  return (
    <div className="space-y-4">
      <Seccion titulo="Plan Operativo de Desempeño" descripcion="De 3 a 5 compromisos pactados entre el colaborador y su jefe inmediato."
        accion={e.compromisos.length < 5 && agregar('compromiso', 'Agregar compromiso')}>
        {e.compromisos.length === 0 ? <Vacio>Aún no hay compromisos.</Vacio> : (
          <>
            <ul className="divide-y rounded-lg border">
              {e.compromisos.map(c => (
                <li key={c.id} className="flex items-start justify-between gap-3 p-3">
                  <DatosCompromiso c={c} />{acciones('compromiso', 'compromisos_desempeno', c.id, c.descripcion)}
                </li>
              ))}
            </ul>
            <TotalPesos total={totalComp} />
          </>
        )}
      </Seccion>

      {e.aplica_kpi && (
        <Seccion titulo="KPI del área o proceso" descripcion="Indicadores con meta. Aplican por ser jefe de área o de proceso."
          accion={agregar('kpi', 'Agregar KPI')}>
          {e.kpis.length === 0 ? <Vacio>Aún no hay KPI.</Vacio> : (
            <>
              <ul className="divide-y rounded-lg border">
                {e.kpis.map(k => (
                  <li key={k.id} className="flex items-start justify-between gap-3 p-3">
                    <DatosKpi k={k} />{acciones('kpi', 'kpi_desempeno', k.id, k.nombre)}
                  </li>
                ))}
              </ul>
              <TotalPesos total={totalKpi} />
            </>
          )}
        </Seccion>
      )}

      <Seccion titulo="Potencialidades a desarrollar" descripcion="De 1 a 5 valores, principios, saberes, habilidades o aptitudes que se compromete a fortalecer."
        accion={e.potencialidades.length < 5 && agregar('potencialidad', 'Agregar potencialidad')}>
        {e.potencialidades.length === 0 ? <Vacio>Aún no hay potencialidades.</Vacio> : (
          <ul className="divide-y rounded-lg border">
            {e.potencialidades.map(p => (
              <li key={p.id} className="flex items-start justify-between gap-3 p-3 text-sm">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{p.concepto.nombre} <Badge variant="outline" className="ml-1">{p.concepto.categoria}</Badge></p>
                  <p className="text-xs text-muted-foreground">{p.concepto.definicion}</p>
                  <p className="break-words"><span className="text-muted-foreground">Compromiso:</span> {p.accion_mejora}</p>
                </div>
                {acciones('potencialidad', 'potencialidades_desempeno', p.id, p.concepto.nombre)}
              </li>
            ))}
          </ul>
        )}
      </Seccion>

      {abierto?.tipo === 'compromiso' && (
        <CompromisoDialog {...comun} compromiso={e.compromisos.find(c => c.id === abierto.id) ?? null} pesoLibre={Math.max(0, 100 - totalComp)} />
      )}
      {abierto?.tipo === 'kpi' && (
        <KpiDialog {...comun} kpi={e.kpis.find(k => k.id === abierto.id) ?? null} pesoLibre={Math.max(0, 100 - totalKpi)} />
      )}
      {abierto?.tipo === 'potencialidad' && (
        <PotencialidadDialog {...comun} potencialidad={e.potencialidades.find(p => p.id === abierto.id) ?? null}
          usados={e.potencialidades.map(p => p.concepto_codigo)} />
      )}
    </div>
  );
}
