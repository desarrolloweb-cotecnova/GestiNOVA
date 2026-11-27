import { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { useLocation, useNavigate } from 'react-router-dom';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import {
  Calendar,
  Target,
  TrendingUp,
  Save,
  Edit,
  Trash2,
  Plus,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Lock,
  Unlock,
  ClipboardCheck,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import * as api from '@/db/api';
import type { Profile } from '@/types/types';
import { formatDate, toDateInputValue, getTodayInColombia } from '@/lib/dateUtils';

// Tipos locales para Planeación
interface PeriodoPlaneacion {
  id: string;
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
  created_at: string;
}

interface EstrategiaPlaneacion {
  id: string;
  proyecto_id: string;
  nombre: string;
  ponderacion: number;
  resultado_esperado: string;
  created_at: string;
}

interface ActividadPlaneacion {
  id: string;
  estrategia_id: string;
  descripcion: string;
  meta: string;
  ponderacion: number;
  created_at: string;
}

interface TareaPlaneacion {
  id: string;
  actividad_id: string;
  descripcion: string;
  objetivo: string;
  meta: string;
  responsables_ids: string[];
  recursos: string;
  fecha_inicio: string;
  fecha_fin: string;
  created_at: string;
  responsables?: Profile[];
  ejecucion?: number;
}

interface SeguimientoTarea {
  id: string;
  tarea_id: string;
  mes: number;
  año: number;
  fecha_avance: string;
  descripcion_avance: string;
  medicion_avance: number;
  soporte_avance?: string;
  alertas?: string;
  revision_direccion?: string;
  bloqueado?: boolean;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

interface SeguimientoWithCumulative extends SeguimientoTarea {
  acumulado: number;
}

interface SeguimientoWithCumulative extends SeguimientoTarea {
  acumulado: number;
}

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export default function SeguimientoPage() {
  const { profile, isFullAccess } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  // Seguimiento y revisión de dirección: Rector y Admin General (igual que antes).
  const isRector = isFullAccess;
  const hasAccess = isFullAccess;

  // Estados de selección en cascada
  const [periodos, setPeriodos] = useState<PeriodoPlaneacion[]>([]);
  const [selectedPeriodoId, setSelectedPeriodoId] = useState<string>('');
  const [selectedPeriodo, setSelectedPeriodo] = useState<PeriodoPlaneacion | null>(null);

  const [procesos, setProcesos] = useState<string[]>([]);
  const [selectedProceso, setSelectedProceso] = useState<string>('');

  const [proyectos, setProyectos] = useState<ProyectoPlaneacion[]>([]);
  const [selectedProyectoId, setSelectedProyectoId] = useState<string>('');
  const [selectedProyecto, setSelectedProyecto] = useState<ProyectoPlaneacion | null>(null);

  const [estrategias, setEstrategias] = useState<EstrategiaPlaneacion[]>([]);
  const [selectedEstrategiaId, setSelectedEstrategiaId] = useState<string>('');
  const [selectedEstrategia, setSelectedEstrategia] = useState<EstrategiaPlaneacion | null>(null);

  const [actividades, setActividades] = useState<ActividadPlaneacion[]>([]);
  const [selectedActividadId, setSelectedActividadId] = useState<string>('');
  const [selectedActividad, setSelectedActividad] = useState<ActividadPlaneacion | null>(null);

  const [tareas, setTareas] = useState<TareaPlaneacion[]>([]);
  const [selectedTareaId, setSelectedTareaId] = useState<string>('');
  const [totalEjecucion, setTotalEjecucion] = useState(0);
  const [selectedTarea, setSelectedTarea] = useState<TareaPlaneacion | null>(null);

  // Estados de seguimiento
  const [seguimientos, setSeguimientos] = useState<SeguimientoWithCumulative[]>([]);
  const [loading, setLoading] = useState(false);
  const [excelLoading, setExcelLoading] = useState(false);
  const [isCreating, setIsCreating] = useState<number | null>(null);
  const [editingTarea, setEditingTarea] = useState<SeguimientoTarea | null>(null);
  
  // Dialog states
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state para nueva tarea
  const [formData, setFormData] = useState({
    fecha_avance: '',
    descripcion_avance: '',
    medicion_avance: '',
    soporte_avance: '',
    alertas: 'Ninguna',
    revision_direccion: 'Pendiente revisión',
  });


  // Cargar periodos al inicio
  useEffect(() => {
    if (hasAccess) loadPeriodos();
  }, [hasAccess]);

  // Manejar navegación desde PlaneacionPage con contexto pre-seleccionado
  useEffect(() => {
    const state = location.state as {
      periodoId?: string;
      proceso?: string;
      proyectoId?: string;
      estrategiaId?: string;
      actividadId?: string;
      tareaId?: string;
    } | null;

    if (!state) return;

    // Pre-seleccionar periodo si está disponible y es diferente
    if (state.periodoId && periodos.length > 0 && state.periodoId !== selectedPeriodoId) {
      setSelectedPeriodoId(state.periodoId);
      
      // Pre-seleccionar proceso
      if (state.proceso) {
        setTimeout(() => setSelectedProceso(state.proceso!), 100);
      }
    }

    // Pre-seleccionar proyecto cuando los proyectos estén cargados
    if (state.proyectoId && proyectos.length > 0 && state.proyectoId !== selectedProyectoId) {
      setTimeout(() => setSelectedProyectoId(state.proyectoId!), 200);
    }

    // Pre-seleccionar estrategia cuando las estrategias estén cargadas
    if (state.estrategiaId && estrategias.length > 0 && state.estrategiaId !== selectedEstrategiaId) {
      setTimeout(() => setSelectedEstrategiaId(state.estrategiaId!), 300);
    }

    // Pre-seleccionar actividad cuando las actividades estén cargadas
    if (state.actividadId && actividades.length > 0 && state.actividadId !== selectedActividadId) {
      setTimeout(() => setSelectedActividadId(state.actividadId!), 400);
    }

    // Pre-seleccionar tarea cuando las tareas estén cargadas
    if (state.tareaId && tareas.length > 0 && state.tareaId !== selectedTareaId) {
      setTimeout(() => setSelectedTareaId(state.tareaId!), 500);
    }
  }, [periodos, proyectos, estrategias, actividades, tareas]);

  // Cargar procesos cuando cambia el periodo
  useEffect(() => {
    if (selectedPeriodoId) {
      const periodo = periodos.find((p) => p.id === selectedPeriodoId);
      setSelectedPeriodo(periodo || null);
      
      // Obtener procesos únicos de todos los periodos
      const procesosUnicos = Array.from(new Set(periodos.map((p) => p.proceso)));
      setProcesos(procesosUnicos);
    } else {
      setSelectedPeriodo(null);
      setProcesos([]);
      setSelectedProceso('');
    }
    
    // Reset cascada
    setProyectos([]);
    setSelectedProyectoId('');
    setSelectedProyecto(null);
    setEstrategias([]);
    setSelectedEstrategiaId('');
    setSelectedEstrategia(null);
    setActividades([]);
    setSelectedActividadId('');
    setSelectedActividad(null);
  }, [selectedPeriodoId, periodos]);

  // Cargar proyectos cuando cambia el proceso
  useEffect(() => {
    if (selectedPeriodoId && selectedProceso) {
      loadProyectos();
    } else {
      setProyectos([]);
      setSelectedProyectoId('');
    }
    
    // Reset cascada
    setSelectedProyecto(null);
    setEstrategias([]);
    setSelectedEstrategiaId('');
    setSelectedEstrategia(null);
    setActividades([]);
    setSelectedActividadId('');
    setSelectedActividad(null);
  }, [selectedProceso]);

  // Cargar estrategias cuando cambia el proyecto
  useEffect(() => {
    if (selectedProyectoId) {
      const proyecto = proyectos.find((p) => p.id === selectedProyectoId);
      setSelectedProyecto(proyecto || null);
      loadEstrategias();
    } else {
      setSelectedProyecto(null);
      setEstrategias([]);
      setSelectedEstrategiaId('');
    }
    
    // Reset cascada
    setSelectedEstrategia(null);
    setActividades([]);
    setSelectedActividadId('');
    setSelectedActividad(null);
  }, [selectedProyectoId]);

  // Cargar actividades cuando cambia la estrategia
  useEffect(() => {
    if (selectedEstrategiaId) {
      const estrategia = estrategias.find((e) => e.id === selectedEstrategiaId);
      setSelectedEstrategia(estrategia || null);
      loadActividades();
    } else {
      setSelectedEstrategia(null);
      setActividades([]);
      setSelectedActividadId('');
    }
    
    // Reset cascada
    setSelectedActividad(null);
    setTareas([]);
    setSelectedTareaId('');
    setSelectedTarea(null);
  }, [selectedEstrategiaId]);

  // Cargar tareas cuando cambia la actividad
  useEffect(() => {
    if (selectedActividadId && selectedPeriodo) {
      const actividad = actividades.find((a) => a.id === selectedActividadId);
      setSelectedActividad(actividad || null);
      loadTareas();
    } else {
      setSelectedActividad(null);
      setTareas([]);
      setSelectedTareaId('');
    }
    
    // Reset cascada
    setSelectedTarea(null);
  }, [selectedActividadId]);

  // Cargar seguimiento cuando cambia la tarea
  useEffect(() => {
    if (selectedTareaId && selectedPeriodo) {
      const tarea = tareas.find((t) => t.id === selectedTareaId);
      setSelectedTarea(tarea || null);
      loadSeguimiento();
    } else {
      setSelectedTarea(null);
    }
  }, [selectedTareaId]);

  const loadPeriodos = async () => {
    try {
      const data = await api.getPeriodosPlaneacion();
      setPeriodos(data);
    } catch (error) {
      console.error('Error al cargar periodos:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los periodos',
        variant: 'destructive',
      });
    }
  };

  const loadProyectos = async () => {
    if (!selectedPeriodoId) return;
    
    try {
      const data = await api.getProyectosByPeriodo(selectedPeriodoId);
      setProyectos(data);
    } catch (error) {
      console.error('Error al cargar proyectos:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los proyectos',
        variant: 'destructive',
      });
    }
  };

  const loadEstrategias = async () => {
    if (!selectedProyectoId) return;
    
    try {
      const data = await api.getEstrategiasByProyecto(selectedProyectoId);
      setEstrategias(data);
    } catch (error) {
      console.error('Error al cargar estrategias:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar las estrategias',
        variant: 'destructive',
      });
    }
  };

  const loadActividades = async () => {
    if (!selectedEstrategiaId) return;
    
    try {
      const data = await api.getActividadesByEstrategia(selectedEstrategiaId);
      setActividades(data);
    } catch (error) {
      console.error('Error al cargar actividades:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar las actividades',
        variant: 'destructive',
      });
    }
  };

  const loadTareas = async () => {
    if (!selectedActividadId) return;
    
    try {
      const data = await api.getTareasByActividad(selectedActividadId);
      setTareas(data);
    } catch (error) {
      console.error('Error al cargar tareas:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron cargar las tareas',
        variant: 'destructive',
      });
    }
  };

  const loadSeguimiento = async () => {
    if (!selectedTareaId || !selectedPeriodo) return;

    setLoading(true);
    try {
      // Get all seguimientos for the task in the year
      const allSeguimientos = await api.getSeguimientoByTarea(selectedTareaId, selectedPeriodo.año);
      
      // Sort by date (oldest first)
      const sortedSeguimientos = allSeguimientos.sort((a, b) => 
        new Date(a.fecha_avance).getTime() - new Date(b.fecha_avance).getTime()
      );
      
      // Calculate cumulative percentage
      let acumulado = 0;
      const seguimientosWithCumulative: SeguimientoWithCumulative[] = sortedSeguimientos.map(seg => {
        acumulado += seg.medicion_avance;
        return { ...seg, acumulado };
      });
      
      setSeguimientos(seguimientosWithCumulative);

      // Calculate total execution
      const total = await api.calcularEjecucionTarea(selectedTareaId, selectedPeriodo.año);
      setTotalEjecucion(total);
    } catch (error) {
      console.error('Error al cargar seguimiento:', error);
      toast({
        title: 'Error',
        description: 'No se pudo cargar el seguimiento',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTarea = async (mes: number) => {
    if (!selectedTareaId || !selectedPeriodo) return;

    try {
      await api.createSeguimientoTarea({
        tarea_id: selectedTareaId,
        mes,
        año: selectedPeriodo.año,
        fecha_avance: formData.fecha_avance,
        descripcion_avance: formData.descripcion_avance,
        medicion_avance: parseFloat(formData.medicion_avance) || 0,
        soporte_avance: formData.soporte_avance || undefined,
        alertas: formData.alertas || undefined,
        revision_direccion: formData.revision_direccion || undefined,
      });

      toast({
        title: 'Éxito',
        description: 'Avance registrado correctamente',
      });

      // Reset form
      setFormData({
        fecha_avance: '',
        descripcion_avance: '',
        medicion_avance: '',
        soporte_avance: '',
        alertas: 'Ninguna',
        revision_direccion: 'Pendiente revisión',
      });
      setIsCreating(null);

      // Recargar seguimiento
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al crear tarea:', error);
      toast({
        title: 'Error',
        description: 'No se pudo registrar el avance',
        variant: 'destructive',
      });
    }
  };

  const handleUpdateTarea = async () => {
    if (!editingTarea) return;

    try {
      await api.updateSeguimientoTarea(editingTarea.id, {
        fecha_avance: formData.fecha_avance,
        descripcion_avance: formData.descripcion_avance,
        medicion_avance: parseFloat(formData.medicion_avance) || 0,
        soporte_avance: formData.soporte_avance || undefined,
        alertas: formData.alertas || undefined,
        revision_direccion: formData.revision_direccion || undefined,
      });

      toast({
        title: 'Éxito',
        description: 'Avance actualizado correctamente',
      });

      // Reset form
      setFormData({
        fecha_avance: '',
        descripcion_avance: '',
        medicion_avance: '',
        soporte_avance: '',
        alertas: 'Ninguna',
        revision_direccion: 'Pendiente revisión',
      });
      setEditingTarea(null);

      // Recargar seguimiento
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al actualizar tarea:', error);
      toast({
        title: 'Error',
        description: 'No se pudo actualizar el avance',
        variant: 'destructive',
      });
    }
  };

  const handleDeleteTarea = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este avance?')) return;

    try {
      await api.deleteSeguimientoTarea(id);
      toast({
        title: 'Éxito',
        description: 'Avance eliminado correctamente',
      });
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al eliminar tarea:', error);
      toast({
        title: 'Error',
        description: 'No se pudo eliminar el avance',
        variant: 'destructive',
      });
    }
  };

  // Handle create/edit dialog
  const handleOpenDialog = (seguimiento?: any) => {
    if (seguimiento) {
      setEditingId(seguimiento.id);
      setFormData({
        fecha_avance: seguimiento.fecha_avance,
        descripcion_avance: seguimiento.descripcion_avance,
        medicion_avance: seguimiento.medicion_avance.toString(),
        soporte_avance: seguimiento.soporte_avance || '',
        alertas: seguimiento.alertas || 'Ninguna',
        revision_direccion: seguimiento.revision_direccion || 'Pendiente revisión',
      });
    } else {
      setEditingId(null);
      setFormData({
        fecha_avance: '',
        descripcion_avance: '',
        medicion_avance: '',
        soporte_avance: '',
        alertas: 'Ninguna',
        revision_direccion: 'Pendiente revisión',
      });
    }
    setDialogOpen(true);
  };
  
  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingId(null);
    setFormData({
      fecha_avance: '',
      descripcion_avance: '',
      medicion_avance: '',
      soporte_avance: '',
      alertas: 'Ninguna',
      revision_direccion: 'Pendiente revisión',
    });
  };
  
  const handleSaveSeguimiento = async () => {
    if (!selectedTareaId) return;
    
    try {
      if (!formData.fecha_avance || !formData.descripcion_avance || !formData.medicion_avance) {
        toast({
          title: 'Error',
          description: 'Por favor complete todos los campos obligatorios',
          variant: 'destructive',
        });
        return;
      }
      
      const medicion = parseFloat(formData.medicion_avance);
      if (isNaN(medicion) || medicion < 0 || medicion > 100) {
        toast({
          title: 'Error',
          description: 'La medición debe estar entre 0 y 100',
          variant: 'destructive',
        });
        return;
      }
      
      if (editingId) {
        await api.updateSeguimientoTarea(editingId, {
          fecha_avance: formData.fecha_avance,
          descripcion_avance: formData.descripcion_avance,
          medicion_avance: medicion,
          soporte_avance: formData.soporte_avance || undefined,
          alertas: formData.alertas,
          revision_direccion: formData.revision_direccion,
        });
        toast({
          title: 'Éxito',
          description: 'Avance actualizado correctamente',
        });
      } else {
        await api.createSeguimientoTarea({
          tarea_id: selectedTareaId,
          // Mes y año desde el texto de la fecha (ver api.periodoDeFecha)
          ...api.periodoDeFecha(formData.fecha_avance),
          fecha_avance: formData.fecha_avance,
          descripcion_avance: formData.descripcion_avance,
          medicion_avance: medicion,
          soporte_avance: formData.soporte_avance || undefined,
          alertas: formData.alertas,
          revision_direccion: formData.revision_direccion,
        });
        toast({
          title: 'Éxito',
          description: 'Avance registrado correctamente',
        });
      }
      
      handleCloseDialog();
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al guardar seguimiento:', error);
      toast({
        title: 'Error',
        description: 'No se pudo guardar el avance',
        variant: 'destructive',
      });
    }
  };
  
  const handleDeleteClick = (id: string) => {
    setDeletingId(id);
    setDeleteDialogOpen(true);
  };
  
  const handleConfirmDelete = async () => {
    if (!deletingId) return;
    
    try {
      await api.deleteSeguimientoTarea(deletingId);
      toast({
        title: 'Éxito',
        description: 'Avance eliminado correctamente',
      });
      setDeleteDialogOpen(false);
      setDeletingId(null);
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al eliminar seguimiento:', error);
      toast({
        title: 'Error',
        description: 'No se pudo eliminar el avance',
        variant: 'destructive',
      });
    }
  };

  const startEditing = (tarea: SeguimientoTarea) => {
    setEditingTarea(tarea);
    setFormData({
      fecha_avance: tarea.fecha_avance,
      descripcion_avance: tarea.descripcion_avance,
      medicion_avance: tarea.medicion_avance.toString(),
      soporte_avance: tarea.soporte_avance || '',
      alertas: tarea.alertas || 'Ninguna',
      revision_direccion: tarea.revision_direccion || 'Pendiente revisión',
    });
    setIsCreating(null);
  };

  const startCreating = (mes: number) => {
    setIsCreating(mes);
    setEditingTarea(null);
    setFormData({
      fecha_avance: getTodayInColombia(),
      descripcion_avance: '',
      medicion_avance: '',
      soporte_avance: '',
      alertas: 'Ninguna',
      revision_direccion: 'Pendiente revisión',
    });
  };

  const cancelEditing = () => {
    setEditingTarea(null);
    setIsCreating(null);
    setFormData({
      fecha_avance: '',
      descripcion_avance: '',
      medicion_avance: '',
      soporte_avance: '',
      alertas: 'Ninguna',
      revision_direccion: 'Pendiente revisión',
    });
  };

  const handleToggleBloqueo = async (tarea: SeguimientoTarea) => {
    if (!isRector) {
      toast({
        title: 'Acceso Denegado',
        description: 'Solo el Rector puede bloquear/desbloquear registros',
        variant: 'destructive',
      });
      return;
    }

    const nuevoEstado = !tarea.bloqueado;
    const accion = nuevoEstado ? 'bloquear' : 'desbloquear';

    if (!confirm(`¿Está seguro de ${accion} este registro? ${nuevoEstado ? 'No se podrá editar ni eliminar.' : 'Se permitirá editar y eliminar.'}`)) {
      return;
    }

    try {
      await api.toggleBloqueoSeguimiento(tarea.id, nuevoEstado);
      toast({
        title: 'Éxito',
        description: `Registro ${nuevoEstado ? 'bloqueado' : 'desbloqueado'} correctamente`,
      });
      await loadSeguimiento();
    } catch (error) {
      console.error('Error al cambiar estado de bloqueo:', error);
      toast({
        title: 'Error',
        description: 'No se pudo cambiar el estado de bloqueo',
        variant: 'destructive',
      });
    }
  };

  // -------------------------------------------------------
  // Exportar todos los avances del periodo (año) a Excel
  // -------------------------------------------------------
  const exportarSeguimientosExcel = async () => {
    // Determinar el año: usar el del periodo seleccionado o el año actual
    const año = selectedPeriodo?.año ?? new Date().getFullYear();

    setExcelLoading(true);
    try {
      toast({ title: 'Generando Excel...', description: `Cargando avances del año ${año}, por favor espera.` });

      const filas = await api.getSeguimientosCompletoExcel(año);

      if (filas.length === 0) {
        toast({
          title: 'Sin avances registrados',
          description: `No hay avances de seguimiento registrados para el año ${año}`,
          variant: 'destructive',
        });
        return;
      }

      // Cabeceras legibles
      const data = filas.map((f) => ({
        'Proceso': f.proceso,
        'Proyecto': f.proyecto,
        'Ponderación Proyecto (%)': f.ponderacion_proyecto,
        'Estrategia': f.estrategia,
        'Ponderación Estrategia (%)': f.ponderacion_estrategia,
        'Resultado Esperado': f.resultado_esperado,
        'Actividad': f.actividad,
        'Meta Actividad': f.meta_actividad,
        'Ponderación Actividad (%)': f.ponderacion_actividad,
        'Tarea': f.tarea,
        'Objetivo Tarea': f.objetivo_tarea,
        'Meta Tarea': f.meta_tarea,
        'Responsables': f.responsables,
        'Recursos': f.recursos,
        'Fecha Inicio Tarea': f.fecha_inicio,
        'Fecha Fin Tarea': f.fecha_fin,
        'Mes (N°)': f.mes_numero,
        'Mes': f.mes_nombre,
        'Fecha Avance': f.fecha_avance,
        'Descripción del Avance': f.descripcion_avance,
        'Medición Avance (%)': f.medicion_avance,
        'Alertas': f.alertas,
        'Revisión Dirección': f.revision_direccion,
      }));

      const ws = XLSX.utils.json_to_sheet(data);

      // Anchos de columna
      ws['!cols'] = [
        { wch: 45 }, // Proceso
        { wch: 38 }, // Proyecto
        { wch: 16 }, // Pond. Proyecto
        { wch: 38 }, // Estrategia
        { wch: 16 }, // Pond. Estrategia
        { wch: 40 }, // Resultado Esperado
        { wch: 40 }, // Actividad
        { wch: 30 }, // Meta Actividad
        { wch: 16 }, // Pond. Actividad
        { wch: 40 }, // Tarea
        { wch: 36 }, // Objetivo Tarea
        { wch: 30 }, // Meta Tarea
        { wch: 36 }, // Responsables
        { wch: 30 }, // Recursos
        { wch: 14 }, // Fecha Inicio
        { wch: 14 }, // Fecha Fin
        { wch: 10 }, // Mes N°
        { wch: 14 }, // Mes
        { wch: 14 }, // Fecha Avance
        { wch: 55 }, // Descripción Avance
        { wch: 14 }, // Medición
        { wch: 40 }, // Alertas
        { wch: 40 }, // Revisión
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Avances ${año}`);

      XLSX.writeFile(wb, `seguimiento_avances_${año}.xlsx`);

      toast({
        title: 'Excel generado',
        description: `Se exportaron ${filas.length} avances del año ${año}`,
      });
    } catch (err: any) {
      console.error('Error al exportar avances:', err);
      toast({
        title: 'Error al exportar',
        description: err.message || 'No se pudo generar el archivo Excel',
        variant: 'destructive',
      });
    } finally {
      setExcelLoading(false);
    }
  };

  // Validación de acceso después de todos los hooks (antes rompía las reglas de React).
  if (!profile || !hasAccess) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Acceso denegado</AlertTitle>
          <AlertDescription>
            El seguimiento y la revisión de dirección son exclusivos del Rector y del Admin General.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ClipboardCheck className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Seguimiento a Tareas</h1>
            <p className="text-muted-foreground">
              Registre y consulte el avance de las tareas planificadas
            </p>
          </div>
        </div>
        <Button
          onClick={exportarSeguimientosExcel}
          variant="outline"
          className="gap-2"
          disabled={excelLoading}
          title={selectedPeriodo ? `Exportar avances del año ${selectedPeriodo.año}` : 'Exportar avances del año en curso'}
        >
          {excelLoading
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <FileSpreadsheet className="h-4 w-4" />}
          <span className="hidden md:inline">
            {excelLoading ? 'Generando...' : `Exportar Excel${selectedPeriodo ? ` ${selectedPeriodo.año}` : ''}`}
          </span>
        </Button>
      </div>

      {/* Filtros en cascada */}
      <Card>
        <CardHeader>
          <CardTitle>Seleccionar Actividad</CardTitle>
          <CardDescription>
            Seleccione el periodo, proceso, proyecto, estrategia y actividad para registrar el seguimiento
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Periodo */}
            <div className="space-y-2">
              <Label htmlFor="periodo">Periodo *</Label>
              <Select value={selectedPeriodoId} onValueChange={setSelectedPeriodoId}>
                <SelectTrigger id="periodo">
                  <SelectValue placeholder="Seleccione un periodo" />
                </SelectTrigger>
                <SelectContent>
                  {periodos.map((periodo) => (
                    <SelectItem key={periodo.id} value={periodo.id}>
                      {periodo.proceso} - {periodo.año}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Proceso */}
            <div className="space-y-2">
              <Label htmlFor="proceso">Proceso *</Label>
              <Select
                value={selectedProceso}
                onValueChange={setSelectedProceso}
                disabled={!selectedPeriodoId}
              >
                <SelectTrigger id="proceso">
                  <SelectValue placeholder="Seleccione un proceso" />
                </SelectTrigger>
                <SelectContent>
                  {procesos.map((proceso) => (
                    <SelectItem key={proceso} value={proceso}>
                      {proceso}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Proyecto */}
            <div className="space-y-2">
              <Label htmlFor="proyecto">Proyecto *</Label>
              <Select
                value={selectedProyectoId}
                onValueChange={setSelectedProyectoId}
                disabled={!selectedProceso}
              >
                <SelectTrigger id="proyecto">
                  <SelectValue placeholder="Seleccione un proyecto" />
                </SelectTrigger>
                <SelectContent>
                  {proyectos.map((proyecto) => (
                    <SelectItem key={proyecto.id} value={proyecto.id}>
                      {proyecto.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Estrategia */}
            <div className="space-y-2">
              <Label htmlFor="estrategia">Estrategia *</Label>
              <Select
                value={selectedEstrategiaId}
                onValueChange={setSelectedEstrategiaId}
                disabled={!selectedProyectoId}
              >
                <SelectTrigger id="estrategia">
                  <SelectValue placeholder="Seleccione una estrategia" />
                </SelectTrigger>
                <SelectContent>
                  {estrategias.map((estrategia) => (
                    <SelectItem key={estrategia.id} value={estrategia.id}>
                      {estrategia.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Actividad */}
            <div className="space-y-2">
              <Label htmlFor="actividad">Actividad *</Label>
              <Select
                value={selectedActividadId}
                onValueChange={setSelectedActividadId}
                disabled={!selectedEstrategiaId}
              >
                <SelectTrigger id="actividad">
                  <SelectValue placeholder="Seleccione una actividad" />
                </SelectTrigger>
                <SelectContent>
                  {actividades.map((actividad) => (
                    <SelectItem key={actividad.id} value={actividad.id}>
                      {actividad.descripcion}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Tarea */}
            <div className="space-y-2">
              <Label htmlFor="tarea">Tarea *</Label>
              <Select
                value={selectedTareaId}
                onValueChange={setSelectedTareaId}
                disabled={!selectedActividadId}
              >
                <SelectTrigger id="tarea">
                  <SelectValue placeholder="Seleccione una tarea" />
                </SelectTrigger>
                <SelectContent>
                  {tareas.map((tarea) => (
                    <SelectItem key={tarea.id} value={tarea.id}>
                      {tarea.descripcion}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Información de la tarea seleccionada */}
          {selectedTarea && (
            <div className="mt-4 p-4 bg-muted rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Información de la Tarea</h3>
                <Badge variant="default" className="text-lg">
                  Ejecución Total: {totalEjecucion.toFixed(1)}%
                </Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                <div>
                  <span className="text-muted-foreground">Objetivo:</span> {selectedTarea.objetivo}
                </div>
                <div>
                  <span className="text-muted-foreground">Meta:</span> {selectedTarea.meta}
                </div>
                <div>
                  <span className="text-muted-foreground">Periodo:</span>{' '}
                  {formatDate(selectedTarea.fecha_inicio)} -{' '}
                  {formatDate(selectedTarea.fecha_fin)}
                </div>
                <div>
                  <span className="text-muted-foreground">Responsables:</span>{' '}
                  {selectedTarea.responsables && selectedTarea.responsables.length > 0
                    ? selectedTarea.responsables.map(r => r.nombre_completo).join(', ')
                    : 'Sin asignar'}
                </div>
                <div className="md:col-span-2">
                  <span className="text-muted-foreground">Recursos:</span> {selectedTarea.recursos}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabla de seguimiento */}
      {selectedTareaId && selectedTarea && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Registro de Avances</CardTitle>
                <CardDescription>
                  Historial de avances registrados para la tarea seleccionada
                </CardDescription>
              </div>
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="mr-2 h-4 w-4" />
                Agregar Avance
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">Cargando seguimiento...</p>
              </div>
            ) : seguimientos.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Target className="h-12 w-12 mx-auto mb-2 opacity-50" />
                <p>No hay avances registrados para esta tarea</p>
              </div>
            ) : (
              <div className="border rounded-md overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[60px]">#</TableHead>
                      <TableHead className="w-[120px]">Fecha</TableHead>
                      <TableHead className="min-w-[250px]">Descripción del Avance</TableHead>
                      <TableHead className="w-[100px] text-center">Medición</TableHead>
                      <TableHead className="w-[100px] text-center">% Acum.</TableHead>
                      <TableHead className="w-[120px]">Soporte</TableHead>
                      <TableHead className="min-w-[150px]">Alertas</TableHead>
                      <TableHead className="min-w-[150px]">Revisión Dirección</TableHead>
                      <TableHead className="w-[150px] text-center">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {seguimientos.map((seg, index) => (
                      <TableRow key={seg.id} className={seg.bloqueado ? 'bg-muted/30' : ''}>
                        <TableCell className="font-medium text-sm">{index + 1}</TableCell>
                        <TableCell className="text-sm">
                          {formatDate(seg.fecha_avance)}
                        </TableCell>
                        <TableCell className="text-sm">{seg.descripcion_avance}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary">{seg.medicion_avance.toFixed(1)}%</Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="default">{seg.acumulado.toFixed(1)}%</Badge>
                        </TableCell>
                        <TableCell>
                          {seg.soporte_avance ? (
                            <a
                              href={seg.soporte_avance}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline flex items-center gap-1 text-sm"
                            >
                              Ver Soporte
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-muted-foreground text-sm">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {seg.alertas || '-'}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {seg.revision_direccion || '-'}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1 justify-center">
                            {!seg.bloqueado && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleOpenDialog(seg)}
                                  title="Editar"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDeleteClick(seg.id)}
                                  title="Eliminar"
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </>
                            )}
                            {isRector && (
                              <Button
                                size="sm"
                                variant={seg.bloqueado ? 'outline' : 'destructive'}
                                onClick={() => handleToggleBloqueo(seg)}
                                title={seg.bloqueado ? 'Desbloquear' : 'Bloquear'}
                              >
                                {seg.bloqueado ? (
                                  <Unlock className="h-4 w-4" />
                                ) : (
                                  <Lock className="h-4 w-4" />
                                )}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Mensaje cuando no hay tarea seleccionada */}
      {!selectedTareaId && (
        <Card>
          <CardContent className="py-12">
            <div className="text-center text-muted-foreground">
              <Target className="h-16 w-16 mx-auto mb-4 opacity-50" />
              <p className="text-lg">Seleccione una tarea para ver y registrar su seguimiento</p>
            </div>
          </CardContent>
        </Card>
      )}
      
      {/* Dialog para crear/editar avance */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Editar Avance' : 'Agregar Avance'}</DialogTitle>
            <DialogDescription>
              {editingId ? 'Modifique los datos del avance' : 'Complete los datos del nuevo avance'}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fecha_avance">Fecha del Avance *</Label>
              <Input
                id="fecha_avance"
                type="date"
                value={toDateInputValue(formData.fecha_avance)}
                onChange={(e) => setFormData({ ...formData, fecha_avance: e.target.value })}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="descripcion_avance">Descripción del Avance *</Label>
              <Textarea
                id="descripcion_avance"
                value={formData.descripcion_avance}
                onChange={(e) => setFormData({ ...formData, descripcion_avance: e.target.value })}
                rows={4}
                placeholder="Describa el avance realizado..."
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="medicion_avance">Medición del Avance (%) *</Label>
              <Input
                id="medicion_avance"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={formData.medicion_avance}
                onChange={(e) => setFormData({ ...formData, medicion_avance: e.target.value })}
                placeholder="0.0"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="soporte_avance">Soporte (URL)</Label>
              <Input
                id="soporte_avance"
                type="url"
                value={formData.soporte_avance}
                onChange={(e) => setFormData({ ...formData, soporte_avance: e.target.value })}
                placeholder="https://..."
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="alertas">Alertas</Label>
              <Textarea
                id="alertas"
                value={formData.alertas}
                onChange={(e) => setFormData({ ...formData, alertas: e.target.value })}
                rows={3}
                placeholder="Ninguna"
              />
            </div>

            {isRector && (
              <div className="space-y-2">
                <Label htmlFor="revision_direccion">Revisión Dirección</Label>
                <Textarea
                  id="revision_direccion"
                  value={formData.revision_direccion}
                  onChange={(e) => setFormData({ ...formData, revision_direccion: e.target.value })}
                  rows={3}
                  placeholder="Pendiente revisión"
                />
              </div>
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseDialog}>
              Cancelar
            </Button>
            <Button onClick={handleSaveSeguimiento}>
              {editingId ? 'Actualizar' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Dialog de confirmación para eliminar */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Eliminación</DialogTitle>
            <DialogDescription>
              ¿Está seguro de que desea eliminar este avance? Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
