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
