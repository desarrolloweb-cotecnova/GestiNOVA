import { lazy, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { RoleGuard } from '@/components/RoleGuard';

// Carga diferida por ruta (code-splitting): el paquete inicial queda pequeño.
const LoginPage = lazy(() => import('./pages/LoginPage'));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'));
const NotFound = lazy(() => import('./pages/NotFound'));
const DashboardPage = lazy(() => import('./pages/panel/DashboardPage'));
const TareasPage = lazy(() => import('./pages/panel/TareasPage'));
const MapaProcesosPage = lazy(() => import('./pages/panel/MapaProcesosPage'));
const PlaneacionPage = lazy(() => import('./pages/panel/PlaneacionPage'));
const PlanesOperativosPage = lazy(() => import('./pages/panel/PlanesOperativosPage'));
const PlanOperativoPage = lazy(() => import('./pages/panel/PlanOperativoPage'));
const DesempenoPage = lazy(() => import('./pages/panel/DesempenoPage'));
const EvaluacionDesempenoPage = lazy(() => import('./pages/panel/EvaluacionDesempenoPage'));
const IndicadoresPage = lazy(() => import('./pages/panel/IndicadoresPage'));
const IndicadorPage = lazy(() => import('./pages/panel/IndicadorPage'));
const SeguimientoPage = lazy(() => import('./pages/panel/SeguimientoPage'));
const ReportesPage = lazy(() => import('./pages/panel/ReportesPage'));
const UsuariosPage = lazy(() => import('./pages/panel/configuracion/UsuariosPage'));
const ProcesosPage = lazy(() => import('./pages/panel/configuracion/ProcesosPage'));
const MonitoreoPage = lazy(() => import('./pages/panel/configuracion/MonitoreoPage'));
const PerfilPage = lazy(() => import('./pages/panel/PerfilPage'));
const SeguridadPage = lazy(() => import('./pages/panel/SeguridadPage'));

export interface RouteConfig {
  name: string;
  path: string;
  element: ReactNode;
}

/** Rutas públicas (sin sesión). */
export const publicRoutes: RouteConfig[] = [
  { name: 'Inicio', path: '/', element: <Navigate to="/panel" replace /> },
  { name: 'Iniciar sesión', path: '/login', element: <LoginPage /> },
  { name: 'Callback', path: '/auth/callback', element: <AuthCallbackPage /> },
  { name: 'No encontrado', path: '/404', element: <NotFound /> },
];

const config = (el: ReactNode) => <RoleGuard allowedRoles={['rector', 'admin']}>{el}</RoleGuard>;

/** Rutas del panel (requieren sesión, cuenta activa y doble factor). */
export const panelRoutes: RouteConfig[] = [
  { name: 'Inicio', path: '/panel', element: <DashboardPage /> },
  { name: 'Mapa de Procesos', path: '/panel/mapa-procesos', element: <MapaProcesosPage /> },
  { name: 'Planes de Acción', path: '/panel/planeacion', element: <PlaneacionPage /> },
  { name: 'Planes Operativos', path: '/panel/planes-operativos', element: <PlanesOperativosPage /> },
  { name: 'Plan Operativo', path: '/panel/planes-operativos/:planId', element: <PlanOperativoPage /> },
  { name: 'Mis Tareas', path: '/panel/tareas', element: <TareasPage /> },
  { name: 'Evaluación de Desempeño', path: '/panel/desempeno', element: <DesempenoPage /> },
  { name: 'Evaluación', path: '/panel/desempeno/:evaluacionId', element: <EvaluacionDesempenoPage /> },
  { name: 'Indicadores', path: '/panel/indicadores', element: <IndicadoresPage /> },
  { name: 'Indicador', path: '/panel/indicadores/:indicadorId', element: <IndicadorPage /> },
  { name: 'Seguimiento', path: '/panel/seguimiento', element: <SeguimientoPage /> },
  { name: 'Reportes', path: '/panel/reportes', element: <ReportesPage /> },
  { name: 'Configuración', path: '/panel/configuracion', element: <Navigate to="/panel/configuracion/usuarios" replace /> },
  { name: 'Usuarios', path: '/panel/configuracion/usuarios', element: config(<UsuariosPage />) },
  { name: 'Estructura organizacional', path: '/panel/configuracion/procesos', element: config(<ProcesosPage />) },
  { name: 'Monitoreo Supabase', path: '/panel/configuracion/monitoreo', element: config(<MonitoreoPage />) },
  { name: 'Mi Perfil', path: '/panel/perfil', element: <PerfilPage /> },
  { name: 'Verificación en dos pasos', path: '/panel/seguridad', element: <SeguridadPage /> },
];
