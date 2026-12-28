// Tipos de dominio de GestiNOVA — Desarrollo Institucional

/** Roles de la plataforma (columna `profiles.role`). */
export type UserRole = 'rector' | 'admin' | 'admin_di' | 'lider' | 'colaborador';

export const ROLE_LABELS: Record<UserRole, string> = {
  rector: 'Rector',
  admin: 'Admin General',
  admin_di: 'Admin Desarrollo Institucional',
  lider: 'Líder de proceso',
  colaborador: 'Colaborador',
};

export const ROLES_ORDEN: UserRole[] = ['rector', 'admin', 'admin_di', 'lider', 'colaborador'];

/** Rector y Admin General: acceso total, incluido bloquear/desbloquear. */
export const FULL_ACCESS_ROLES: UserRole[] = ['rector', 'admin'];
/** Pueden crear y editar la estructura de los planes de acción. */
export const PLANNER_ROLES: UserRole[] = ['rector', 'admin', 'admin_di'];
/** Pueden administrar usuarios y la estructura organizacional. */
export const CONFIG_ROLES: UserRole[] = ['rector', 'admin'];

export interface Profile {
  id: string;
  email: string;
  nombre_completo: string;
  cargo: string | null;
  proceso_id: string | null;
  avatar_url: string | null;
  role: UserRole;
  activo: boolean;
  created_at: string;
  updated_at: string;
  /** Permiso de Talento Humano: administra la Evaluación de Desempeño (solo lo da el Rector). */
  gestiona_desempeno?: boolean;
  /** Datos derivados de `procesos` (vista `perfiles_detalle`). */
  proceso?: string | null;
  macroproceso?: string | null;
  eje?: string | null;
}

export type EjeType = 'Estratégico' | 'Misional' | 'Apoyo';

export interface Proceso {
  id: string;
  eje: string;
  macroproceso: string;
  nombre: string;
  orden: number;
  activo: boolean;
  created_at?: string;
}

