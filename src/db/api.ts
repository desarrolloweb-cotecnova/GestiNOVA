// Capa de datos de GestiNOVA — Desarrollo Institucional.
// Todas las consultas pasan por RLS en Supabase: lo que el usuario no tiene
// permitido simplemente no se devuelve o se rechaza en el servidor.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { textoMeses } from '@/lib/meses';
import { supabase } from './supabase';
import type {
  AccionActa, AvanceOperativo, CalculoDesempeno, CierreIndicadores, CompromisoDesempeno, ConceptoDesempeno,
  EvaluacionCompleta, EvaluacionDesempeno, EvidenciaDesempeno, Indicador, KpiDesempeno, MedicionIndicador, Notificacion,
  PeriodoDesempeno, PlanOperativo, PotencialidadDesempeno, Profile, Proceso, ResumenPlanOperativo,
  TareaOperativa, TextosActaDesempeno, TipoPlanOperativo, UserRole,
} from '@/types/types';

// ============================================
// UTILIDADES
// ============================================

/**
 * Mes y año de una fecha 'AAAA-MM-DD' leyendo el texto, sin `new Date()`.
 * `new Date('2027-03-01')` se interpreta en UTC y en Colombia (UTC-5) cae en
 * febrero: ese era el error del sistema anterior. La base de datos además los
 * recalcula siempre desde `fecha_avance`.
 */
export const periodoDeFecha = (fecha: string): { mes: number; año: number } => {
  const [año, mes] = fecha.split('-').map(Number);
  return { mes, año };
};

export interface PerfilBasico {
  id: string;
  nombre_completo: string;
  email: string;
  cargo: string | null;
  avatar_url: string | null;
}

/** Perfiles básicos indexados por id (una sola consulta). */
export const getPerfilesBasicos = async (ids: string[]): Promise<Record<string, PerfilBasico>> => {
  const unicos = Array.from(new Set(ids.filter(Boolean)));
  if (unicos.length === 0) return {};
  const { data, error } = await supabase
    .from('profiles')
    .select('id, nombre_completo, email, cargo, avatar_url')
    .in('id', unicos);
  if (error) throw error;
  const mapa: Record<string, PerfilBasico> = {};
  (data || []).forEach((p: PerfilBasico) => { mapa[p.id] = p; });
  return mapa;
};

/**
 * Error legible de una Edge Function. Ante un 4xx/5xx supabase-js solo dice
 * "non-2xx status code"; el motivo real viene en el cuerpo de la respuesta.
 */
export const errorDeFuncion = async (error: Error): Promise<Error> => {
  if (error instanceof FunctionsHttpError) {
    const cuerpo = await (error.context as Response).json().catch(() => null);
    if (cuerpo?.error) return new Error(cuerpo.error);
  }
  return error;
};

// ============================================
// PERFILES Y USUARIOS
// ============================================

/** Todos los perfiles con su proceso (usuarios activos e inactivos). */
export const getAllProfiles = async (): Promise<Profile[]> => {
  const { data, error } = await supabase
    .from('perfiles_detalle')
    .select('*')
    .order('nombre_completo');
  if (error) throw error;
  return (data || []) as Profile[];
};

/** Perfiles activos (para elegir responsables de tareas). */
export const getActiveProfiles = async (): Promise<Profile[]> => {
  const { data, error } = await supabase
    .from('perfiles_detalle')
    .select('*')
    .eq('activo', true)
    .order('nombre_completo');
  if (error) throw error;
  return (data || []) as Profile[];
};

/** El propio usuario: nombre, cargo y foto. */
export const updateMiPerfil = async (
  userId: string,
  cambios: { nombre_completo?: string; cargo?: string | null; avatar_url?: string | null },
) => {
  const { error } = await supabase.from('profiles').update(cambios).eq('id', userId);
  if (error) throw error;
};

/** Rector / Admin General: rol, estado, proceso, cargo, nombre. */
export const updateUsuarioAdmin = async (
  userId: string,
  cambios: {
    nombre_completo?: string;
    cargo?: string | null;
    proceso_id?: string | null;
    role?: UserRole;
    activo?: boolean;
    /** Solo el Rector puede cambiarlo. */
    gestiona_desempeno?: boolean;
  },
) => {
  const { error } = await supabase.from('profiles').update(cambios).eq('id', userId);
  if (error) throw error;
};

/** Elimina la cuenta (Edge Function con service_role). */
export const deleteUsuario = async (userId: string) => {
  const { data, error } = await supabase.functions.invoke('delete-user', { body: { userId } });
  if (error) throw await errorDeFuncion(error);
  if (data?.error) throw new Error(data.error);
};

/** Restablece el doble factor de un usuario (Edge Function). */
export const resetMfaUsuario = async (userId: string) => {
  const { data, error } = await supabase.functions.invoke('reset-user-mfa', { body: { userId } });
  if (error) throw await errorDeFuncion(error);
  if (data?.error) throw new Error(data.error);
};

// ============================================
// ESTRUCTURA ORGANIZACIONAL (procesos)
// ============================================

export const getProcesosCatalogo = async (soloActivos = true): Promise<Proceso[]> => {
  let query = supabase.from('procesos').select('*').order('orden').order('nombre');
  if (soloActivos) query = query.eq('activo', true);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as Proceso[];
};

export const createProceso = async (p: Omit<Proceso, 'id' | 'created_at'>) => {
  const { error } = await supabase.from('procesos').insert(p);
  if (error) throw error;
};

export const updateProceso = async (id: string, p: Partial<Omit<Proceso, 'id' | 'created_at'>>) => {
  const { error } = await supabase.from('procesos').update(p).eq('id', id);
  if (error) throw error;
};

export const deleteProceso = async (id: string) => {
  const { error } = await supabase.from('procesos').delete().eq('id', id);
  if (error) throw error;
};

// ============================================
// MAPA DE PROCESOS
// ============================================

const EJES_ORDEN = ['Estratégico', 'Misional', 'Apoyo'];

export const getEjes = async (): Promise<string[]> => {
  const procesos = await getProcesosCatalogo();
  const ejes = new Set(procesos.map(p => p.eje));
  return EJES_ORDEN.filter(e => ejes.has(e));
};

export const getMacroprocesos = async (eje?: string): Promise<string[]> => {
  const procesos = await getProcesosCatalogo();
  return Array.from(new Set(procesos.filter(p => !eje || p.eje === eje).map(p => p.macroproceso)));
};

export const getProcesos = async (eje?: string, macroproceso?: string): Promise<string[]> => {
  const procesos = await getProcesosCatalogo();
  return procesos
    .filter(p => (!eje || p.eje === eje) && (!macroproceso || p.macroproceso === macroproceso))
    .map(p => p.nombre);
};

export const getUsersByProceso = async (proceso: string): Promise<Profile[]> => {
  const { data, error } = await supabase
    .from('perfiles_detalle')
    .select('*')
    .eq('proceso', proceso)
    .eq('activo', true)
    .order('nombre_completo');
  if (error) throw error;
  return (data || []) as Profile[];
};

// ============================================
// NOTIFICACIONES (solo dentro de la app)
// ============================================

export const getNotificaciones = async (limite = 30): Promise<Notificacion[]> => {
  const { data, error } = await supabase
    .from('notificaciones')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limite);
  if (error) throw error;
  return (data || []) as Notificacion[];
};

export const marcarNotificacionLeida = async (id: string) => {
  const { error } = await supabase.from('notificaciones').update({ leida: true }).eq('id', id);
  if (error) throw error;
};

export const marcarTodasLeidas = async (userId: string) => {
  const { error } = await supabase
    .from('notificaciones')
    .update({ leida: true })
    .eq('user_id', userId)
    .eq('leida', false);
  if (error) throw error;
};

export const eliminarNotificacion = async (id: string) => {
  const { error } = await supabase.from('notificaciones').delete().eq('id', id);
  if (error) throw error;
};

// ============================================
// MIS TAREAS
// ============================================

/**
 * Tareas en las que el usuario es responsable, con su ruta en el plan. Sin las de
 * actividades medidas con un plan operativo: no cuentan, así que no están pendientes.
 */
