import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import {
  Plus,
  ChevronDown,
  ChevronRight,
  Edit,
  Trash2,
  Target,
  Calendar,
  User,
  AlertCircle,
  Download,
  CheckCircle,
  XCircle,
} from 'lucide-react';
import MultiSelect from '@/components/ui/multi-select';
import TareasTable from '@/components/di/TareasTable';
import { FuenteEjecucion } from '@/components/di/FuenteEjecucion';
import * as api from '@/db/api';
import type { Profile, Proceso } from '@/types/types';
import { esperado, mesDelPlan, textoMeses } from '@/lib/meses';
import jsPDF from 'jspdf';

// Tipos locales para Planeación
interface PeriodoPlaneacion {
  id: string;
  proceso_id: string;
  proceso: string;
  año: number;
  created_at: string;
  created_by: string | null;
}

interface ProyectoPlaneacion {
  id: string;
  periodo_id: string;
  nombre: string;
  ponderacion: number;
  bloqueada?: boolean;
  created_at: string;
}

interface EstrategiaPlaneacion {
  id: string;
  proyecto_id: string;
  nombre: string;
  ponderacion: number;
  resultado_esperado: string;
  bloqueada?: boolean;
  created_at: string;
}

interface ActividadPlaneacion {
  id: string;
  estrategia_id: string;
  descripcion: string;
  meta: string;
  ponderacion: number;
  bloqueada?: boolean;
  created_at: string;
  tareas?: TareaPlaneacion[];
  /** null: se mide con sus tareas; si no, con ese plan operativo. */
  plan_operativo: { id: string; nombre: string } | null;
}

interface TareaPlaneacion {
  id: string;
  actividad_id: string;
  consecutivo: string;
  descripcion: string;
  objetivo: string;
  meta: string;
  responsables_ids: string[];
  recursos: string;
  meses: number[];
  created_at: string;
  responsables?: Profile[];
  ejecucion?: number;
}

// % proyectado de una actividad al mes de corte: promedio simple de lo esperado en
// las tareas que la miden. Misma regla que `calcular_proyectado_actividad` (00013).
function calcularProyectado(tareas: { meses: number[] }[], mes: number): number | null {
  if (tareas.length === 0) return null;
  return tareas.reduce((suma, t) => suma + esperado(t.meses, mes), 0) / tareas.length;
}

// Obtiene el último día del mes/año dado como objeto Date (fin del día)
function ultimoDiaDeMes(mes: number, año: number): Date {
  // mes es 1-based (1=enero, 12=diciembre)
  return new Date(año, mes, 0, 23, 59, 59, 999);
}

// Calcula el último mes cerrado (mes anterior al actual)
function calcularUltimoMesCerrado(): { mes: number; año: number } {
  const hoy = new Date();
  let mes = hoy.getMonth(); // 0-based; si hoy es julio (6), getMonth()=6 → mes cerrado = junio = 6 (1-based)
  let año = hoy.getFullYear();
  if (mes === 0) {
    mes = 12;
    año -= 1;
  }
  return { mes, año };
}

const LLAVE_STORAGE_MES = 'planes_accion_mes_proyectado';
const LLAVE_STORAGE_AÑO = 'planes_accion_año_proyectado';

const NOMBRES_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Año sugerido para un plan nuevo: el siguiente a partir de octubre. */
function añoPlaneacionSugerido(): number {
  const hoy = new Date();
  return hoy.getMonth() >= 9 ? hoy.getFullYear() + 1 : hoy.getFullYear();
}