export interface Notificacion {
  id: string;
  user_id: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  link: string | null;
  leida: boolean;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Planeación
// ---------------------------------------------------------------------------

export interface PeriodoPlaneacion {
  id: string;
  proceso_id: string;
  /** Nombre del proceso (desnormalizado para reportes). */
  proceso: string;
  año: number;
  created_at: string;
  created_by: string | null;
}

export interface ProyectoPlaneacion {
  id: string;
  periodo_id: string;
  nombre: string;
  ponderacion: number;
  bloqueada: boolean;
  created_at: string;
}

export interface EstrategiaPlaneacion {
  id: string;
  proyecto_id: string;
  nombre: string;
  ponderacion: number;
  resultado_esperado: string;
  bloqueada: boolean;
  created_at: string;
}

export interface ActividadPlaneacion {
  id: string;
  estrategia_id: string;
  descripcion: string;
  meta: string;
  ponderacion: number;
  bloqueada: boolean;
  created_at: string;
}

export interface TareaPlaneacion {
  id: string;
  actividad_id: string;
  descripcion: string;
  objetivo: string;
  meta: string;
  responsables_ids: string[];
  recursos: string | null;
  /** Meses programados (1-12); la base de datos deriva de aquí las fechas. */
  meses: number[];
  fecha_inicio: string;
  fecha_fin: string;
  bloqueada: boolean;
  created_at: string;
}

export interface SeguimientoTarea {
  id: string;
  tarea_id: string;
  mes: number;
  año: number;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  soporte_avance: string | null;
  alertas: string;
  revision_direccion: string;
  bloqueado: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Planes operativos (formato único para cualquier fuente)
// ---------------------------------------------------------------------------

export interface TipoPlanOperativo {
  id: string;
  nombre: string;
  /** Título del origen de la tarea en este tipo (Riesgo, Grupo de interés…). */
  etiqueta_origen: string;
  etiqueta_detalle: string;
  /** Opciones de clasificación; vacío = el campo no se muestra. */
  clasificaciones: string[];
  activo: boolean;
}

export interface PlanOperativo {
  id: string;
  tipo_id: string;
  proceso_id: string;
  nombre: string;
  objetivo: string | null;
  año: number;
  responsable_id: string | null;
  bloqueado: boolean;
  tipo: TipoPlanOperativo;
  proceso: { nombre: string };
  responsable: { nombre_completo: string } | null;
}

/** Totales de un plan al mes de corte (RPC `get_resumen_planes_operativos`). */
export interface ResumenPlanOperativo {
  plan_id: string;
  total_tareas: number;
  tareas_cumplidas: number;
  tareas_atrasadas: number;
  porcentaje_ejecucion: number;
  porcentaje_esperado: number;
}

export interface AvanceOperativo {
  id: string;
  tarea_id: string;
  mes: number;
  /** Lo ejecutado en el mes, no el acumulado. */
  porcentaje: number;
  descripcion: string;
  evidencia: string | null;
  observaciones: string | null;
}

export interface TareaOperativa {
  id: string;
  plan_id: string;
  origen: string;
  clasificacion: string | null;
  detalle: string | null;
  descripcion: string;
  meta: string;
  indicador: string | null;
  recursos: string | null;
  responsables_ids: string[];
  /** Meses programados (1-12) del año del plan. */
  meses: number[];
  avances: AvanceOperativo[];
}

// ---------------------------------------------------------------------------
// Evaluación de Desempeño
// ---------------------------------------------------------------------------

/** 1 = compromisos, 2 = evaluación intermedia, 3 = evaluación final. */
export type EtapaDesempeno = 1 | 2 | 3;
export type EstadoDesempeno = 'borrador' | 'por_aceptar' | 'cerrada' | 'en_revision';
export type NivelDesempeno = 'destacado' | 'satisfactorio' | 'no_satisfactorio';

export interface PeriodoDesempeno {
  id: string;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
  limite_compromisos: string;
  limite_intermedia: string;
  limite_final: string;
  /** Pesos de quien tiene KPI; sin KPI, su peso se suma al de compromisos. */
  peso_compromisos: number;
  peso_kpi: number;
  peso_potencialidades: number;
  peso_coevaluacion: number;
}

export interface ConceptoDesempeno {
  codigo: string;
  categoria: string;
  nombre: string;
  definicion: string;
  orden: number;
}

/** Textos que escribe el jefe en las actas 2 y 3. */
export interface TextosActaDesempeno {
  conclusiones_intermedia: string | null;
  acuerdos_intermedia: string | null;
  sintesis_resultados: string | null;
  fortalezas: string | null;
  aspectos_mejorar: string | null;
  necesidades_formacion: string | null;
  observaciones_finales: string | null;
}

export interface EvaluacionDesempeno extends TextosActaDesempeno {
  id: string;
  periodo_id: string;
  evaluado_id: string | null;
  jefe_id: string | null;
  proceso_id: string | null;
  /** Nombres y cargos copiados al crearla: el acta no cambia si cambia el perfil. */
  evaluado_nombre: string;
  evaluado_cargo: string | null;
  jefe_nombre: string;
  jefe_cargo: string | null;
  proceso_nombre: string | null;
  aplica_kpi: boolean;
  etapa: EtapaDesempeno;
  estado: EstadoDesempeno;
  coevaluacion_omitida: boolean;
  resultado: number | null;
  nivel: NivelDesempeno | null;
}

export interface CompromisoDesempeno {
  id: string;
  evaluacion_id: string;
  descripcion: string;
  meta: string;
  evidencia_esperada: string;
  fecha_limite: string | null;
  peso: number;
  avance_intermedio: number | null;
  observacion_intermedia: string | null;
  cumplimiento_jefe: number | null;
  cumplimiento_auto: number | null;
  observacion_final: string | null;
}

export interface KpiDesempeno {
  id: string;
  evaluacion_id: string;
  nombre: string;
  formula: string;
  unidad: string;
  /** mayor = mejor si sube; menor = mejor si baja. */
  sentido: 'mayor' | 'menor';
  meta: number;
  peso: number;
  resultado_intermedio: number | null;
  observacion_intermedia: string | null;
  resultado_final: number | null;
  observacion_final: string | null;
  /** % frente a la meta; los calcula la base de datos. */
  cumplimiento_intermedio: number | null;
  cumplimiento_final: number | null;
}

export interface PotencialidadDesempeno {
  id: string;
  evaluacion_id: string;
  concepto_codigo: string;
  accion_mejora: string;
  observacion_intermedia: string | null;
  valor_jefe: number | null;
  valor_auto: number | null;
  observacion_final: string | null;
  concepto: ConceptoDesempeno;
}

export interface EvidenciaDesempeno {
  id: string;
  compromiso_id: string;
  descripcion: string;
  enlace: string | null;
  etapa: EtapaDesempeno;
  created_by: string | null;
  autor_nombre: string;
  created_at: string;
}

export type AccionActa = 'firma_jefe' | 'acepta' | 'desacuerdo' | 'devuelve' | 'cierre_sin_firma'
  | 'reabre' | 'omite_coevaluacion' | 'solicita_revision' | 'confirma_resultado';

export interface EventoDesempeno {
  id: number;
  etapa: EtapaDesempeno;
  accion: AccionActa;
  comentario: string | null;
  user_id: string | null;
  nombre: string;
  cargo: string | null;
  created_at: string;
}

export interface EvaluacionCompleta extends EvaluacionDesempeno {
  periodo: PeriodoDesempeno;
  compromisos: CompromisoDesempeno[];
  kpis: KpiDesempeno[];
  potencialidades: PotencialidadDesempeno[];
  evidencias: EvidenciaDesempeno[];
  eventos: EventoDesempeno[];
}

/** RPC `calcular_desempeno`: todo de 0 a 100; null = falta algo por calificar. */
export interface CalculoDesempeno {
  compromisos_intermedio: number | null;
  kpi_intermedio: number | null;
  compromisos_jefe: number | null;
  compromisos_auto: number | null;
  kpi_final: number | null;
  potencialidades_jefe: number | null;
  potencialidades_auto: number | null;
  nota_jefe: number | null;
  nota_auto: number | null;
  resultado: number | null;
  nivel: NivelDesempeno | null;
}

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------

export type FormulaIndicador = 'valor' | 'porcentaje' | 'razon' | 'variacion' | 'diferencia' | 'suma' | 'promedio';
export type FrecuenciaIndicador = 'mensual' | 'bimestral' | 'trimestral' | 'cuatrimestral' | 'semestral' | 'anual';

export interface Indicador {
  id: string;
  codigo: string;
  proceso_id: string;
  nombre: string;
  descripcion: string | null;
  proposito: string | null;
  formula: FormulaIndicador;
  /** Nombres de los datos, en el orden de la fórmula (el divisor es el segundo). */
  variables: string[];
  unidad: string;
  /** mayor = mejor si sube; menor = mejor si baja. */
  sentido: 'mayor' | 'menor';
  frecuencia: FrecuenciaIndicador;
  /** Meta de las mediciones nuevas; cada medición conserva la suya. */
  meta: number;
  responsable_id: string | null;
  vigencia_inicio: string;
  vigencia_fin: string | null;
  activo: boolean;
  proceso: { nombre: string };
  responsable: { nombre_completo: string; email: string } | null;
  mediciones: MedicionIndicador[];
}

/** Un periodo del indicador: datos, meta y análisis. */
export interface MedicionIndicador {
  id: string;
  indicador_id: string;
  año: number;
  /** 1…n según la frecuencia (semestral: 1 y 2). */
  periodo: number;
  /** Semestre en que termina el periodo; con él se cierra. */
  semestre: number;
  valores: number[];
  meta: number;
  /** No hubo qué medir en el periodo: tiene análisis, pero no datos ni resultado. */
  no_aplica: boolean;
  /** Los calcula la base de datos; null si no aplica. */
  resultado: number | null;
  cumplimiento: number | null;
  interpretacion: string | null;
  observaciones: string | null;
  acciones: string | null;
  analista: string | null;
  soporte: string | null;
}

export interface CierreIndicadores {
  año: number;
  semestre: number;
}