export const getMisTareas = async (userId: string) => {
  const { data, error } = await supabase
    .from('tareas_planeacion')
    .select(`
      *,
      actividad:actividades_planeacion!inner (
        id, descripcion, meta,
        estrategia:estrategias_planeacion (
          id, nombre,
          proyecto:proyectos_planeacion (
            id, nombre,
            periodo:periodos_planeacion ( id, proceso, año )
          )
        )
      )
    `)
    .is('actividad.plan_operativo_id', null)
    .contains('responsables_ids', [userId])
    .order('fecha_fin', { ascending: true });
  if (error) throw error;
  // El tipado automático de supabase-js no interpreta bien la consulta anidada.
  return (data || []) as unknown as Array<{ id: string; descripcion: string; fecha_inicio: string; fecha_fin: string; actividad: any }>;
};

// ============================================
// PLANEACIÓN - MÓDULO DESARROLLO INSTITUCIONAL
// ============================================

// Periodos de Planeación
export const getPeriodosPlaneacion = async (proceso?: string) => {
  let query = supabase
    .from('periodos_planeacion')
    .select('*')
    .order('año', { ascending: false });

  if (proceso) {
    query = query.eq('proceso', proceso);
  }

  const { data, error } = await query;
  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

export const createPeriodoPlaneacion = async (procesoId: string, año: number) => {
  // `proceso` (nombre) y `created_by` los completa la base de datos.
  const { data, error } = await supabase
    .from('periodos_planeacion')
    .insert({ proceso_id: procesoId, año })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deletePeriodoPlaneacion = async (id: string) => {
  const { error } = await supabase
    .from('periodos_planeacion')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// Proyectos de Planeación
export const getProyectosByPeriodo = async (periodoId: string) => {
  const { data, error } = await supabase
    .from('proyectos_planeacion')
    .select('*')
    .eq('periodo_id', periodoId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

export const createProyecto = async (periodoId: string, nombre: string, ponderacion: number) => {
  const { data, error } = await supabase
    .from('proyectos_planeacion')
    .insert({
      periodo_id: periodoId,
      nombre,
      ponderacion,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateProyecto = async (id: string, nombre: string, ponderacion: number) => {
  const { data, error } = await supabase
    .from('proyectos_planeacion')
    .update({ nombre, ponderacion })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteProyecto = async (id: string) => {
  const { error } = await supabase
    .from('proyectos_planeacion')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// Estrategias de Planeación
export const getEstrategiasByProyecto = async (proyectoId: string) => {
  const { data, error } = await supabase
    .from('estrategias_planeacion')
    .select('*')
    .eq('proyecto_id', proyectoId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

export const createEstrategia = async (
  proyectoId: string,
  nombre: string,
  ponderacion: number,
  resultadoEsperado: string
) => {
  const { data, error } = await supabase
    .from('estrategias_planeacion')
    .insert({
      proyecto_id: proyectoId,
      nombre,
      ponderacion,
      resultado_esperado: resultadoEsperado,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateEstrategia = async (
  id: string,
  nombre: string,
  ponderacion: number,
  resultadoEsperado: string
) => {
  const { data, error } = await supabase
    .from('estrategias_planeacion')
    .update({
      nombre,
      ponderacion,
      resultado_esperado: resultadoEsperado,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteEstrategia = async (id: string) => {
  const { error } = await supabase
    .from('estrategias_planeacion')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// Actividades de Planeación
export const getActividadesByEstrategia = async (estrategiaId: string) => {
  const { data, error } = await supabase
    .from('actividades_planeacion')
    .select('*, plan_operativo:planes_operativos(id, nombre)')
    .eq('estrategia_id', estrategiaId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  
  // Get tareas for each actividad
  if (data) {
    const actividadesWithTareas = await Promise.all(
      data.map(async (actividad: any) => {
        const tareas = await getTareasByActividad(actividad.id);
        return { ...actividad, tareas };
      })
    );
    return actividadesWithTareas;
  }
  
  return data || [];
};

export const createActividad = async (
  estrategiaId: string,
  descripcion: string,
  meta: string,
  ponderacion: number
) => {
  const insertData = {
    estrategia_id: estrategiaId,
    descripcion,
    meta,
    ponderacion,
  };
  
  const { data, error } = await supabase
    .from('actividades_planeacion')
    .insert(insertData)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const updateActividad = async (
  id: string,
  descripcion: string,
  meta: string,
  ponderacion: number
) => {
  const updateData = {
    descripcion,
    meta,
    ponderacion,
  };
  
  const { data, error } = await supabase
    .from('actividades_planeacion')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

/**
 * Elige cómo se mide la actividad: con un plan operativo (del mismo proceso y año)
 * o, con null, con sus propias tareas.
 */
export const vincularPlanOperativo = async (actividadId: string, planId: string | null) => {
  const { error } = await supabase.rpc('vincular_plan_operativo', { p_actividad_id: actividadId, p_plan_id: planId });
  if (error) throw error;
};

export const deleteActividad = async (id: string) => {
  const { error } = await supabase
    .from('actividades_planeacion')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// Obtener planeación completa por proceso
export const getPlanningByProceso = async (proceso: string) => {
  // Get all periods for the process
  const { data: periodos, error: periodosError } = await supabase
    .from('periodos_planeacion')
    .select('*')
    .eq('proceso', proceso)
    .order('año', { ascending: false });

  if (periodosError) throw periodosError;
  
  if (!periodos || periodos.length === 0) {
    return [];
  }

  // Get planning data for each period
  const planningData = await Promise.all(
    periodos.map(async (periodo: any) => {
      const { data: proyectos } = await supabase
        .from('proyectos_planeacion')
        .select('*')
        .eq('periodo_id', periodo.id)
        .order('created_at', { ascending: true });

      const proyectosWithData = await Promise.all(
        (proyectos || []).map(async (proyecto: any) => {
          const { data: estrategias } = await supabase
            .from('estrategias_planeacion')
            .select('*')
            .eq('proyecto_id', proyecto.id)
            .order('created_at', { ascending: true });

          const estrategiasWithData = await Promise.all(
            (estrategias || []).map(async (estrategia: any) => {
              const actividades = await getActividadesByEstrategia(estrategia.id);
              return { ...estrategia, actividades };
            })
          );

          return { ...proyecto, estrategias: estrategiasWithData };
        })
      );

      return { ...periodo, proyectos: proyectosWithData };
    })
  );

  return planningData;
};

// ============================================
// SEGUIMIENTO DE ACTIVIDADES
// ============================================

// Crear tarea de seguimiento
// `mes` y `año` los deriva la base de datos de `fecha_avance` (trigger), así
// que lo que envíe el navegador nunca desplaza el avance al mes equivocado.
export const createSeguimientoTarea = async (data: {
  tarea_id: string;
  mes?: number;
  año?: number;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  soporte_avance?: string;
  alertas?: string;
  revision_direccion?: string;
}) => {
  const { data: result, error } = await supabase
    .from('seguimiento_tareas')
    .insert([{ ...data, ...periodoDeFecha(data.fecha_avance) }])
    .select()
    .single();

  if (error) throw error;
  return result;
};

// Obtener tareas de seguimiento por tarea de planeación
export const getSeguimientoByTarea = async (tareaId: string, año: number) => {
  const { data, error } = await supabase
    .from('seguimiento_tareas')
    .select('*')
    .eq('tarea_id', tareaId)
    .eq('año', año)
    .order('mes', { ascending: true })
    .order('fecha_avance', { ascending: true });

  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

// Obtener tareas de seguimiento por actividad (para mantener compatibilidad)
export const getSeguimientoByActividad = async (actividadId: string, año: number) => {
  // Obtener todas las tareas de la actividad
  const { data: tareas, error: tareasError } = await supabase
    .from('tareas_planeacion')
    .select('id')
    .eq('actividad_id', actividadId);

  if (tareasError) throw tareasError;
  
  if (!tareas || tareas.length === 0) return [];

  const tareaIds = tareas.map(t => t.id);

  const { data, error } = await supabase
    .from('seguimiento_tareas')
    .select('*')
    .in('tarea_id', tareaIds)
    .eq('año', año)
    .order('mes', { ascending: true })
    .order('fecha_avance', { ascending: true });

  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

// Obtener tareas de seguimiento por mes
export const getSeguimientoByMes = async (tareaId: string, mes: number, año: number) => {
  const { data, error } = await supabase
    .from('seguimiento_tareas')
    .select('*')
    .eq('tarea_id', tareaId)
    .eq('mes', mes)
    .eq('año', año)
    .order('fecha_avance', { ascending: true });

  if (error) throw error;
  return Array.isArray(data) ? data : [];
};

// Actualizar tarea de seguimiento
export const updateSeguimientoTarea = async (id: string, data: Partial<{
  mes: number;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  soporte_avance: string;
  alertas: string;
  revision_direccion: string;
}>) => {
  const { data: result, error } = await supabase
    .from('seguimiento_tareas')
    .update(data.fecha_avance ? { ...data, ...periodoDeFecha(data.fecha_avance) } : data)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return result;
};

// Eliminar tarea de seguimiento
export const deleteSeguimientoTarea = async (id: string) => {
  const { error } = await supabase
    .from('seguimiento_tareas')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// Obtener tarea por ID con responsables
export const getTareaById = async (tareaId: string) => {
  const { data: tarea, error } = await supabase
    .from('tareas_planeacion')
    .select('*')
    .eq('id', tareaId)
    .single();

  if (error) throw error;
  
  const mapa = await getPerfilesBasicos(tarea?.responsables_ids || []);
  tarea.responsables = (tarea?.responsables_ids || []).map((id: string) => mapa[id]).filter(Boolean);
  
  return tarea;
};

// Obtener periodo por ID
export const getPeriodoById = async (periodoId: string) => {
  const { data, error } = await supabase
    .from('periodos_planeacion')
    .select('*')
    .eq('id', periodoId)
    .single();

  if (error) throw error;
  return data;
};


// Calcular ejecución total de una actividad (suma de todas sus tareas)
export const calcularEjecucionActividad = async (actividadId: string, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_ejecucion_actividad', {
    p_actividad_id: actividadId,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular ejecución total de una tarea
export const calcularEjecucionTarea = async (tareaId: string, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_ejecucion_tarea', {
    p_tarea_id: tareaId,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular ejecución de estrategia (promedio ponderado de actividades)
export const calcularEjecucionEstrategia = async (estrategiaId: string, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_ejecucion_estrategia', {
    p_estrategia_id: estrategiaId,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular ejecución de proyecto (promedio ponderado de estrategias)
export const calcularEjecucionProyecto = async (proyectoId: string, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_ejecucion_proyecto', {
    p_proyecto_id: proyectoId,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular ejecución de proceso (promedio ponderado de proyectos)
export const calcularEjecucionProceso = async (periodoId: string, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_ejecucion_proceso', {
    p_periodo_id: periodoId,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular total mensual de una tarea específica
export const calcularTotalMensualTarea = async (tareaId: string, mes: number, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_total_mensual_tarea', {
    p_tarea_id: tareaId,
    p_mes: mes,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Calcular total mensual de una actividad (suma de todas sus tareas)
export const calcularTotalMensual = async (actividadId: string, mes: number, año: number): Promise<number> => {
  const { data, error } = await supabase.rpc('calcular_total_mensual', {
    p_actividad_id: actividadId,
    p_mes: mes,
    p_año: año
  });

  if (error) throw error;
  return Number(data) || 0;
};

// Bloquear/Desbloquear un avance (solo Rector / Admin General)
export const toggleBloqueoSeguimiento = async (seguimientoId: string, bloqueado: boolean) => {
  const { error } = await supabase.rpc('toggle_bloqueo_seguimiento', {
    p_seguimiento_id: seguimientoId,
    p_bloqueado: bloqueado,
  });
  if (error) throw error;
};


// ============================================

export const getTareasByActividad = async (actividadId: string, año?: number) => {
  const { data, error } = await supabase
    .from('tareas_planeacion')
    .select('*')
    .eq('actividad_id', actividadId)
    .order('fecha_inicio', { ascending: true });

  if (error) throw error;
  const tareas = Array.isArray(data) ? data : [];

  // Responsables en una sola consulta (antes era una consulta por tarea)
  const responsablesMap = await getPerfilesBasicos(tareas.flatMap((t: any) => t.responsables_ids || []));

  return Promise.all(
    tareas.map(async (tarea: any) => {
      const responsables = (tarea.responsables_ids || [])
        .map((id: string) => responsablesMap[id])
        .filter(Boolean);
      // Ejecución del año del plan (antes se usaba el año actual del navegador,
      // por lo que un plan 2027 consultado en 2026 mostraba 0 %).
      const añoTarea = año ?? Number(String(tarea.fecha_inicio).slice(0, 4));
      const ejecucion = await calcularEjecucionTarea(tarea.id, añoTarea);
      return { ...tarea, responsables, ejecucion };
    })
  );
};

export const toggleTareaBloqueo = async (id: string, bloqueada: boolean) => {
  const { error } = await supabase.rpc('toggle_bloqueo_tarea', { p_tarea_id: id, p_bloqueada: bloqueada });
  if (error) throw error;
};

export const createTarea = async (
  actividadId: string,
  descripcion: string,
  objetivo: string,
  meta: string,
  responsablesIds: string[],
  recursos: string,
  meses: number[]
) => {
  const { data, error } = await supabase
    .from('tareas_planeacion')
    .insert({
      actividad_id: actividadId,
      descripcion,
      objetivo,
      meta,
      responsables_ids: responsablesIds,
      recursos,
      meses,
    })
    .select()
    .single();

  if (error) throw error;
  
  const mapa = await getPerfilesBasicos(data?.responsables_ids || []);
  return { ...data, responsables: (data?.responsables_ids || []).map((id: string) => mapa[id]).filter(Boolean) };
};

export const updateTarea = async (
  id: string,
  descripcion: string,
  objetivo: string,
  meta: string,
  responsablesIds: string[],
  recursos: string,
  meses: number[]
) => {
  const { data, error } = await supabase
    .from('tareas_planeacion')
    .update({
      descripcion,
      objetivo,
      meta,
      responsables_ids: responsablesIds,
      recursos,
      meses,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  
  const mapa = await getPerfilesBasicos(data?.responsables_ids || []);
  return { ...data, responsables: (data?.responsables_ids || []).map((id: string) => mapa[id]).filter(Boolean) };
};

export const deleteTarea = async (id: string) => {
  const { error } = await supabase
    .from('tareas_planeacion')
    .delete()
    .eq('id', id);

  if (error) throw error;
};

// ============= BLOQUEO DE PLANEACIÓN (RECTOR) =============
export const toggleBloqueoProyecto = async (proyectoId: string, bloqueada: boolean) => {
  const { error } = await supabase.rpc('toggle_bloqueo_proyecto', {
    p_proyecto_id: proyectoId,
    p_bloqueada: bloqueada
  });

  if (error) throw error;
};

export const toggleBloqueoEstrategia = async (estrategiaId: string, bloqueada: boolean) => {
  const { error } = await supabase.rpc('toggle_bloqueo_estrategia', {
    p_estrategia_id: estrategiaId,
    p_bloqueada: bloqueada
  });

  if (error) throw error;
};

export const toggleBloqueoActividad = async (actividadId: string, bloqueada: boolean) => {
  const { error } = await supabase.rpc('toggle_bloqueo_actividad', {
    p_actividad_id: actividadId,
    p_bloqueada: bloqueada
  });

  if (error) throw error;
};


// ============================================
// REPORTES - DESARROLLO INSTITUCIONAL
// ============================================

export interface ProcesoEjecucionReporte {
  proceso_nombre: string;
  eje: string;
  macroproceso: string;
  porcentaje_ejecucion: number;
  porcentaje_proyectado: number;
}

export interface ProyectoEjecucion {
  proyecto_id: string;
  proyecto_nombre: string;
  ponderacion: number;
  porcentaje_ejecucion: number;
  porcentaje_proyectado: number;
}

// Obtener reporte de ejecución de procesos por año y mes
export const getProcesoEjecucionReporte = async (año: number, mes: number = 12): Promise<ProcesoEjecucionReporte[]> => {
  const { data, error } = await supabase
    .rpc('get_proceso_ejecucion_reporte', { p_año: año, p_mes: mes });

  if (error) {
    console.error('Error al obtener reporte de ejecución:', error);
    throw error;
  }
  
  return Array.isArray(data) ? data : [];
};

// Obtener proyectos de un proceso específico con su porcentaje de ejecución
export const getProyectosByProceso = async (procesoNombre: string, año: number, mes: number = 12): Promise<ProyectoEjecucion[]> => {
  const { data, error } = await supabase
    .rpc('get_proyectos_by_proceso', { p_proceso_nombre: procesoNombre, p_año: año, p_mes: mes });

  if (error) {
    console.error('Error al obtener proyectos del proceso:', error);
    throw error;
  }
  
  return Array.isArray(data) ? data : [];
};

export interface EstrategiaEjecucionReporte {
  estrategia_id: string;
  estrategia_nombre: string;
  ponderacion: number;
  resultado_esperado: string;
  porcentaje_ejecucion: number;
  porcentaje_proyectado: number;
}

// Obtener estrategias de un proyecto con su porcentaje de ejecución y proyectado para reporte
export const getEstrategiasByProyectoReporte = async (
  proyectoId: string,
  año: number,
  mes: number = 12
): Promise<EstrategiaEjecucionReporte[]> => {
  const { data, error } = await supabase
    .rpc('get_estrategias_by_proyecto_reporte', {
      p_proyecto_id: proyectoId,
      p_año: año,
      p_mes: mes,
    });

  if (error) {
    console.error('Error al obtener estrategias del proyecto:', error);
    throw error;
  }

  return (Array.isArray(data) ? data : []).map((item: any) => ({
    estrategia_id: item.estrategia_id,
    estrategia_nombre: item.estrategia_nombre,
    ponderacion: Number(item.ponderacion) || 0,
    resultado_esperado: item.resultado_esperado || '',
    porcentaje_ejecucion: Number(item.porcentaje_ejecucion) || 0,
    porcentaje_proyectado: Number(item.porcentaje_proyectado) || 0,
  }));
};

// ============================================
// EXPORTACIÓN EXCEL COMPLETA
// Obtiene la jerarquía completa: proceso → proyecto → estrategia → actividad → tarea → seguimiento
// ============================================
export interface FilaReporteExcel {
  eje: string;
  macroproceso: string;
  proceso: string;
  proyecto: string;
  ponderacion_proyecto: number;
  porcentaje_ejecucion_proyecto: number;
  porcentaje_proyectado_proyecto: number;
  estrategia: string;
  ponderacion_estrategia: number;
  resultado_esperado_estrategia: string;
  actividad: string;
  meta_actividad: string;
  ponderacion_actividad: number;
  /** «Tareas» o «Plan operativo: …». */
  fuente_actividad: string;
  tarea: string;
  objetivo_tarea: string;
  meta_tarea: string;
  responsables: string;
  recursos: string;
  meses_tarea: string;
  porcentaje_ejecucion_tarea: number;
  mes_seguimiento: string;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  alertas: string;
  revision_direccion: string;
}

export const getReporteCompletoParaExcel = async (
  procesosReporte: ProcesoEjecucionReporte[],
  año: number,
  mes: number = 12
): Promise<FilaReporteExcel[]> => {
  const filas: FilaReporteExcel[] = [];

  const MESES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];

  // 1. Cargar todos los periodos del año de una sola vez
  const { data: periodos, error: periErr } = await supabase
    .from('periodos_planeacion')
    .select('id, proceso, año')
    .eq('año', año);
  if (periErr) throw periErr;

  // 2. Cargar todos los proyectos vinculados a esos periodos
  const periodoIds = (periodos || []).map((p: any) => p.id);
  if (periodoIds.length === 0) return filas;

  const { data: proyectos, error: proyErr } = await supabase
    .from('proyectos_planeacion')
    .select('id, periodo_id, nombre, ponderacion')
    .in('periodo_id', periodoIds)
    .order('created_at', { ascending: true });
  if (proyErr) throw proyErr;

  const proyectoIds = (proyectos || []).map((p: any) => p.id);
  if (proyectoIds.length === 0) return filas;

  // 3. Cargar ejecución de proyectos vía RPC (usa la misma lógica del reporte de procesos)
  const ejecucionesPorProyecto: Record<string, { ejecucion: number; proyectado: number }> = {};
  await Promise.all(
    (proyectos || []).map(async (proyecto: any) => {
      const params = { p_proyecto_id: proyecto.id, p_año: año, p_mes: mes };
      const [ejecucion, proyectado] = await Promise.all([
        supabase.rpc('calcular_ejecucion_proyecto', params),
        supabase.rpc('calcular_proyectado_proyecto', params),
      ]);
      // Mejor fallar que exportar un 0 % que no es real.
      if (ejecucion.error) throw ejecucion.error;
      if (proyectado.error) throw proyectado.error;
      ejecucionesPorProyecto[proyecto.id] = {
        ejecucion: Number(ejecucion.data) || 0,
        proyectado: Number(proyectado.data) || 0,
      };
    })
  );

  // 4. Cargar estrategias
  const { data: estrategias, error: estErr } = await supabase
    .from('estrategias_planeacion')
    .select('id, proyecto_id, nombre, ponderacion, resultado_esperado')
    .in('proyecto_id', proyectoIds)
    .order('created_at', { ascending: true });
  if (estErr) throw estErr;

  const estrategiaIds = (estrategias || []).map((e: any) => e.id);
  if (estrategiaIds.length === 0) return filas;

  // 5. Cargar actividades
  const { data: actividades, error: actErr } = await supabase
    .from('actividades_planeacion')
    .select('id, estrategia_id, descripcion, meta, ponderacion, plan_operativo_id, plan_operativo:planes_operativos(nombre)')
    .in('estrategia_id', estrategiaIds)
    .order('created_at', { ascending: true });
  if (actErr) throw actErr;

  const actividadIds = (actividades || []).map((a: any) => a.id);
  if (actividadIds.length === 0) return filas;

  // 6. Cargar tareas (solo de las actividades que se miden con ellas)
  const conPlanOperativo = (actividades || []).filter((a: any) => a.plan_operativo_id);
  const { data: tareas, error: tarErr } = await supabase
    .from('tareas_planeacion')
    .select('id, actividad_id, descripcion, objetivo, meta, responsables_ids, recursos, meses')
    .in('actividad_id', (actividades || []).filter((a: any) => !a.plan_operativo_id).map((a: any) => a.id))
    .order('fecha_inicio', { ascending: true });
  if (tarErr) throw tarErr;

  const tareaIds = (tareas || []).map((t: any) => t.id);

  // 7. Cargar ejecución de tareas (filtrada por mes)
  const ejecucionPorTarea: Record<string, number> = {};
  await Promise.all(
    (tareas || []).map(async (tarea: any) => {
      const { data: ejData, error: ejErr } = await supabase.rpc('calcular_ejecucion_tarea', {
        p_tarea_id: tarea.id,
        p_año: año,
        p_mes: mes,
      });
      if (ejErr) throw ejErr;
      ejecucionPorTarea[tarea.id] = Number(ejData) || 0;
    })
  );

  // 8. Cargar seguimientos del año hasta el mes seleccionado
  let seguimientos: any[] = [];
  if (tareaIds.length > 0) {
    const { data: segData, error: segErr } = await supabase
      .from('seguimiento_tareas')
      .select('id, tarea_id, mes, año, fecha_avance, descripcion_avance, medicion_avance, alertas, revision_direccion')
      .in('tarea_id', tareaIds)
      .eq('año', año)
      .lte('mes', mes)
      .order('mes', { ascending: true })
      .order('fecha_avance', { ascending: true });
    if (segErr) throw segErr;
    seguimientos = segData || [];
  }

  // 8b. Las demás se miden con un plan operativo: sus tareas y avances ocupan las
  // mismas columnas, para que el Excel explique el % de la actividad.
  if (conPlanOperativo.length > 0) {
    const { data: operativas, error: opErr } = await supabase
      .from('tareas_operativas')
      .select('*, avances:avances_operativos(*)')
      .in('plan_id', Array.from(new Set(conPlanOperativo.map((a: any) => a.plan_operativo_id))))
      .order('created_at');
    if (opErr) throw opErr;
    for (const t of (operativas || []) as TareaOperativa[]) {
      const avances = t.avances.filter(a => a.mes <= mes).sort((a, b) => a.mes - b.mes);
      ejecucionPorTarea[t.id] = avances.reduce((s, a) => s + Number(a.porcentaje), 0);
      seguimientos.push(...avances.map(a => ({
        tarea_id: t.id, mes: a.mes, descripcion_avance: a.descripcion,
        medicion_avance: Number(a.porcentaje), alertas: a.observaciones,
      })));
      for (const a of conPlanOperativo.filter((x: any) => x.plan_operativo_id === t.plan_id)) {
        tareas.push({
          id: t.id, actividad_id: a.id, descripcion: t.descripcion, meta: t.meta, recursos: t.recursos,
          objetivo: [t.origen, t.detalle].filter(Boolean).join(' — '),
          responsables_ids: t.responsables_ids, meses: t.meses,
        });
      }
    }
  }

  // 9. Cargar perfiles de responsables
  const todosResponsableIds = Array.from(
    new Set((tareas || []).flatMap((t: any) => t.responsables_ids || []))
  ) as string[];
  const responsablesMap: Record<string, string> = {};
  if (todosResponsableIds.length > 0) {
    const { data: perfiles } = await supabase
      .from('profiles')
      .select('id, nombre_completo')
      .in('id', todosResponsableIds);
    (perfiles || []).forEach((p: any) => { responsablesMap[p.id] = p.nombre_completo; });
  }

  // 10. Construir índices para navegación rápida
  const periodosPorProceso: Record<string, any> = {};
  (periodos || []).forEach((p: any) => { periodosPorProceso[p.proceso] = p; });

  const proyectosPorPeriodo: Record<string, any[]> = {};
  (proyectos || []).forEach((p: any) => {
    if (!proyectosPorPeriodo[p.periodo_id]) proyectosPorPeriodo[p.periodo_id] = [];
    proyectosPorPeriodo[p.periodo_id].push(p);
  });

  const estrategiasPorProyecto: Record<string, any[]> = {};
  (estrategias || []).forEach((e: any) => {
    if (!estrategiasPorProyecto[e.proyecto_id]) estrategiasPorProyecto[e.proyecto_id] = [];
    estrategiasPorProyecto[e.proyecto_id].push(e);
  });

  const actividadesPorEstrategia: Record<string, any[]> = {};
  (actividades || []).forEach((a: any) => {
    if (!actividadesPorEstrategia[a.estrategia_id]) actividadesPorEstrategia[a.estrategia_id] = [];
    actividadesPorEstrategia[a.estrategia_id].push(a);
  });

  const tareasPorActividad: Record<string, any[]> = {};
  (tareas || []).forEach((t: any) => {
    if (!tareasPorActividad[t.actividad_id]) tareasPorActividad[t.actividad_id] = [];
    tareasPorActividad[t.actividad_id].push(t);
  });

  const seguimientosPorTarea: Record<string, any[]> = {};
  seguimientos.forEach((s: any) => {
    if (!seguimientosPorTarea[s.tarea_id]) seguimientosPorTarea[s.tarea_id] = [];
    seguimientosPorTarea[s.tarea_id].push(s);
  });

  // 11. Construir filas
  procesosReporte.forEach((procesoReporte) => {
    const periodo = periodosPorProceso[procesoReporte.proceso_nombre];
    const proyectosDeProceso = periodo ? (proyectosPorPeriodo[periodo.id] || []) : [];

    // Si no hay proyectos aún, igual incluimos una fila con el proceso
    if (proyectosDeProceso.length === 0) {
      filas.push({
        eje: procesoReporte.eje,
        macroproceso: procesoReporte.macroproceso,
        proceso: procesoReporte.proceso_nombre,
        proyecto: '', ponderacion_proyecto: 0,
        porcentaje_ejecucion_proyecto: procesoReporte.porcentaje_ejecucion,
        porcentaje_proyectado_proyecto: procesoReporte.porcentaje_proyectado,
        estrategia: '', ponderacion_estrategia: 0, resultado_esperado_estrategia: '',
        actividad: '', meta_actividad: '', ponderacion_actividad: 0, fuente_actividad: '',
        tarea: '', objetivo_tarea: '', meta_tarea: '',
        responsables: '', recursos: '', meses_tarea: '',
        porcentaje_ejecucion_tarea: 0,
        mes_seguimiento: '', fecha_avance: '', descripcion_avance: '',
        medicion_avance: 0, alertas: '', revision_direccion: '',
      });
      return;
    }

    proyectosDeProceso.forEach((proyecto: any) => {
      const ejProyecto = ejecucionesPorProyecto[proyecto.id] || { ejecucion: 0, proyectado: 0 };
      const estrategiasDeProyecto = estrategiasPorProyecto[proyecto.id] || [];

      if (estrategiasDeProyecto.length === 0) {
        filas.push({
          eje: procesoReporte.eje, macroproceso: procesoReporte.macroproceso,
          proceso: procesoReporte.proceso_nombre,
          proyecto: proyecto.nombre, ponderacion_proyecto: proyecto.ponderacion,
          porcentaje_ejecucion_proyecto: ejProyecto.ejecucion,
          porcentaje_proyectado_proyecto: ejProyecto.proyectado,
          estrategia: '', ponderacion_estrategia: 0, resultado_esperado_estrategia: '',
          actividad: '', meta_actividad: '', ponderacion_actividad: 0, fuente_actividad: '',
          tarea: '', objetivo_tarea: '', meta_tarea: '',
          responsables: '', recursos: '', meses_tarea: '',
          porcentaje_ejecucion_tarea: 0,
          mes_seguimiento: '', fecha_avance: '', descripcion_avance: '',
          medicion_avance: 0, alertas: '', revision_direccion: '',
        });
        return;
      }

      estrategiasDeProyecto.forEach((estrategia: any) => {
        const actividadesDeEstrategia = actividadesPorEstrategia[estrategia.id] || [];

        if (actividadesDeEstrategia.length === 0) {
          filas.push({
            eje: procesoReporte.eje, macroproceso: procesoReporte.macroproceso,
            proceso: procesoReporte.proceso_nombre,
            proyecto: proyecto.nombre, ponderacion_proyecto: proyecto.ponderacion,
            porcentaje_ejecucion_proyecto: ejProyecto.ejecucion,
            porcentaje_proyectado_proyecto: ejProyecto.proyectado,
            estrategia: estrategia.nombre, ponderacion_estrategia: estrategia.ponderacion,
            resultado_esperado_estrategia: estrategia.resultado_esperado || '',
            actividad: '', meta_actividad: '', ponderacion_actividad: 0, fuente_actividad: '',
            tarea: '', objetivo_tarea: '', meta_tarea: '',
            responsables: '', recursos: '', meses_tarea: '',
            porcentaje_ejecucion_tarea: 0,
            mes_seguimiento: '', fecha_avance: '', descripcion_avance: '',
            medicion_avance: 0, alertas: '', revision_direccion: '',
          });
          return;
        }

        actividadesDeEstrategia.forEach((actividad: any) => {
          const tareasDeActividad = tareasPorActividad[actividad.id] || [];
          const fuente = actividad.plan_operativo ? `Plan operativo: ${actividad.plan_operativo.nombre}` : 'Tareas';

          if (tareasDeActividad.length === 0) {
            filas.push({
              eje: procesoReporte.eje, macroproceso: procesoReporte.macroproceso,
              proceso: procesoReporte.proceso_nombre,
              proyecto: proyecto.nombre, ponderacion_proyecto: proyecto.ponderacion,
              porcentaje_ejecucion_proyecto: ejProyecto.ejecucion,
              porcentaje_proyectado_proyecto: ejProyecto.proyectado,
              estrategia: estrategia.nombre, ponderacion_estrategia: estrategia.ponderacion,
              resultado_esperado_estrategia: estrategia.resultado_esperado || '',
              actividad: actividad.descripcion, meta_actividad: actividad.meta || '',
              ponderacion_actividad: actividad.ponderacion,
              fuente_actividad: fuente,
              tarea: '', objetivo_tarea: '', meta_tarea: '',
              responsables: '', recursos: '', meses_tarea: '',
              porcentaje_ejecucion_tarea: 0,
              mes_seguimiento: '', fecha_avance: '', descripcion_avance: '',
              medicion_avance: 0, alertas: '', revision_direccion: '',
            });
            return;
          }

          tareasDeActividad.forEach((tarea: any) => {
            const nombresResponsables = (tarea.responsables_ids || [])
              .map((id: string) => responsablesMap[id] || id)
              .join('; ');
            const ejecucionTarea = ejecucionPorTarea[tarea.id] || 0;
            const seguimientosDeTarea = seguimientosPorTarea[tarea.id] || [];

            if (seguimientosDeTarea.length === 0) {
              filas.push({
                eje: procesoReporte.eje, macroproceso: procesoReporte.macroproceso,
                proceso: procesoReporte.proceso_nombre,
                proyecto: proyecto.nombre, ponderacion_proyecto: proyecto.ponderacion,
                porcentaje_ejecucion_proyecto: ejProyecto.ejecucion,
                porcentaje_proyectado_proyecto: ejProyecto.proyectado,
                estrategia: estrategia.nombre, ponderacion_estrategia: estrategia.ponderacion,
                resultado_esperado_estrategia: estrategia.resultado_esperado || '',
                actividad: actividad.descripcion, meta_actividad: actividad.meta || '',
                ponderacion_actividad: actividad.ponderacion,
                fuente_actividad: fuente,
                tarea: tarea.descripcion, objetivo_tarea: tarea.objetivo || '',
                meta_tarea: tarea.meta || '',
                responsables: nombresResponsables, recursos: tarea.recursos || '',
                meses_tarea: textoMeses(tarea.meses),
                porcentaje_ejecucion_tarea: ejecucionTarea,
                mes_seguimiento: '', fecha_avance: '', descripcion_avance: '',
                medicion_avance: 0, alertas: '', revision_direccion: '',
              });
              return;
            }

            seguimientosDeTarea.forEach((seg: any) => {
              filas.push({
                eje: procesoReporte.eje, macroproceso: procesoReporte.macroproceso,
                proceso: procesoReporte.proceso_nombre,
                proyecto: proyecto.nombre, ponderacion_proyecto: proyecto.ponderacion,
                porcentaje_ejecucion_proyecto: ejProyecto.ejecucion,
                porcentaje_proyectado_proyecto: ejProyecto.proyectado,
                estrategia: estrategia.nombre, ponderacion_estrategia: estrategia.ponderacion,
                resultado_esperado_estrategia: estrategia.resultado_esperado || '',
                actividad: actividad.descripcion, meta_actividad: actividad.meta || '',
                ponderacion_actividad: actividad.ponderacion,
                fuente_actividad: fuente,
                tarea: tarea.descripcion, objetivo_tarea: tarea.objetivo || '',
                meta_tarea: tarea.meta || '',
                responsables: nombresResponsables, recursos: tarea.recursos || '',
                meses_tarea: textoMeses(tarea.meses),
                porcentaje_ejecucion_tarea: ejecucionTarea,
                mes_seguimiento: MESES[(seg.mes || 1) - 1] || String(seg.mes),
                fecha_avance: seg.fecha_avance || '',
                descripcion_avance: seg.descripcion_avance || '',
                medicion_avance: seg.medicion_avance || 0,
                alertas: seg.alertas || '',
                revision_direccion: seg.revision_direccion || '',
              });
            });
          });
        });
      });
    });
  });

  return filas;
};

// ============================================
// EXPORTACIÓN EXCEL DE SEGUIMIENTOS COMPLETOS
// Devuelve todos los avances registrados del año con jerarquía completa
// proceso → proyecto → estrategia → actividad → tarea → avance
// ============================================
export interface FilaSeguimientoExcel {
  proceso: string;
  proyecto: string;
  ponderacion_proyecto: number;
  estrategia: string;
  ponderacion_estrategia: number;
  resultado_esperado: string;
  actividad: string;
  meta_actividad: string;
  ponderacion_actividad: number;
  tarea: string;
  objetivo_tarea: string;
  meta_tarea: string;
  responsables: string;
  recursos: string;
  meses_tarea: string;
  mes_numero: number;
  mes_nombre: string;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  alertas: string;
  revision_direccion: string;
}

const MESES_NOMBRES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const getSeguimientosCompletoExcel = async (año: number): Promise<FilaSeguimientoExcel[]> => {
  // 1. Obtener todos los avances con jerarquía via RPC
  const { data, error } = await supabase.rpc('get_seguimientos_completo_excel', { p_año: año });
  if (error) throw error;
  const filas = Array.isArray(data) ? data : [];
  if (filas.length === 0) return [];

  // 2. Cargar nombres de responsables en batch
  const todosIds = Array.from(
    new Set(filas.flatMap((f: any) => f.responsables_ids || []))
  ) as string[];
  const responsablesMap: Record<string, string> = {};
  if (todosIds.length > 0) {
    const { data: perfiles } = await supabase
      .from('profiles')
      .select('id, nombre_completo')
      .in('id', todosIds);
    (perfiles || []).forEach((p: any) => { responsablesMap[p.id] = p.nombre_completo; });
  }

  // 3. Mapear a filas del Excel
  return filas.map((f: any): FilaSeguimientoExcel => ({
    proceso: f.proceso || '',
    proyecto: f.proyecto || '',
    ponderacion_proyecto: f.ponderacion_proyecto || 0,
    estrategia: f.estrategia || '',
    ponderacion_estrategia: f.ponderacion_estrategia || 0,
    resultado_esperado: f.resultado_esperado || '',
    actividad: f.actividad || '',
    meta_actividad: f.meta_actividad || '',
    ponderacion_actividad: f.ponderacion_actividad || 0,
    tarea: f.tarea || '',
    objetivo_tarea: f.objetivo_tarea || '',
    meta_tarea: f.meta_tarea || '',
    responsables: (f.responsables_ids || [])
      .map((id: string) => responsablesMap[id] || id)
      .join('; '),
    recursos: f.recursos || '',
    meses_tarea: textoMeses(f.meses),
    mes_numero: f.mes || 0,
    mes_nombre: MESES_NOMBRES[(f.mes || 1) - 1] || String(f.mes),
    fecha_avance: f.fecha_avance || '',
    descripcion_avance: f.descripcion_avance || '',
    medicion_avance: f.medicion_avance || 0,
    alertas: f.alertas || '',
    revision_direccion: f.revision_direccion || '',
  }));
};


// ============================================
// PLANES OPERATIVOS (formato único)
// ============================================

// planes_operativos apunta dos veces a profiles (responsable y autor): hay que
// indicar la llave foránea o PostgREST no sabe cuál usar.
const PLAN_OPERATIVO_SELECT =
  '*, tipo:tipos_plan_operativo(*), proceso:procesos(nombre), responsable:profiles!planes_operativos_responsable_id_fkey(nombre_completo)';

/** RLS no da error al negar un UPDATE/DELETE: devuelve cero filas. */
const exigirCambio = (filas: unknown[] | null, mensaje: string) => {
  if (!filas?.length) throw new Error(mensaje);
};
const SIN_PERMISO_PLAN = 'No tienes permiso o el plan está bloqueado.';

export interface PlanParaMedir {
  id: string;
  nombre: string;
  tareas: { meses: number[] }[];
}
export type TipoPlanOperativoInput = Omit<TipoPlanOperativo, 'id'>;
export type PlanOperativoInput = Pick<PlanOperativo,
  'tipo_id' | 'proceso_id' | 'nombre' | 'objetivo' | 'año' | 'responsable_id'>;
export type TareaOperativaInput = Omit<TareaOperativa, 'id' | 'avances'>;
export type AvanceOperativoInput = Omit<AvanceOperativo, 'id'>;

export const getTiposPlanOperativo = async (): Promise<TipoPlanOperativo[]> => {
  const { data, error } = await supabase.from('tipos_plan_operativo').select('*').order('nombre');
  if (error) throw error;
  return (data || []) as TipoPlanOperativo[];
};

export const saveTipoPlanOperativo = async (id: string | null, tipo: TipoPlanOperativoInput) => {
  const tabla = supabase.from('tipos_plan_operativo');
  const { data, error } = await (id ? tabla.update(tipo).eq('id', id) : tabla.insert(tipo)).select('id');
  if (error) throw error;
  exigirCambio(data, 'No tienes permiso para modificar los tipos de plan.');
};

export const deleteTipoPlanOperativo = async (id: string) => {
  const { data, error } = await supabase.from('tipos_plan_operativo').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, 'No tienes permiso para eliminar tipos de plan.');
};

/** Años que ya tienen planes operativos. */
export const getAñosPlanesOperativos = async (): Promise<number[]> => {
  const { data, error } = await supabase.from('planes_operativos').select('año');
  if (error) throw error;
  return Array.from(new Set(((data || []) as unknown as { año: number }[]).map(p => p.año)));
};

export const getPlanesOperativos = async (año: number): Promise<PlanOperativo[]> => {
  const { data, error } = await supabase
    .from('planes_operativos').select(PLAN_OPERATIVO_SELECT).eq('año', año).order('nombre');
  if (error) throw error;
  return (data || []) as unknown as PlanOperativo[];
};

export const getResumenPlanesOperativos = async (año: number, mes: number): Promise<ResumenPlanOperativo[]> => {
  const { data, error } = await supabase.rpc('get_resumen_planes_operativos', { p_año: año, p_mes: mes });
  if (error) throw error;
  return (data || []) as ResumenPlanOperativo[];
};

/** null si el plan no existe (p. ej. enlace de una notificación antigua). */
export const getPlanOperativo = async (id: string): Promise<PlanOperativo | null> => {
  const { data, error } = await supabase
    .from('planes_operativos').select(PLAN_OPERATIVO_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as unknown as PlanOperativo | null;
};

/** Planes con los que se puede medir una actividad: los del proceso en ese año. */
export const getPlanesParaMedir = async (procesoId: string, año: number): Promise<PlanParaMedir[]> => {
  const { data, error } = await supabase
    .from('planes_operativos')
    .select('id, nombre, tareas:tareas_operativas(meses)')
    .eq('proceso_id', procesoId).eq('año', año).order('nombre');
  if (error) throw error;
  return (data || []) as unknown as PlanParaMedir[];
};

/** Actividades de planes de acción cuya ejecución sale de este plan operativo. */
export const getActividadesDePlanOperativo = async (planId: string): Promise<{ id: string; descripcion: string }[]> => {
  const { data, error } = await supabase
    .from('actividades_planeacion').select('id, descripcion').eq('plan_operativo_id', planId).order('created_at');
  if (error) throw error;
  return data || [];
};

export const savePlanOperativo = async (id: string | null, plan: PlanOperativoInput): Promise<string> => {
  const tabla = supabase.from('planes_operativos');
  const { data, error } = await (id ? tabla.update(plan).eq('id', id) : tabla.insert(plan)).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_PLAN);
  return (data as { id: string }[])[0].id;
};

/** Solo el Rector. */
export const setBloqueoPlanOperativo = async (id: string, bloqueado: boolean) => {
  const { data, error } = await supabase
    .from('planes_operativos').update({ bloqueado }).eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, 'Solo el Rector puede bloquear o desbloquear planes operativos.');
};

/** Solo el Rector; borra también sus tareas y avances. */
export const deletePlanOperativo = async (id: string) => {
  const { data, error } = await supabase.from('planes_operativos').delete().eq('id', id).select('id');
  if (error) {
    throw error.code === '23503'
      ? new Error('Este plan mide actividades de un plan de acción. Cámbialas primero a «Sus tareas» en Planes de Acción.')
      : error;
  }
  exigirCambio(data, 'Solo el Rector puede eliminar planes operativos, y deben estar desbloqueados.');
};

export const getTareasOperativas = async (planId: string): Promise<TareaOperativa[]> => {
  const { data, error } = await supabase
    .from('tareas_operativas')
    .select('*, avances:avances_operativos(*)')
    .eq('plan_id', planId)
    .order('created_at');
  if (error) throw error;
  return ((data || []) as TareaOperativa[]).map(t => ({
    ...t, avances: [...t.avances].sort((a, b) => a.mes - b.mes),
  }));
};

export const saveTareaOperativa = async (id: string | null, tarea: TareaOperativaInput) => {
  const tabla = supabase.from('tareas_operativas');
  const { data, error } = await (id ? tabla.update(tarea).eq('id', id) : tabla.insert(tarea)).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_PLAN);
};

export const deleteTareaOperativa = async (id: string) => {
  const { data, error } = await supabase.from('tareas_operativas').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, 'No se eliminó: si la tarea ya tiene avances, solo puede hacerlo el Rector.');
};

export const saveAvanceOperativo = async (id: string | null, avance: AvanceOperativoInput) => {
  const tabla = supabase.from('avances_operativos');
  const { data, error } = await (id ? tabla.update(avance).eq('id', id) : tabla.insert(avance)).select('id');
  if (error) {
    throw error.code === '23505'
      ? new Error('Otra persona ya registró el avance de este mes. Recarga la página para verlo.')
      : error;
  }
  exigirCambio(data, SIN_PERMISO_PLAN);
};

export const deleteAvanceOperativo = async (id: string) => {
  const { data, error } = await supabase.from('avances_operativos').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_PLAN);
};

// ============================================
// EVALUACIÓN DE DESEMPEÑO
// ============================================
// Aquí RLS no muestra todo a todos: cada quien recibe su evaluación, las de su
// equipo, las de su proceso (líder) o todas (Talento Humano y Rector).

const SIN_PERMISO_DESEMPENO = 'No tienes permiso o el acta ya no está abierta.';

export type PeriodoDesempenoInput = Omit<PeriodoDesempeno, 'id'>;
export type TablaDesempeno = 'compromisos_desempeno' | 'kpi_desempeno' | 'potencialidades_desempeno';
export type CompromisoInput = Pick<CompromisoDesempeno, 'descripcion' | 'meta' | 'evidencia_esperada' | 'fecha_limite' | 'peso'>;
export type KpiInput = Pick<KpiDesempeno, 'nombre' | 'formula' | 'unidad' | 'sentido' | 'meta' | 'peso'>;
export type PotencialidadInput = Pick<PotencialidadDesempeno, 'concepto_codigo' | 'accion_mejora'>;

export const getPeriodosDesempeno = async (): Promise<PeriodoDesempeno[]> => {
  const { data, error } = await supabase
    .from('periodos_desempeno').select('*').order('fecha_inicio', { ascending: false });
  if (error) throw error;
  return (data || []) as PeriodoDesempeno[];
};

export const savePeriodoDesempeno = async (id: string | null, periodo: PeriodoDesempenoInput): Promise<string> => {
  const tabla = supabase.from('periodos_desempeno');
  const { data, error } = await (id ? tabla.update(periodo).eq('id', id) : tabla.insert(periodo)).select('id');
  if (error) throw error.code === '23505' ? new Error('Ya existe un periodo con ese nombre.') : error;
  exigirCambio(data, 'No tienes permiso para administrar periodos.');
  return (data as { id: string }[])[0].id;
};

export const getConceptosDesempeno = async (): Promise<ConceptoDesempeno[]> => {
  const { data, error } = await supabase.from('conceptos_desempeno').select('*').order('orden');
  if (error) throw error;
  return (data || []) as ConceptoDesempeno[];
};

export const getEvaluacionesDesempeno = async (periodoId: string): Promise<EvaluacionDesempeno[]> => {
  const { data, error } = await supabase
    .from('evaluaciones_desempeno').select('*').eq('periodo_id', periodoId).order('evaluado_nombre');
  if (error) throw error;
  return (data || []) as EvaluacionDesempeno[];
};

/** Último jefe inmediato de cada persona, para proponerlo al abrir un periodo nuevo. */
export const getUltimosJefes = async (): Promise<Record<string, string>> => {
  const { data, error } = await supabase
    .from('evaluaciones_desempeno').select('evaluado_id, jefe_id').order('created_at');
  if (error) throw error;
  const jefes: Record<string, string> = {};
  (data || []).forEach(e => { if (e.evaluado_id && e.jefe_id) jefes[e.evaluado_id] = e.jefe_id; });
  return jefes;
};

/** null si no existe o no se tiene acceso (RLS no distingue los dos casos). */
export const getEvaluacionDesempeno = async (id: string): Promise<EvaluacionCompleta | null> => {
  const { data, error } = await supabase
    .from('evaluaciones_desempeno')
    .select(`*, periodo:periodos_desempeno(*), compromisos:compromisos_desempeno(*), kpis:kpi_desempeno(*),
      potencialidades:potencialidades_desempeno(*, concepto:conceptos_desempeno(*)),
      evidencias:evidencias_desempeno(*), eventos:eventos_desempeno(*)`)
    .eq('id', id)
    .order('created_at', { referencedTable: 'compromisos' })
    .order('created_at', { referencedTable: 'kpis' })
    .order('created_at', { referencedTable: 'potencialidades' })
    .order('created_at', { referencedTable: 'evidencias' })
    .order('id', { referencedTable: 'eventos' })
    .maybeSingle();
  if (error) throw error;
  return data as unknown as EvaluacionCompleta | null;
};

export const calcularDesempeno = async (id: string): Promise<CalculoDesempeno | null> => {
  const { data, error } = await supabase.rpc('calcular_desempeno', { p_evaluacion: id });
  if (error) throw error;
  return ((data || []) as CalculoDesempeno[])[0] ?? null;
};

export const crearEvaluacionesDesempeno = async (
  filas: { periodo_id: string; evaluado_id: string; jefe_id: string; aplica_kpi: boolean }[],
) => {
  const { error } = await supabase.from('evaluaciones_desempeno').insert(filas);
  if (error) {
    throw error.code === '23505'
      ? new Error('Alguna de estas personas ya tiene evaluación en el periodo. Recarga la página.')
      : error;
  }
};

export const updateEvaluacionDesempeno = async (
  id: string, cambios: Partial<TextosActaDesempeno> & { jefe_id?: string; aplica_kpi?: boolean },
) => {
  const { data, error } = await supabase.from('evaluaciones_desempeno').update(cambios).eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_DESEMPENO);
};

export const deleteEvaluacionDesempeno = async (id: string) => {
  const { data, error } = await supabase.from('evaluaciones_desempeno').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, 'No se eliminó: ya tiene firmas registradas.');
};

export const agregarADesempeno = async (
  tabla: TablaDesempeno, evaluacionId: string, fila: CompromisoInput | KpiInput | PotencialidadInput,
) => {
  const { error } = await supabase.from(tabla).insert({ ...fila, evaluacion_id: evaluacionId });
  if (error) throw error.code === '23505' ? new Error('Esa potencialidad ya está en la lista.') : error;
};

export const updateEnDesempeno = async (tabla: TablaDesempeno, id: string, cambios: object) => {
  const { data, error } = await supabase.from(tabla).update(cambios).eq('id', id).select('id');
  if (error) throw error.code === '23505' ? new Error('Esa potencialidad ya está en la lista.') : error;
  exigirCambio(data, SIN_PERMISO_DESEMPENO);
};

export const quitarDeDesempeno = async (tabla: TablaDesempeno, id: string) => {
  const { data, error } = await supabase.from(tabla).delete().eq('id', id).select('id');
  if (error) {
    throw error.code === '23503' ? new Error('No se puede eliminar: ya tiene evidencias registradas.') : error;
  }
  exigirCambio(data, SIN_PERMISO_DESEMPENO);
};

export const agregarEvidenciaDesempeno = async (
  evidencia: Pick<EvidenciaDesempeno, 'compromiso_id' | 'descripcion' | 'enlace'> & { evaluacion_id: string },
) => {
  const { error } = await supabase.from('evidencias_desempeno').insert(evidencia);
  if (error) throw error;
};

export const deleteEvidenciaDesempeno = async (id: string) => {
  const { data, error } = await supabase.from('evidencias_desempeno').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_DESEMPENO);
};

/** Firmar, aceptar, devolver, reabrir… El servidor valida quién y cuándo. */
export const accionActaDesempeno = async (id: string, accion: AccionActa, comentario?: string, etapa?: number) => {
  const { error } = await supabase.rpc('accion_acta_desempeno', {
    p_evaluacion: id, p_accion: accion, p_comentario: comentario?.trim() || null, p_etapa: etapa ?? null,
  });
  if (error) throw error;
};

// ============================================
// INDICADORES
// ============================================

const INDICADOR_SELECT =
  '*, proceso:procesos(nombre), responsable:profiles!indicadores_responsable_id_fkey(nombre_completo, email), mediciones:mediciones_indicador(*)';
const SIN_PERMISO_INDICADOR = 'No tienes permiso para modificar este indicador.';

export type IndicadorInput = Omit<Indicador, 'id' | 'proceso' | 'responsable' | 'mediciones'>;
export type MedicionInput = Pick<MedicionIndicador,
  'indicador_id' | 'año' | 'periodo' | 'valores' | 'no_aplica' | 'meta' | 'interpretacion' | 'observaciones' | 'acciones' | 'soporte'>;

const ordenarMediciones = (i: Indicador): Indicador => ({
  ...i, mediciones: [...i.mediciones].sort((a, b) => a.año - b.año || a.periodo - b.periodo),
});

/** Rector, Admin General o líder de Gestión de Calidad: fichas, metas, responsables, importar y cierres. */
export const esAdminIndicadores = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('es_admin_indicadores');
  if (error) throw error;
  return data === true;
};

/** Primer año con datos, para ofrecer toda la historia; null si aún no hay. */
export const getPrimerAñoIndicadores = async (): Promise<number | null> => {
  const { data, error } = await supabase.from('mediciones_indicador').select('año').order('año').limit(1);
  if (error) throw error;
  return (data as unknown as { año: number }[])[0]?.año ?? null;
};

/** Cambia el responsable de varios indicadores (null = dejarlos sin asignar). Devuelve cuántos cambiaron. */
export const asignarIndicadores = async (ids: string[], responsableId: string | null): Promise<number> => {
  const { data, error } = await supabase.rpc('asignar_indicadores', { p_ids: ids, p_responsable_id: responsableId });
  if (error) throw error;
  return data as number;
};

/** Todas las fichas, con las mediciones de unos años (o todas, para exportar). */
export const getIndicadores = async (años?: number[]): Promise<Indicador[]> => {
  let consulta = supabase.from('indicadores').select(INDICADOR_SELECT);
  if (años) consulta = consulta.in('mediciones.año', años);
  const { data, error } = await consulta.order('codigo');
  if (error) throw error;
  return ((data || []) as unknown as Indicador[]).map(ordenarMediciones);
};

export const getIndicador = async (id: string): Promise<Indicador | null> => {
  const { data, error } = await supabase.from('indicadores').select(INDICADOR_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? ordenarMediciones(data as unknown as Indicador) : null;
};

export const saveIndicador = async (id: string | null, indicador: IndicadorInput): Promise<string> => {
  const tabla = supabase.from('indicadores');
  const { data, error } = await (id ? tabla.update(indicador).eq('id', id) : tabla.insert(indicador)).select('id');
  if (error) throw error.code === '23505' ? new Error('Ya existe un indicador con ese código.') : error;
  exigirCambio(data, SIN_PERMISO_INDICADOR);
  return (data as { id: string }[])[0].id;
};

export const deleteIndicador = async (id: string) => {
  const { data, error } = await supabase.from('indicadores').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_INDICADOR);
};

export const saveMedicionIndicador = async (id: string | null, medicion: MedicionInput) => {
  const tabla = supabase.from('mediciones_indicador');
  const { data, error } = await (id ? tabla.update(medicion).eq('id', id) : tabla.insert(medicion)).select('id');
  if (error) {
    throw error.code === '23505'
      ? new Error('Otra persona ya registró este periodo. Recarga la página para verlo.')
      : error;
  }
  exigirCambio(data, SIN_PERMISO_INDICADOR);
};

export const deleteMedicionIndicador = async (id: string) => {
  const { data, error } = await supabase.from('mediciones_indicador').delete().eq('id', id).select('id');
  if (error) throw error;
  exigirCambio(data, SIN_PERMISO_INDICADOR);
};

export const getCierresIndicadores = async (): Promise<CierreIndicadores[]> => {
  const { data, error } = await supabase.from('cierres_indicadores').select('año, semestre');
  if (error) throw error;
  return (data || []) as unknown as CierreIndicadores[];
};

/** Solo quien administra los indicadores. */
export const setCierreIndicadores = async (año: number, semestre: number, cerrado: boolean) => {
  const tabla = supabase.from('cierres_indicadores');
  const { data, error } = await (cerrado
    ? tabla.insert({ año, semestre })
    : tabla.delete().eq('año', año).eq('semestre', semestre)).select('semestre');
  if (error) throw error;
  exigirCambio(data, 'Solo quien administra los indicadores puede cerrar o reabrir semestres.');
};

/** Carga masiva en una sola transacción: si una fila falla, no se guarda ninguna. */
export const importarIndicadores = async (
  indicadores: object[], mediciones: object[],
): Promise<{ indicadores: number; mediciones: number }> => {
  const { data, error } = await supabase.rpc('importar_indicadores', {
    p_indicadores: indicadores, p_mediciones: mediciones,
  });
  if (error) throw error;
  return data as { indicadores: number; mediciones: number };
};