export default function PlaneacionPage() {
  const { profile, isPlanner, isFullAccess } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Permisos:
  //  - Rector / Admin General / Admin DI: gestionan toda la planeación.
  //  - Líder de proceso: consulta el plan de su proceso y gestiona sus tareas.
  //  - Bloquear / desbloquear: solo Rector y Admin General.
  const isLider = profile?.role === 'lider';
  const hasAccess = isPlanner || isLider;
  const isRector = isFullAccess;
  const canEditEstructura = isPlanner;

  // Estados principales
  const [periodos, setPeriodos] = useState<PeriodoPlaneacion[]>([]);
  const [selectedPeriodo, setSelectedPeriodo] = useState<PeriodoPlaneacion | null>(null);
  const [proyectos, setProyectos] = useState<ProyectoPlaneacion[]>([]);
  const [estrategiasByProyecto, setEstrategiasByProyecto] = useState<Record<string, EstrategiaPlaneacion[]>>({});
  const [actividadesByEstrategia, setActividadesByEstrategia] = useState<Record<string, ActividadPlaneacion[]>>({});
  const [tareasByActividad, setTareasByActividad] = useState<Record<string, TareaPlaneacion[]>>({});
  const [usuarios, setUsuarios] = useState<Profile[]>([]);
  const [planesOperativos, setPlanesOperativos] = useState<api.PlanParaMedir[]>([]);
  
  // Estado selector de mes/año para % proyectado (persiste en localStorage)
  const [mesProyectado, setMesProyectado] = useState<number>(() => {
    const guardado = localStorage.getItem(LLAVE_STORAGE_MES);
    if (guardado) return parseInt(guardado, 10);
    return calcularUltimoMesCerrado().mes;
  });
  const [añoProyectado, setAñoProyectado] = useState<number>(() => {
    const guardado = localStorage.getItem(LLAVE_STORAGE_AÑO);
    if (guardado) return parseInt(guardado, 10);
    return calcularUltimoMesCerrado().año;
  });

  // Estados de UI
  const [loading, setLoading] = useState(true);
  const [openProyectos, setOpenProyectos] = useState<Record<string, boolean>>({});
  const [openEstrategias, setOpenEstrategias] = useState<Record<string, boolean>>({});
  const [openActividades, setOpenActividades] = useState<Record<string, boolean>>({});
  const [expandAll, setExpandAll] = useState(false);

  // Estados de diálogos
  const [dialogPeriodo, setDialogPeriodo] = useState(false);
  const [dialogProyecto, setDialogProyecto] = useState(false);
  const [dialogEstrategia, setDialogEstrategia] = useState(false);
  const [dialogActividad, setDialogActividad] = useState(false);
  const [dialogSeguimiento, setDialogSeguimiento] = useState(false);
  
  // Estados para ejecución en todos los niveles
  const [ejecucionProceso, setEjecucionProceso] = useState<number>(0);
  const [ejecucionesByProyecto, setEjecucionesByProyecto] = useState<Record<string, number>>({});
  const [ejecucionesByEstrategia, setEjecucionesByEstrategia] = useState<Record<string, number>>({});
  const [ejecucionesByActividad, setEjecucionesByActividad] = useState<Record<string, number>>({});

  // Estados de formularios
  const [procesosCatalogo, setProcesosCatalogo] = useState<Proceso[]>([]);
  const [nuevoPeriodoProcesoId, setNuevoPeriodoProcesoId] = useState<string>('');
  const [nuevoPeriodoAño, setNuevoPeriodoAño] = useState(añoPlaneacionSugerido());
  const [proyectoForm, setProyectoForm] = useState({ id: '', nombre: '', ponderacion: 0 });
  const [estrategiaForm, setEstrategiaForm] = useState({
    id: '',
    proyectoId: '',
    nombre: '',
    ponderacion: 0,
    resultadoEsperado: '',
  });
  const [actividadForm, setActividadForm] = useState({
    id: '',
    estrategiaId: '',
    descripcion: '',
    meta: '',
    ponderacion: 0,
  });
  // Cargar datos iniciales
  useEffect(() => {
    if (profile && hasAccess) loadInitialData();
  }, [profile?.id, hasAccess]);

  useEffect(() => {
    if (selectedPeriodo) {
      loadProyectos(selectedPeriodo.id);
    }
  }, [selectedPeriodo]);

  // Planes operativos con los que se puede medir una actividad de este plan de acción
  useEffect(() => {
    setPlanesOperativos([]);
    if (!selectedPeriodo) return;
    let vigente = true;
    api.getPlanesParaMedir(selectedPeriodo.proceso_id, selectedPeriodo.año)
      .then((planes) => { if (vigente) setPlanesOperativos(planes); })
      .catch((error) => toast({
        title: 'No se pudieron cargar los planes operativos', description: error.message, variant: 'destructive',
      }));
    return () => { vigente = false; };
  }, [selectedPeriodo]);

  /** Tareas que miden la actividad: las propias o las del plan operativo vinculado. */
  const tareasQueMiden = (actividad: ActividadPlaneacion): { meses: number[] }[] =>
    actividad.plan_operativo
      ? planesOperativos.find((p) => p.id === actividad.plan_operativo?.id)?.tareas ?? []
      : tareasByActividad[actividad.id] ?? [];

  const loadInitialData = async () => {
    try {
      setLoading(true);
      const [periodosData, usuariosData, procesosData] = await Promise.all([
        // Planeadores ven todos los procesos; el líder, solo el suyo
        api.getPeriodosPlaneacion(isPlanner ? undefined : (profile?.proceso ?? '__sin_proceso__')),
        api.getActiveProfiles(),
        api.getProcesosCatalogo(),
      ]);
      setPeriodos(periodosData);
      setUsuarios(usuariosData);
      setProcesosCatalogo(procesosData);
      
      if (periodosData.length > 0) {
        setSelectedPeriodo(periodosData[0]);
      }
    } catch (error) {
      console.error('Error loading data:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los datos',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadProyectos = async (periodoId: string) => {
    try {
      const data = await api.getProyectosByPeriodo(periodoId);
      setProyectos(data);
      
      // Cargar estrategias y ejecución para cada proyecto
      for (const proyecto of data) {
        await loadEstrategias(proyecto.id);
        if (selectedPeriodo) {
          await loadEjecucionProyecto(proyecto.id, selectedPeriodo.año);
        }
      }
      
      // Cargar ejecución del proceso completo
      if (selectedPeriodo) {
        await loadEjecucionProceso(periodoId, selectedPeriodo.año);
      }
    } catch (error) {
      console.error('Error loading proyectos:', error);
    }
  };

  const loadEstrategias = async (proyectoId: string) => {
    try {
      const data = await api.getEstrategiasByProyecto(proyectoId);
      setEstrategiasByProyecto((prev) => ({ ...prev, [proyectoId]: data }));
      
      // Cargar actividades y ejecución para cada estrategia
      for (const estrategia of data) {
        await loadActividades(estrategia.id);
        if (selectedPeriodo) {
          await loadEjecucionEstrategia(estrategia.id, selectedPeriodo.año);
        }
      }
    } catch (error) {
      console.error('Error loading estrategias:', error);
    }
  };

  const loadActividades = async (estrategiaId: string) => {
    try {
      const data = await api.getActividadesByEstrategia(estrategiaId);
      setActividadesByEstrategia((prev) => ({ ...prev, [estrategiaId]: data }));
      
      // Cargar tareas para cada actividad
      for (const actividad of data) {
        await loadTareas(actividad.id);
      }
      
      // Cargar ejecución para cada actividad
      if (selectedPeriodo) {
        for (const actividad of data) {
          await loadEjecucionActividad(actividad.id, selectedPeriodo.año);
        }
      }
    } catch (error) {
      console.error('Error loading actividades:', error);
    }
  };

  const loadTareas = async (actividadId: string) => {
    try {
      const data = await api.getTareasByActividad(actividadId, selectedPeriodo?.año);
      setTareasByActividad((prev) => ({ ...prev, [actividadId]: data }));
    } catch (error) {
      console.error('Error loading tareas:', error);
    }
  };

  const loadEjecucionActividad = async (actividadId: string, año: number) => {
    try {
      const ejecucion = await api.calcularEjecucionActividad(actividadId, año);
      setEjecucionesByActividad((prev) => ({ ...prev, [actividadId]: ejecucion }));
    } catch (error) {
      console.error('Error loading ejecución actividad:', error);
    }
  };

  const loadEjecucionEstrategia = async (estrategiaId: string, año: number) => {
    try {
      const ejecucion = await api.calcularEjecucionEstrategia(estrategiaId, año);
      setEjecucionesByEstrategia((prev) => ({ ...prev, [estrategiaId]: ejecucion }));
    } catch (error) {
      console.error('Error loading ejecución estrategia:', error);
    }
  };

  const loadEjecucionProyecto = async (proyectoId: string, año: number) => {
    try {
      const ejecucion = await api.calcularEjecucionProyecto(proyectoId, año);
      setEjecucionesByProyecto((prev) => ({ ...prev, [proyectoId]: ejecucion }));
    } catch (error) {
      console.error('Error loading ejecución proyecto:', error);
    }
  };

  // Un cambio en las tareas altera la ejecución (y el pendiente) de todos los niveles.
  const recargarActividad = async (actividadId: string, estrategiaId: string, proyectoId: string) => {
    await loadTareas(actividadId);
    if (!selectedPeriodo) return;
    const { id, año } = selectedPeriodo;
    await Promise.all([
      loadEjecucionActividad(actividadId, año),
      loadEjecucionEstrategia(estrategiaId, año),
      loadEjecucionProyecto(proyectoId, año),
      loadEjecucionProceso(id, año),
    ]);
  };

  const loadEjecucionProceso = async (periodoId: string, año: number) => {
    try {
      const ejecucion = await api.calcularEjecucionProceso(periodoId, año);
      setEjecucionProceso(ejecucion);
    } catch (error) {
      console.error('Error loading ejecución proceso:', error);
    }
  };

  const handleEjecucionUpdate = async (actividadId: string, ejecucion: number) => {
    setEjecucionesByActividad((prev) => ({ ...prev, [actividadId]: ejecucion }));
    
    // Recalcular ejecuciones en cascada hacia arriba
    if (selectedPeriodo) {
      // Encontrar la estrategia de esta actividad
      for (const [estrategiaId, actividades] of Object.entries(actividadesByEstrategia)) {
        if (actividades.some(a => a.id === actividadId)) {
          await loadEjecucionEstrategia(estrategiaId, selectedPeriodo.año);
          
          // Encontrar el proyecto de esta estrategia
          for (const [proyectoId, estrategias] of Object.entries(estrategiasByProyecto)) {
            if (estrategias.some(e => e.id === estrategiaId)) {
              await loadEjecucionProyecto(proyectoId, selectedPeriodo.año);
              break;
            }
          }
          break;
        }
      }
      
      // Recalcular ejecución del proceso completo
      await loadEjecucionProceso(selectedPeriodo.id, selectedPeriodo.año);
    }
  };

  // Funciones de validación de ponderación
  const calcularTotalPonderacion = (items: { ponderacion: number }[]) => {
    return items.reduce((sum, item) => sum + Number(item.ponderacion), 0);
  };

  // Verificar si la ponderación suma 100% con tolerancia para evitar falsos positivos por aritmética flotante
  const ponderacionNoEsCompleta = (items: { ponderacion: number }[]) => {
    if (items.length === 0) return false;
    return Math.abs(calcularTotalPonderacion(items) - 100) > 0.05;
  };

  const validarPonderacion = (items: { ponderacion: number }[], nuevaPonderacion: number, idExcluir?: string) => {
    const itemsFiltrados = idExcluir ? items.filter((item: any) => item.id !== idExcluir) : items;
    const total = calcularTotalPonderacion(itemsFiltrados) + nuevaPonderacion;
    return total <= 100.05;
  };

  // Handlers de Periodo
  const handleCrearPeriodo = async () => {
    if (!nuevoPeriodoProcesoId) {
      toast({
        title: 'Error',
        description: 'Seleccione el proceso del periodo',
        variant: 'destructive',
      });
      return;
    }

    try {
      const nuevoPeriodo = await api.createPeriodoPlaneacion(nuevoPeriodoProcesoId, nuevoPeriodoAño);
      setPeriodos([nuevoPeriodo, ...periodos]);
      setSelectedPeriodo(nuevoPeriodo);
      setDialogPeriodo(false);
      toast({
        title: 'Éxito',
        description: `Periodo ${nuevoPeriodoAño} creado correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.code === '23505'
          ? 'Ya existe un periodo de ese proceso para ese año'
          : error.message || 'No se pudo crear el periodo',
        variant: 'destructive',
      });
    }
  };

  // Handlers de Proyecto
  const handleCrearProyecto = async () => {
    if (!selectedPeriodo) return;

    if (!validarPonderacion(proyectos, proyectoForm.ponderacion)) {
      toast({
        title: 'Error de Ponderación',
        description: 'La suma de ponderaciones de proyectos no puede exceder 100%',
        variant: 'destructive',
      });
      return;
    }

    try {
      if (proyectoForm.id) {
        await api.updateProyecto(proyectoForm.id, proyectoForm.nombre, proyectoForm.ponderacion);
      } else {
        await api.createProyecto(selectedPeriodo.id, proyectoForm.nombre, proyectoForm.ponderacion);
      }
      
      await loadProyectos(selectedPeriodo.id);
      setDialogProyecto(false);
      setProyectoForm({ id: '', nombre: '', ponderacion: 0 });
      toast({
        title: 'Éxito',
        description: `Proyecto ${proyectoForm.id ? 'actualizado' : 'creado'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo guardar el proyecto',
        variant: 'destructive',
      });
    }
  };

  const handleEliminarProyecto = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este proyecto? Se eliminarán todas sus estrategias y actividades.')) {
      return;
    }

    try {
      await api.deleteProyecto(id);
      if (selectedPeriodo) {
        await loadProyectos(selectedPeriodo.id);
      }
      toast({
        title: 'Éxito',
        description: 'Proyecto eliminado correctamente',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo eliminar el proyecto',
        variant: 'destructive',
      });
    }
  };

  // Handlers de Estrategia
  const handleCrearEstrategia = async () => {
    const estrategias = estrategiasByProyecto[estrategiaForm.proyectoId] || [];
    
    if (!validarPonderacion(estrategias, estrategiaForm.ponderacion, estrategiaForm.id)) {
      toast({
        title: 'Error de Ponderación',
        description: 'La suma de ponderaciones de estrategias no puede exceder 100%',
        variant: 'destructive',
      });
      return;
    }

    try {
      if (estrategiaForm.id) {
        await api.updateEstrategia(
          estrategiaForm.id,
          estrategiaForm.nombre,
          estrategiaForm.ponderacion,
          estrategiaForm.resultadoEsperado
        );
      } else {
        await api.createEstrategia(
          estrategiaForm.proyectoId,
          estrategiaForm.nombre,
          estrategiaForm.ponderacion,
          estrategiaForm.resultadoEsperado
        );
      }
      
      await loadEstrategias(estrategiaForm.proyectoId);
      setDialogEstrategia(false);
      setEstrategiaForm({ id: '', proyectoId: '', nombre: '', ponderacion: 0, resultadoEsperado: '' });
      toast({
        title: 'Éxito',
        description: `Estrategia ${estrategiaForm.id ? 'actualizada' : 'creada'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo guardar la estrategia',
        variant: 'destructive',
      });
    }
  };

  const handleEliminarEstrategia = async (id: string, proyectoId: string) => {
    if (!confirm('¿Está seguro de eliminar esta estrategia? Se eliminarán todas sus actividades.')) {
      return;
    }

    try {
      await api.deleteEstrategia(id);
      await loadEstrategias(proyectoId);
      toast({
        title: 'Éxito',
        description: 'Estrategia eliminada correctamente',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo eliminar la estrategia',
        variant: 'destructive',
      });
    }
  };

  // Handlers de Actividad
  const handleCrearActividad = async () => {
    const actividades = actividadesByEstrategia[actividadForm.estrategiaId] || [];
    
    if (!validarPonderacion(actividades, actividadForm.ponderacion, actividadForm.id)) {
      toast({
        title: 'Error de Ponderación',
        description: 'La suma de ponderaciones de actividades no puede exceder 100%',
        variant: 'destructive',
      });
      return;
    }

    try {
      if (actividadForm.id) {
        await api.updateActividad(
          actividadForm.id,
          actividadForm.descripcion,
          actividadForm.meta,
          actividadForm.ponderacion
        );
      } else {
        await api.createActividad(
          actividadForm.estrategiaId,
          actividadForm.descripcion,
          actividadForm.meta,
          actividadForm.ponderacion
        );
      }
      
      await loadActividades(actividadForm.estrategiaId);
      setDialogActividad(false);
      setActividadForm({
        id: '',
        estrategiaId: '',
        descripcion: '',
        meta: '',
        ponderacion: 0,
      });
      toast({
        title: 'Éxito',
        description: `Actividad ${actividadForm.id ? 'actualizada' : 'creada'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo guardar la actividad',
        variant: 'destructive',
      });
    }
  };

  const handleEliminarActividad = async (id: string, estrategiaId: string) => {
    if (!confirm('¿Está seguro de eliminar esta actividad? Se eliminarán todas sus tareas.')) {
      return;
    }

    try {
      await api.deleteActividad(id);
      await loadActividades(estrategiaId);
      toast({
        title: 'Éxito',
        description: 'Actividad eliminada correctamente',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo eliminar la actividad',
        variant: 'destructive',
      });
    }
  };

  // Handlers de Tarea
  const handleEliminarTarea = async (id: string, actividadId: string) => {
    if (!confirm('¿Está seguro de eliminar esta tarea?')) {
      return;
    }

    try {
      await api.deleteTarea(id);
      await loadTareas(actividadId);
      toast({
        title: 'Éxito',
        description: 'Tarea eliminada correctamente',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo eliminar la tarea',
        variant: 'destructive',
      });
    }
  };

  // Handlers de Aprobación (solo Rector)
  const handleToggleAprobacionProyecto = async (proyectoId: string, bloqueada: boolean) => {
    try {
      await api.toggleBloqueoProyecto(proyectoId, !bloqueada);
      if (selectedPeriodo) {
        await loadProyectos(selectedPeriodo.id);
      }
      toast({
        title: 'Éxito',
        description: `Proyecto ${!bloqueada ? 'aprobado' : 'desaprobado'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo cambiar el estado de aprobación',
        variant: 'destructive',
      });
    }
  };

  const handleToggleAprobacionEstrategia = async (estrategiaId: string, bloqueada: boolean) => {
    try {
      await api.toggleBloqueoEstrategia(estrategiaId, !bloqueada);
      // Reload estrategias for the current proyecto
      const estrategia = Object.values(estrategiasByProyecto)
        .flat()
        .find(e => e.id === estrategiaId);
      if (estrategia) {
        await loadEstrategias(estrategia.proyecto_id);
      }
      toast({
        title: 'Éxito',
        description: `Estrategia ${!bloqueada ? 'aprobada' : 'desaprobada'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo cambiar el estado de aprobación',
        variant: 'destructive',
      });
    }
  };

  const handleToggleAprobacionActividad = async (actividadId: string, bloqueada: boolean) => {
    try {
      await api.toggleBloqueoActividad(actividadId, !bloqueada);
      // Reload actividades for the current estrategia
      const actividad = Object.values(actividadesByEstrategia)
        .flat()
        .find(a => a.id === actividadId);
      if (actividad) {
        await loadActividades(actividad.estrategia_id);
      }
      toast({
        title: 'Éxito',
        description: `Actividad ${!bloqueada ? 'aprobada' : 'desaprobada'} correctamente`,
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo cambiar el estado de aprobación',
        variant: 'destructive',
      });
    }
  };

  // Generar PDF del informe de planeación
  const handleGenerarPDF = async () => {
    if (!selectedPeriodo) {
      toast({
        title: 'Error',
        description: 'Debe seleccionar un periodo',
        variant: 'destructive',
      });
      return;
    }

    try {
      const doc = new jsPDF();
      let yPos = 20;
      const pageHeight = doc.internal.pageSize.height;
      const pageWidth = doc.internal.pageSize.width;
      const margin = 20;
      const maxWidth = pageWidth - (margin * 2);

      // Helper function to check if we need a new page
      const checkNewPage = (requiredSpace: number) => {
        if (yPos + requiredSpace > pageHeight - margin) {
          doc.addPage();
          yPos = margin;
          return true;
        }
        return false;
      };

      // Encabezado del documento
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.text('INFORME DE PLANES DE ACCIÓN', margin, yPos);
      yPos += 12;

      // Información del proceso
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('PROCESO:', margin, yPos);
      doc.setFont('helvetica', 'normal');
      doc.text(selectedPeriodo.proceso, margin + 25, yPos);
      yPos += 7;

      doc.setFont('helvetica', 'bold');
      doc.text('AÑO:', margin, yPos);
      doc.setFont('helvetica', 'normal');
      doc.text(String(selectedPeriodo.año), margin + 25, yPos);
      yPos += 7;

      doc.setFont('helvetica', 'bold');
      doc.text('EJECUCIÓN:', margin, yPos);
      doc.setFont('helvetica', 'normal');
      doc.text(`${ejecucionProceso.toFixed(1)}%`, margin + 25, yPos);
      yPos += 12;

      // Línea separadora
      doc.setDrawColor(200, 200, 200);
      doc.line(margin, yPos, pageWidth - margin, yPos);
      yPos += 10;

      // Proyectos
      proyectos.forEach((proyecto, pIdx) => {
        checkNewPage(25);

        // Etiqueta y contenido del Proyecto
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 102, 204); // Azul
        doc.text('PROYECTO:', margin, yPos);
        yPos += 7;

        doc.setTextColor(0, 0, 0); // Negro
        doc.setFontSize(13);
        const proyectoText = `${pIdx + 1}. ${proyecto.nombre}`;
        const proyectoLines = doc.splitTextToSize(proyectoText, maxWidth - 10);
        doc.text(proyectoLines, margin + 5, yPos);
        yPos += proyectoLines.length * 6;

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Ponderación: ${proyecto.ponderacion}% | Ejecución: ${(ejecucionesByProyecto[proyecto.id] || 0).toFixed(1)}%`, margin + 5, yPos);
        yPos += 8;

        const estrategias = estrategiasByProyecto[proyecto.id] || [];
        estrategias.forEach((estrategia, eIdx) => {
          checkNewPage(20);

          // Etiqueta y contenido de la Estrategia
          doc.setFontSize(12);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(34, 139, 34); // Verde
          doc.text('ESTRATEGIA:', margin + 5, yPos);
          yPos += 6;

          doc.setTextColor(0, 0, 0);
          doc.setFontSize(11);
          const estrategiaText = `${pIdx + 1}.${eIdx + 1}. ${estrategia.nombre}`;
          const estrategiaLines = doc.splitTextToSize(estrategiaText, maxWidth - 15);
          doc.text(estrategiaLines, margin + 10, yPos);
          yPos += estrategiaLines.length * 5.5;

          doc.setFontSize(9);
          doc.setFont('helvetica', 'normal');
          doc.text(`Ponderación: ${estrategia.ponderacion}% | Ejecución: ${(ejecucionesByEstrategia[estrategia.id] || 0).toFixed(1)}%`, margin + 10, yPos);
          yPos += 5;

          doc.setFont('helvetica', 'italic');
          const resultadoLines = doc.splitTextToSize(`Resultado Esperado: ${estrategia.resultado_esperado}`, maxWidth - 15);
          doc.text(resultadoLines, margin + 10, yPos);
          yPos += resultadoLines.length * 4 + 5;

          const actividades = actividadesByEstrategia[estrategia.id] || [];
          actividades.forEach((actividad, aIdx) => {
            checkNewPage(18);

            // Etiqueta y contenido de la Actividad
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(255, 140, 0); // Naranja
            doc.text('ACTIVIDAD:', margin + 10, yPos);
            yPos += 5;

            doc.setTextColor(0, 0, 0);
            doc.setFontSize(10);
            const actividadText = `${pIdx + 1}.${eIdx + 1}.${aIdx + 1}. ${actividad.descripcion}`;
            const actividadLines = doc.splitTextToSize(actividadText, maxWidth - 20);
            doc.text(actividadLines, margin + 15, yPos);
            yPos += actividadLines.length * 5;

            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');
            const metaLines = doc.splitTextToSize(`Meta: ${actividad.meta}`, maxWidth - 20);
            doc.text(metaLines, margin + 15, yPos);
            yPos += metaLines.length * 4;

            doc.text(`Ponderación: ${actividad.ponderacion}% | Ejecución: ${(ejecucionesByActividad[actividad.id] || 0).toFixed(1)}%`, margin + 15, yPos);
            yPos += 6;

            if (actividad.plan_operativo) {
              const planLines = doc.splitTextToSize(
                `Se ejecuta mediante el plan operativo: ${actividad.plan_operativo.nombre} | Meses programados: ${textoMeses(Array.from(new Set(tareasQueMiden(actividad).flatMap((t) => t.meses))))}`,
                maxWidth - 20,
              );
              doc.text(planLines, margin + 15, yPos);
              yPos += planLines.length * 4 + 2;
            }

            // Tareas (las propias no cuentan si la mide un plan operativo)
            const tareas = actividad.plan_operativo ? [] : tareasByActividad[actividad.id] || [];
            if (tareas.length > 0) {
              tareas.forEach((tarea, tIdx) => {
                checkNewPage(15);

                // Etiqueta y contenido de la Tarea
                doc.setFontSize(10);
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(139, 0, 139); // Púrpura
                doc.text('TAREA:', margin + 15, yPos);
                yPos += 5;

                doc.setTextColor(0, 0, 0);
                doc.setFontSize(9);
                const tareaText = `${pIdx + 1}.${eIdx + 1}.${aIdx + 1}.${tIdx + 1}. ${tarea.descripcion}`;
                const tareaLines = doc.splitTextToSize(tareaText, maxWidth - 25);
                doc.text(tareaLines, margin + 20, yPos);
                yPos += tareaLines.length * 4.5;

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                
                const objetivoLines = doc.splitTextToSize(`Objetivo: ${tarea.objetivo}`, maxWidth - 25);
                doc.text(objetivoLines, margin + 20, yPos);
                yPos += objetivoLines.length * 3.5;

                const tareaMetaLines = doc.splitTextToSize(`Meta: ${tarea.meta}`, maxWidth - 25);
                doc.text(tareaMetaLines, margin + 20, yPos);
                yPos += tareaMetaLines.length * 3.5;

                if (tarea.responsables && tarea.responsables.length > 0) {
                  const responsablesText = tarea.responsables.map((r: any) => r.nombre_completo || 'Sin nombre').join(', ');
                  const responsablesLines = doc.splitTextToSize(`Responsables: ${responsablesText}`, maxWidth - 25);
                  doc.text(responsablesLines, margin + 20, yPos);
                  yPos += responsablesLines.length * 3.5;
                }

                const recursosLines = doc.splitTextToSize(`Recursos: ${tarea.recursos}`, maxWidth - 25);
                doc.text(recursosLines, margin + 20, yPos);
                yPos += recursosLines.length * 3.5;

                doc.text(`Meses programados: ${textoMeses(tarea.meses)}`, margin + 20, yPos);
                yPos += 6;
              });
            }

            yPos += 3;
          });

          yPos += 4;
        });

        yPos += 6;
        
        // Línea separadora entre proyectos
        if (pIdx < proyectos.length - 1) {
          checkNewPage(5);
          doc.setDrawColor(220, 220, 220);
          doc.line(margin, yPos, pageWidth - margin, yPos);
          yPos += 8;
        }
      });

      // Pie de página en cada página
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(128, 128, 128);
        doc.text(
          `Página ${i} de ${totalPages} - Generado el ${new Date().toLocaleDateString('es-ES')}`,
          pageWidth / 2,
          pageHeight - 10,
          { align: 'center' }
        );
      }

      // Guardar PDF
      doc.save(`Planeacion_${selectedPeriodo.proceso}_${selectedPeriodo.año}.pdf`);
      
      toast({
        title: 'Éxito',
        description: 'PDF generado correctamente',
      });
    } catch (error: any) {
      console.error('Error generating PDF:', error);
      toast({
        title: 'Error',
        description: 'No se pudo generar el PDF',
        variant: 'destructive',
      });
    }
  };

  // Función para expandir/contraer todo
  const handleExpandCollapseAll = () => {
    const newExpandState = !expandAll;
    setExpandAll(newExpandState);

    // Expandir/contraer todos los proyectos
    const newOpenProyectos: Record<string, boolean> = {};
    proyectos.forEach((proyecto) => {
      newOpenProyectos[proyecto.id] = newExpandState;
    });
    setOpenProyectos(newOpenProyectos);

    // Expandir/contraer todas las estrategias
    const newOpenEstrategias: Record<string, boolean> = {};
    Object.values(estrategiasByProyecto).forEach((estrategias) => {
      estrategias.forEach((estrategia) => {
        newOpenEstrategias[estrategia.id] = newExpandState;
      });
    });
    setOpenEstrategias(newOpenEstrategias);

    // Expandir/contraer todas las actividades
    const newOpenActividades: Record<string, boolean> = {};
    Object.values(actividadesByEstrategia).forEach((actividades) => {
      actividades.forEach((actividad) => {
        newOpenActividades[actividad.id] = newExpandState;
      });
    });
    setOpenActividades(newOpenActividades);
  };

  // Validación de acceso DESPUÉS de declarar todos los hooks (en la versión
  // anterior el `return` temprano iba antes de varios useState/useEffect y
  // React fallaba con "Rendered more hooks than during the previous render").
  if (!profile || !hasAccess) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Acceso denegado</AlertTitle>
          <AlertDescription>
            Los Planes de Acción los gestionan el Rector, el Admin General, el Admin de Desarrollo
            Institucional y los Líderes de proceso.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  // El líder solo gestiona las tareas de los planes de su propio proceso.
  const canEditTareas = isPlanner || (isLider && !!selectedPeriodo && selectedPeriodo.proceso_id === profile.proceso_id);

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Target className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Planes de Acción</h1>
            <p className="text-muted-foreground">
              Gestión de proyectos, estrategias, actividades y seguimiento por periodo
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {selectedPeriodo && proyectos.length > 0 && (
            <>
              <Button variant="outline" onClick={handleExpandCollapseAll}>
                {expandAll ? (
                  <>
                    <ChevronRight className="mr-2 h-4 w-4" />
                    Contraer Todo
                  </>
                ) : (
                  <>
                    <ChevronDown className="mr-2 h-4 w-4" />
                    Expandir Todo
                  </>
                )}
              </Button>
              <Button variant="outline" onClick={handleGenerarPDF}>
                <Download className="mr-2 h-4 w-4" />
                Descargar PDF
              </Button>
            </>
          )}
          {canEditEstructura && (
          <Dialog open={dialogPeriodo} onOpenChange={setDialogPeriodo}>
            <DialogTrigger asChild>
              <Button onClick={() => { setNuevoPeriodoAño(añoPlaneacionSugerido()); setNuevoPeriodoProcesoId(''); }}>
                <Plus className="mr-2 h-4 w-4" />
                Nuevo Periodo
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Crear Nuevo Periodo</DialogTitle>
                <DialogDescription>
                  Cada proceso tiene un plan de acción por año.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Proceso</Label>
                  <Select value={nuevoPeriodoProcesoId} onValueChange={setNuevoPeriodoProcesoId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccione el proceso" />
                    </SelectTrigger>
                    <SelectContent>
                      {procesosCatalogo.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="año">Año</Label>
                  <Input
                    id="año"
                    type="number"
                    value={nuevoPeriodoAño}
                    onChange={(e) => setNuevoPeriodoAño(Number(e.target.value))}
                    min={2020}
                  max={2050}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogPeriodo(false)}>
                Cancelar
              </Button>
              <Button onClick={handleCrearPeriodo}>Crear Periodo</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
          )}
      </div>
    </div>

      {/* Selector de Periodo y Fecha de Corte para % Proyectado */}
      {periodos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Seleccionar Periodo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select
              value={selectedPeriodo?.id}
              onValueChange={(value) => {
                const periodo = periodos.find((p) => p.id === value);
                setSelectedPeriodo(periodo || null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Seleccione un periodo" />
              </SelectTrigger>
              <SelectContent>
                {periodos.map((periodo) => (
                  <SelectItem key={periodo.id} value={periodo.id}>
                    {periodo.año} - {periodo.proceso}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Selector de fecha de corte para % Proyectado */}
            <div className="border rounded-md p-3 bg-muted/30">
              <p className="text-sm font-medium mb-2 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                Fecha de corte para % Proyectado
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Label htmlFor="mes-proyectado" className="text-sm text-muted-foreground">Mes:</Label>
                  <Select
                    value={mesProyectado.toString()}
                    onValueChange={(v) => {
                      const val = parseInt(v, 10);
                      setMesProyectado(val);
                      localStorage.setItem(LLAVE_STORAGE_MES, v);
                    }}
                  >
                    <SelectTrigger id="mes-proyectado" className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NOMBRES_MESES.map((nombre, i) => (
                        <SelectItem key={i + 1} value={(i + 1).toString()}>
                          {nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="año-proyectado" className="text-sm text-muted-foreground">Año:</Label>
                  <Select
                    value={añoProyectado.toString()}
                    onValueChange={(v) => {
                      setAñoProyectado(parseInt(v, 10));
                      localStorage.setItem(LLAVE_STORAGE_AÑO, v);
                    }}
                  >
                    <SelectTrigger id="año-proyectado" className="w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 3 + i).map((y) => (
                        <SelectItem key={y} value={y.toString()}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <span className="text-xs text-muted-foreground">
                  Evaluando al {ultimoDiaDeMes(mesProyectado, añoProyectado).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Proyectos */}
      {selectedPeriodo && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <CardTitle>Proyectos - {selectedPeriodo.año}</CardTitle>
                  <Badge variant="default" className="text-sm">
                    Ejecución Proceso: {ejecucionProceso.toFixed(1)}%
                  </Badge>
                </div>
                <CardDescription>
                  Proceso: {selectedPeriodo.proceso} | Total ponderación: {calcularTotalPonderacion(proyectos).toFixed(2)}%
                  {ponderacionNoEsCompleta(proyectos) && (
                    <span className="ml-2 text-destructive">
                      <AlertCircle className="inline h-4 w-4" /> Debe sumar 100%
                    </span>
                  )}
                </CardDescription>
              </div>
              <Dialog open={dialogProyecto} onOpenChange={setDialogProyecto}>
                <DialogTrigger asChild>
                  <Button
 disabled={!canEditEstructura}
                    onClick={() => setProyectoForm({ id: '', nombre: '', ponderacion: 0 })}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Nuevo Proyecto
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>
                      {proyectoForm.id ? 'Editar' : 'Crear'} Proyecto
                    </DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="nombre-proyecto">Nombre del Proyecto</Label>
                      <Input
                        id="nombre-proyecto"
                        value={proyectoForm.nombre}
                        onChange={(e) =>
                          setProyectoForm({ ...proyectoForm, nombre: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="ponderacion-proyecto">Ponderación (%)</Label>
                      <Input
                        id="ponderacion-proyecto"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={proyectoForm.ponderacion}
                        onChange={(e) =>
                          setProyectoForm({
                            ...proyectoForm,
                            ponderacion: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setDialogProyecto(false)}>
                      Cancelar
                    </Button>
                    <Button onClick={handleCrearProyecto}>Guardar</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {proyectos.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                No hay proyectos creados. Cree el primer proyecto para comenzar.
              </p>
            ) : (
              proyectos.map((proyecto, proyectoIndex) => (
                <Collapsible
                  key={proyecto.id}
                  open={openProyectos[proyecto.id]}
                  onOpenChange={(open) =>
                    setOpenProyectos({ ...openProyectos, [proyecto.id]: open })
                  }
                >
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 flex-1">
                          <CollapsibleTrigger asChild>
                            <Button variant="ghost" size="sm">
                              {openProyectos[proyecto.id] ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </Button>
                          </CollapsibleTrigger>
                          <div className="flex-1">
                            <CardTitle className="text-lg">
                              {proyectoIndex + 1}. {proyecto.nombre}
                            </CardTitle>
                            <div className="flex items-center gap-3 mt-1">
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-muted-foreground">Ponderación:</span>
                                <Badge variant="secondary" className="text-xs">
                                  {proyecto.ponderacion}%
                                </Badge>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-muted-foreground">Ejecución:</span>
                                <Badge variant="default" className="text-xs">
                                  {(ejecucionesByProyecto[proyecto.id] || 0).toFixed(1)}%
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          {isRector && (
                            <Button
                              variant={proyecto.bloqueada ? "default" : "outline"}
                              size="sm"
                              onClick={() =>
                                handleToggleAprobacionProyecto(proyecto.id, proyecto.bloqueada || false)
                              }
                              title={proyecto.bloqueada ? "Desaprobar proyecto" : "Aprobar proyecto"}
                            >
                              {proyecto.bloqueada ? (
                                <CheckCircle className="h-4 w-4" />
                              ) : (
                                <XCircle className="h-4 w-4" />
                              )}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setProyectoForm({
                                id: proyecto.id,
                                nombre: proyecto.nombre,
                                ponderacion: proyecto.ponderacion,
                              });
                              setDialogProyecto(true);
                            }}
                            disabled={!canEditEstructura || (proyecto.bloqueada && !isRector)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEliminarProyecto(proyecto.id)}
                            disabled={!canEditEstructura || (proyecto.bloqueada && !isRector)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CollapsibleContent>
                      <CardContent className="space-y-4">
                        {/* Estrategias */}
                        <div className="border-l-2 border-primary pl-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="font-semibold">Estrategias</h4>
                              <p className="text-sm text-muted-foreground">
                                Total:{' '}
                                {calcularTotalPonderacion(
                                  estrategiasByProyecto[proyecto.id] || []
                                ).toFixed(2)}
                                %
                                {ponderacionNoEsCompleta(estrategiasByProyecto[proyecto.id] || []) && (
                                   <span className="ml-2 text-destructive">
                                     <AlertCircle className="inline h-3 w-3" /> Debe sumar 100%
                                   </span>
                                 )}
                              </p>
                            </div>
                            <Dialog open={dialogEstrategia} onOpenChange={setDialogEstrategia}>
                              <DialogTrigger asChild>
                                <Button
 disabled={!canEditEstructura}
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setEstrategiaForm({
                                      id: '',
                                      proyectoId: proyecto.id,
                                      nombre: '',
                                      ponderacion: 0,
                                      resultadoEsperado: '',
                                    })
                                  }
                                >
                                  <Plus className="mr-2 h-3 w-3" />
                                  Nueva Estrategia
                                </Button>
                              </DialogTrigger>
                              <DialogContent className="max-w-2xl">
                                <DialogHeader>
                                  <DialogTitle>
                                    {estrategiaForm.id ? 'Editar' : 'Crear'} Estrategia
                                  </DialogTitle>
                                </DialogHeader>
                                <div className="space-y-4">
                                  <div>
                                    <Label htmlFor="nombre-estrategia">Nombre de la Estrategia</Label>
                                    <Input
                                      id="nombre-estrategia"
                                      value={estrategiaForm.nombre}
                                      onChange={(e) =>
                                        setEstrategiaForm({
                                          ...estrategiaForm,
                                          nombre: e.target.value,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <Label htmlFor="ponderacion-estrategia">Ponderación (%)</Label>
                                    <Input
                                      id="ponderacion-estrategia"
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="0.01"
                                      value={estrategiaForm.ponderacion}
                                      onChange={(e) =>
                                        setEstrategiaForm({
                                          ...estrategiaForm,
                                          ponderacion: Number(e.target.value),
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <Label htmlFor="resultado-esperado">Resultado Esperado</Label>
                                    <Textarea
                                      id="resultado-esperado"
                                      value={estrategiaForm.resultadoEsperado}
                                      onChange={(e) =>
                                        setEstrategiaForm({
                                          ...estrategiaForm,
                                          resultadoEsperado: e.target.value,
                                        })
                                      }
                                      rows={4}
                                    />
                                  </div>
                                </div>
                                <DialogFooter>
                                  <Button
                                    variant="outline"
                                    onClick={() => setDialogEstrategia(false)}
                                  >
                                    Cancelar
                                  </Button>
                                  <Button onClick={handleCrearEstrategia}>Guardar</Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          </div>

                          {(estrategiasByProyecto[proyecto.id] || []).map((estrategia, estrategiaIndex) => (
                            <Collapsible
                              key={estrategia.id}
                              open={openEstrategias[estrategia.id]}
                              onOpenChange={(open) =>
                                setOpenEstrategias({
                                  ...openEstrategias,
                                  [estrategia.id]: open,
                                })
                              }
                            >
                              <Card className="bg-muted/50">
                                <CardHeader className="pb-3">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3 flex-1">
                                      <CollapsibleTrigger asChild>
                                        <Button variant="ghost" size="sm">
                                          {openEstrategias[estrategia.id] ? (
                                            <ChevronDown className="h-4 w-4" />
                                          ) : (
                                            <ChevronRight className="h-4 w-4" />
                                          )}
                                        </Button>
                                      </CollapsibleTrigger>
                                      <div className="flex-1">
                                        <div className="flex items-center gap-2">
                                          <Target className="h-4 w-4 text-primary" />
                                          <span className="font-semibold text-sm">
                                            {proyectoIndex + 1}.{estrategiaIndex + 1}. {estrategia.nombre}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-3 mt-1">
                                          <div className="flex items-center gap-1">
                                            <span className="text-xs text-muted-foreground">Ponderación:</span>
                                            <Badge variant="outline" className="text-xs">
                                              {estrategia.ponderacion}%
                                            </Badge>
                                          </div>
                                          <div className="flex items-center gap-1">
                                            <span className="text-xs text-muted-foreground">Ejecución:</span>
                                            <Badge variant="default" className="text-xs">
                                              {(ejecucionesByEstrategia[estrategia.id] || 0).toFixed(1)}%
                                            </Badge>
                                          </div>
                                        </div>
                                        <p className="text-xs text-muted-foreground mt-1">
                                          Resultado esperado: {estrategia.resultado_esperado}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex gap-2">
                                      {isRector && (
                                        <Button
                                          variant={estrategia.bloqueada ? "default" : "outline"}
                                          size="sm"
                                          onClick={() =>
                                            handleToggleAprobacionEstrategia(estrategia.id, estrategia.bloqueada || false)
                                          }
                                          title={estrategia.bloqueada ? "Desaprobar estrategia" : "Aprobar estrategia"}
                                        >
                                          {estrategia.bloqueada ? (
                                            <CheckCircle className="h-4 w-4" />
                                          ) : (
                                            <XCircle className="h-4 w-4" />
                                          )}
                                        </Button>
                                      )}
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                          setEstrategiaForm({
                                            id: estrategia.id,
                                            proyectoId: proyecto.id,
                                            nombre: estrategia.nombre,
                                            ponderacion: estrategia.ponderacion,
                                            resultadoEsperado: estrategia.resultado_esperado,
                                          });
                                          setDialogEstrategia(true);
                                        }}
                                        disabled={!canEditEstructura || (estrategia.bloqueada && !isRector)}
                                      >
                                        <Edit className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                          handleEliminarEstrategia(estrategia.id, proyecto.id)
                                        }
                                        disabled={!canEditEstructura || (estrategia.bloqueada && !isRector)}
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  </div>
                                </CardHeader>
                                <CollapsibleContent>
                                  <CardContent className="space-y-4">
                                    {/* Actividades */}
                                    <div className="border-l-2 border-secondary pl-4 space-y-3">
                                      <div className="flex items-center justify-between">
                                        <div>
                                          <h5 className="font-semibold text-sm">Actividades</h5>
                                          <p className="text-xs text-muted-foreground">
                                            Total:{' '}
                                            {calcularTotalPonderacion(
                                              actividadesByEstrategia[estrategia.id] || []
                                            ).toFixed(2)}
                                            %
                                            {ponderacionNoEsCompleta(actividadesByEstrategia[estrategia.id] || []) && (
                                              <span className="ml-2 text-destructive">
                                                <AlertCircle className="inline h-3 w-3" /> Debe sumar
                                                100%
                                              </span>
                                            )}
                                          </p>
                                        </div>
                                        <Dialog
                                          open={dialogActividad}
                                          onOpenChange={setDialogActividad}
                                        >
                                          <DialogTrigger asChild>
                                            <Button
 disabled={!canEditEstructura}
                                              size="sm"
                                              variant="outline"
                                              onClick={() =>
                                                setActividadForm({
                                                  id: '',
                                                  estrategiaId: estrategia.id,
                                                  descripcion: '',
                                                  meta: '',
                                                  ponderacion: 0,
                                                })
                                              }
                                            >
                                              <Plus className="mr-2 h-3 w-3" />
                                              Nueva Actividad
                                            </Button>
                                          </DialogTrigger>
                                          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                                            <DialogHeader>
                                              <DialogTitle>
                                                {actividadForm.id ? 'Editar' : 'Crear'} Actividad
                                              </DialogTitle>
                                            </DialogHeader>
                                            <div className="space-y-4">
                                              <div>
                                                <Label htmlFor="descripcion-actividad">
                                                  Descripción de la Actividad
                                                </Label>
                                                <Textarea
                                                  id="descripcion-actividad"
                                                  value={actividadForm.descripcion}
                                                  onChange={(e) =>
                                                    setActividadForm({
                                                      ...actividadForm,
                                                      descripcion: e.target.value,
                                                    })
                                                  }
                                                  rows={3}
                                                />
                                              </div>
                                              <div>
                                                <Label htmlFor="meta-actividad">Meta</Label>
                                                <Input
                                                  id="meta-actividad"
                                                  value={actividadForm.meta}
                                                  onChange={(e) =>
                                                    setActividadForm({
                                                      ...actividadForm,
                                                      meta: e.target.value,
                                                    })
                                                  }
                                                />
                                              </div>
                                              <div>
                                                <Label htmlFor="ponderacion-actividad">
                                                  Ponderación (%)
                                                </Label>
                                                <Input
                                                  id="ponderacion-actividad"
                                                  type="number"
                                                  min="0"
                                                  max="100"
                                                  step="0.01"
                                                  value={actividadForm.ponderacion}
                                                  onChange={(e) =>
                                                    setActividadForm({
                                                      ...actividadForm,
                                                      ponderacion: Number(e.target.value),
                                                    })
                                                  }
                                                />
                                              </div>
                                              
                                            </div>
                                            <DialogFooter>
                                              <Button
                                                variant="outline"
                                                onClick={() => setDialogActividad(false)}
                                              >
                                                Cancelar
                                              </Button>
                                              <Button onClick={handleCrearActividad}>Guardar</Button>
                                            </DialogFooter>
                                          </DialogContent>
                                        </Dialog>
                                      </div>

                                      {(actividadesByEstrategia[estrategia.id] || []).map(
                                        (actividad, actividadIndex) => (
                                          <Card key={actividad.id} className="bg-background">
                                            <CardContent className="p-4">
                                              <div className="flex items-start justify-between">
                                                <div className="flex-1 space-y-2">
                                                  <p className="font-medium text-sm">
                                                    {proyectoIndex + 1}.{estrategiaIndex + 1}.{actividadIndex + 1}. {actividad.descripcion}
                                                  </p>
                                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                                                    <div className="flex items-start gap-1">
                                                      <Target className="h-3 w-3 mt-0.5 text-muted-foreground shrink-0" />
                                                      <div>
                                                        <span className="font-semibold text-muted-foreground">Meta:</span>{' '}
                                                        <span className="text-foreground">{actividad.meta}</span>
                                                      </div>
                                                    </div>
                                                    
                                                    <div className="flex items-start gap-1">
                                                      <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                      <div>
                                                        <span className="font-semibold text-muted-foreground">Ponderación:</span>{' '}
                                                        <Badge variant="secondary" className="text-xs">
                                                          {actividad.ponderacion}%
                                                        </Badge>
                                                      </div>
                                                    </div>
                                                    <div className="flex items-start gap-1">
                                                      <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                      <div>
                                                        <span className="font-semibold text-muted-foreground">Ejecución:</span>{' '}
                                                        <Badge variant="default" className="text-xs">
                                                          {(ejecucionesByActividad[actividad.id] || 0).toFixed(2)}%
                                                        </Badge>
                                                      </div>
                                                    </div>
                                                    
                                                    {/* Meses programados: meses en que alguna tarea se ejecuta */}
                                                    {(() => {
                                                      const meses = Array.from(new Set(tareasQueMiden(actividad).flatMap((t) => t.meses)));
                                                      if (meses.length === 0) {
                                                        return (
                                                          <div className="flex items-start gap-1">
                                                            <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                            <div>
                                                              <span className="font-semibold text-muted-foreground">Meses programados:</span>{' '}
                                                              <span className="text-muted-foreground italic text-xs">{actividad.plan_operativo ? 'El plan operativo aún no tiene tareas' : 'Sin tareas asignadas'}</span>
                                                            </div>
                                                          </div>
                                                        );
                                                      }
                                                      return (
                                                        <div className="flex items-start gap-1">
                                                          <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                          <div>
                                                            <span className="font-semibold text-muted-foreground">Meses programados:</span>{' '}
                                                            <span className="text-foreground text-xs">
                                                              {textoMeses(meses)}
                                                            </span>
                                                          </div>
                                                        </div>
                                                      );
                                                    })()}
                                                    
                                                    {/* Proyectado - visible para todos los usuarios */}
                                                    {(() => {
                                                      const proyectado = calcularProyectado(
                                                        tareasQueMiden(actividad),
                                                        mesDelPlan(selectedPeriodo.año, añoProyectado, mesProyectado),
                                                      );
                                                      if (proyectado === null) return null;
                                                      
                                                      return (
                                                        <div className="flex items-start gap-1">
                                                          <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                          <div>
                                                            <span className="font-semibold text-muted-foreground">Proyectado:</span>{' '}
                                                            <Badge variant="outline" className="text-xs">
                                                              {proyectado.toFixed(2)}%
                                                            </Badge>
                                                          </div>
                                                        </div>
                                                      );
                                                    })()}
                                                    
                                                    {/* Pendiente - visible para todos los usuarios */}
                                                    {(() => {
                                                      const proyectado = calcularProyectado(
                                                        tareasQueMiden(actividad),
                                                        mesDelPlan(selectedPeriodo.año, añoProyectado, mesProyectado),
                                                      );
                                                      if (proyectado === null) return null;
                                                      
                                                      const ejecucion = ejecucionesByActividad[actividad.id] || 0;
                                                      const pendiente = proyectado - ejecucion;
                                                      
                                                      // Verde si está adelantado (pendiente negativo), rojo si está atrasado (pendiente positivo)
                                                      const variant = pendiente > 5 ? 'destructive' : pendiente < -5 ? 'default' : 'secondary';
                                                      
                                                      return (
                                                        <div className="flex items-start gap-1">
                                                          <div className="h-3 w-3 mt-0.5 shrink-0" />
                                                          <div>
                                                            <span className="font-semibold text-muted-foreground">Pendiente:</span>{' '}
                                                            <Badge variant={variant} className="text-xs">
                                                              {pendiente.toFixed(2)}%
                                                            </Badge>
                                                          </div>
                                                        </div>
                                                      );
                                                    })()}
                                                  </div>
                                                </div>
                                                <div className="flex gap-2 ml-4">
                                                  {isRector && (
                                                    <Button
                                                      variant={actividad.bloqueada ? "default" : "outline"}
                                                      size="sm"
                                                      onClick={() =>
                                                        handleToggleAprobacionActividad(actividad.id, actividad.bloqueada || false)
                                                      }
                                                      title={actividad.bloqueada ? "Desaprobar actividad" : "Aprobar actividad"}
                                                    >
                                                      {actividad.bloqueada ? (
                                                        <CheckCircle className="h-3 w-3" />
                                                      ) : (
                                                        <XCircle className="h-3 w-3" />
                                                      )}
                                                    </Button>
                                                  )}
                                                  <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => {
                                                      setActividadForm({
                                                        id: actividad.id,
                                                        estrategiaId: estrategia.id,
                                                        descripcion: actividad.descripcion,
                                                        meta: actividad.meta,
                                                        ponderacion: actividad.ponderacion,
                                                      });
                                                      setDialogActividad(true);
                                                    }}
                                                    disabled={!canEditEstructura || (actividad.bloqueada && !isRector)}
                                                  >
                                                    <Edit className="h-3 w-3" />
                                                  </Button>
                                                  <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() =>
                                                      handleEliminarActividad(
                                                        actividad.id,
                                                        estrategia.id
                                                      )
                                                    }
                                                    disabled={!canEditEstructura || (actividad.bloqueada && !isRector)}
                                                  >
                                                    <Trash2 className="h-3 w-3" />
                                                  </Button>
                                                </div>
                                              </div>
                                              
                                              {/* Con qué se mide, y las tareas propias */}
                                              <div className="mt-4 pt-4 border-t space-y-2">
                                                <FuenteEjecucion
                                                  actividad={actividad}
                                                  planes={planesOperativos}
                                                  tareasPropias={(tareasByActividad[actividad.id] || []).length}
                                                  editable={canEditTareas && (!actividad.bloqueada || isRector)}
                                                  onCambio={async () => {
                                                    await loadActividades(estrategia.id);
                                                    await recargarActividad(actividad.id, estrategia.id, proyecto.id);
                                                  }}
                                                />
                                                {(!actividad.plan_operativo || (tareasByActividad[actividad.id] || []).length > 0) && (
                                                <Collapsible
                                                  open={openActividades[actividad.id]}
                                                  onOpenChange={(open) =>
                                                    setOpenActividades((prev) => ({
                                                      ...prev,
                                                      [actividad.id]: open,
                                                    }))
                                                  }
                                                >
                                                  <CollapsibleTrigger asChild>
                                                    <Button variant="ghost" size="sm" className="w-full justify-start">
                                                      {openActividades[actividad.id] ? (
                                                        <ChevronDown className="h-4 w-4 mr-2" />
                                                      ) : (
                                                        <ChevronRight className="h-4 w-4 mr-2" />
                                                      )}
                                                      <span className="font-semibold">
                                                        Tareas ({(tareasByActividad[actividad.id] || []).length})
                                                      </span>
                                                      {actividad.plan_operativo && (
                                                        <span className="ml-2 text-xs text-muted-foreground">no cuentan en la ejecución</span>
                                                      )}
                                                      {!actividad.plan_operativo && tareasByActividad[actividad.id] && tareasByActividad[actividad.id].length > 0 && (
                                                        <Badge variant="secondary" className="ml-2">
                                                          Ejecución: {
                                                            (tareasByActividad[actividad.id].reduce((sum, t) => sum + (t.ejecucion || 0), 0) / 
                                                            tareasByActividad[actividad.id].length).toFixed(1)
                                                          }%
                                                        </Badge>
                                                      )}
                                                    </Button>
                                                  </CollapsibleTrigger>
                                                  <CollapsibleContent className="mt-2">
                                                    <TareasTable
                                                      canEdit={canEditTareas && !actividad.plan_operativo}
                                                      actividadId={actividad.id}
                                                      tareas={tareasByActividad[actividad.id] || []}
                                                      usuarios={usuarios}
                                                      periodoId={selectedPeriodo?.id}
                                                      proceso={selectedPeriodo?.proceso}
                                                      proyectoId={proyecto.id}
                                                      estrategiaId={estrategia.id}
                                                      año={selectedPeriodo?.año}
                                                      proyectoIndex={proyectoIndex + 1}
                                                      estrategiaIndex={estrategiaIndex + 1}
                                                      actividadIndex={actividadIndex + 1}
                                                      onCrear={async (tarea) => {
                                                        await api.createTarea(
                                                          tarea.actividad_id,
                                                          tarea.descripcion,
                                                          tarea.objetivo,
                                                          tarea.meta,
                                                          tarea.responsables_ids,
                                                          tarea.recursos,
                                                          tarea.meses
                                                        );
                                                        await recargarActividad(actividad.id, estrategia.id, proyecto.id);
                                                        toast({
                                                          title: 'Éxito',
                                                          description: 'Tarea creada correctamente',
                                                        });
                                                      }}
                                                      onActualizar={async (id, tarea) => {
                                                        await api.updateTarea(
                                                          id,
                                                          tarea.descripcion,
                                                          tarea.objetivo,
                                                          tarea.meta,
                                                          tarea.responsables_ids,
                                                          tarea.recursos,
                                                          tarea.meses
                                                        );
                                                        await recargarActividad(actividad.id, estrategia.id, proyecto.id);
                                                        toast({
                                                          title: 'Éxito',
                                                          description: 'Tarea actualizada correctamente',
                                                        });
                                                      }}
                                                      onEliminar={async (id) => {
                                                        if (confirm('¿Está seguro de eliminar esta tarea?')) {
                                                          await api.deleteTarea(id);
                                                          await recargarActividad(actividad.id, estrategia.id, proyecto.id);
                                                          toast({
                                                            title: 'Éxito',
                                                            description: 'Tarea eliminada correctamente',
                                                          });
                                                        }
                                                      }}
                                                      onReload={async () => {
                                                        await recargarActividad(actividad.id, estrategia.id, proyecto.id);
                                                      }}
                                                    />
                                                  </CollapsibleContent>
                                                </Collapsible>
                                                )}
                                              </div>
                                            </CardContent>
                                          </Card>
                                        )
                                      )}

                                      {(actividadesByEstrategia[estrategia.id] || []).length ===
                                        0 && (
                                        <p className="text-center text-sm text-muted-foreground py-4">
                                          No hay actividades. Cree la primera actividad.
                                        </p>
                                      )}
                                    </div>
                                  </CardContent>
                                </CollapsibleContent>
                              </Card>
                            </Collapsible>
                          ))}

                          {(estrategiasByProyecto[proyecto.id] || []).length === 0 && (
                            <p className="text-center text-sm text-muted-foreground py-4">
                              No hay estrategias. Cree la primera estrategia.
                            </p>
                          )}
                        </div>
                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {periodos.length === 0 && (
        <Card>
          <CardContent className="py-12">
            <p className="text-center text-muted-foreground">
              No hay periodos creados. Cree el primer periodo para comenzar la planeación.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Dialog de Seguimiento */}
    </div>
  );
}
