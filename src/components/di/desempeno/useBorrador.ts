// Cambios sin guardar de las actas 2 y 3. Se guardan todos juntos, y solo lo que
// cambió: jefe y colaborador pueden estar escribiendo a la vez en la misma acta.
import { useCallback, useEffect, useState } from 'react';
import { updateEnDesempeno, updateEvaluacionDesempeno, type TablaDesempeno } from '@/db/api';
import type { EvaluacionCompleta, TextosActaDesempeno } from '@/types/types';

type Filas = Record<string, Record<string, unknown>>;
const VACIO: Record<TablaDesempeno, Filas> = { compromisos_desempeno: {}, kpi_desempeno: {}, potencialidades_desempeno: {} };

export function useBorrador(evaluacion: EvaluacionCompleta | null) {
  const [filas, setFilas] = useState(VACIO);
  const [textos, setTextos] = useState<Partial<TextosActaDesempeno>>({});
  const hayCambios = Object.keys(textos).length > 0 || Object.values(filas).some(t => Object.keys(t).length > 0);

  // Avisar al cerrar la pestaña con cambios sin guardar
  useEffect(() => {
    if (!hayCambios) return;
    const avisar = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [hayCambios]);

  const cambiar = useCallback((tabla: TablaDesempeno, id: string, cambios: Record<string, unknown>) => {
    setFilas(f => ({ ...f, [tabla]: { ...f[tabla], [id]: { ...f[tabla][id], ...cambios } } }));
  }, []);
  const cambiarTexto = useCallback((cambios: Partial<TextosActaDesempeno>) => setTextos(t => ({ ...t, ...cambios })), []);
  const descartar = useCallback(() => { setFilas(VACIO); setTextos({}); }, []);

  const guardar = async () => {
    if (!evaluacion || !hayCambios) return;
    await Promise.all([
      ...(Object.entries(filas) as [TablaDesempeno, Filas][]).flatMap(([tabla, porId]) =>
        Object.entries(porId).map(([id, cambios]) => updateEnDesempeno(tabla, id, cambios))),
      ...(Object.keys(textos).length ? [updateEvaluacionDesempeno(evaluacion.id, textos)] : []),
    ]);
  };

  /** La evaluación con los cambios encima, para mostrarla en el formulario. */
  const conCambios: EvaluacionCompleta | null = evaluacion && {
    ...evaluacion, ...textos,
    compromisos: evaluacion.compromisos.map(c => ({ ...c, ...filas.compromisos_desempeno[c.id] })),
    kpis: evaluacion.kpis.map(k => ({ ...k, ...filas.kpi_desempeno[k.id] })),
    potencialidades: evaluacion.potencialidades.map(p => ({ ...p, ...filas.potencialidades_desempeno[p.id] })),
  };

  return { conCambios, hayCambios, cambiar, cambiarTexto, guardar, descartar };
}

export type Borrador = ReturnType<typeof useBorrador>;
