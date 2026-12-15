import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ClipboardList, Calendar, FileText, Info, Plus, Eye, Download, TrendingUp, CheckCircle2, Clock, CalendarRange } from 'lucide-react';
import { formatDate as formatDateUtil, toDateInputValue } from '@/lib/dateUtils';
import { supabase } from '@/db/supabase';
import { useToast } from '@/hooks/use-toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FORMATOS,
  MARGENES,
  type DatosFormato,
  asegurarEspacio,
  crearDocumento,
  datosGenerales,
  estiloTabla,
  finalizarYGuardar,
  margenTablas,
} from '@/lib/formatoInstitucional';
import GanttChart from '@/components/di/GanttChart';
import { periodoDeFecha } from '@/db/api';

interface TareaAsignada {
  id: string;
  descripcion: string;
  objetivo: string;
  meta: string;
  recursos: string;
  fecha_inicio: string;
  fecha_final: string;
  actividad_nombre: string;
  estrategia_nombre: string;
  proyecto_nombre: string;
  proceso_nombre: string;
  responsable_nombre: string;
  porcentaje_acumulado: number;
}

export default function TareasPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [tareas, setTareas] = useState<TareaAsignada[]>([]);
  const [loading, setLoading] = useState(true);
  const [avanceDialogOpen, setAvanceDialogOpen] = useState(false);
  const [detalleDialogOpen, setDetalleDialogOpen] = useState(false);
  const [selectedTarea, setSelectedTarea] = useState<TareaAsignada | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [generandoPDF, setGenerandoPDF] = useState(false);
  const [generandoAcumulado, setGenerandoAcumulado] = useState(false);

  // Filtros para el informe PDF
  const [selectedMonth, setSelectedMonth] = useState<string>(String(new Date().getMonth() + 1));
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));

  // Form state
  const [formData, setFormData] = useState({
    año: new Date().getFullYear(),
    fecha_avance: '',
    descripcion_avance: '',
    medicion_avance: '',
    soporte_avance: '',
    alertas: '',
  });

  useEffect(() => {
    if (profile?.id) {
      loadTareasAsignadas();
    }
  }, [profile?.id]);

  const loadTareasAsignadas = async () => {
    try {
      setLoading(true);
      
      // Obtener todas las tareas donde el usuario es responsable
      const { data: tareasData, error } = await supabase
        .from('tareas_planeacion')
        .select(`
          id,
          descripcion,
          objetivo,
          meta,
          recursos,
          fecha_inicio,
          fecha_fin,
          responsables_ids,
          actividad:actividades_planeacion!inner(
            descripcion,
            estrategia:estrategias_planeacion!inner(
              nombre,
              proyecto:proyectos_planeacion!inner(
                nombre,
                periodo:periodos_planeacion!inner(
                  proceso
                )
              )
            )
          )
        `)
        .contains('responsables_ids', [profile?.id]);

      if (error) throw error;

      // Obtener IDs de tareas para consultar avances
      const tareaIds = (tareasData || []).map((t: any) => t.id);

      // Obtener todos los IDs de responsables únicos
      const responsablesIdsSet = new Set<string>();
      (tareasData || []).forEach((tarea: any) => {
        if (tarea.responsables_ids && Array.isArray(tarea.responsables_ids)) {
          tarea.responsables_ids.forEach((id: string) => responsablesIdsSet.add(id));
        }
      });
      const responsablesIds = Array.from(responsablesIdsSet);

      // Obtener información de los responsables
      let responsablesMap: Record<string, string> = {};
      if (responsablesIds.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from('profiles')
          .select('id, nombre_completo')
          .in('id', responsablesIds);

        if (!profilesError && profilesData) {
          profilesData.forEach((profile: any) => {
            responsablesMap[profile.id] = profile.nombre_completo;
          });
        }
      }

      // Obtener avances de las tareas
      let progressMap: Record<string, number> = {};
      if (tareaIds.length > 0) {
        const { data: progressData, error: progressError } = await supabase
          .from('seguimiento_tareas')
          .select('tarea_id, medicion_avance')
          .in('tarea_id', tareaIds);

        // Sin los avances la pantalla mostraría 0 % y permitiría pasar de 100 %.
        if (progressError) throw progressError;
        if (progressData) {
          // Calcular porcentaje acumulado por tarea
          progressData.forEach((record: any) => {
            if (!progressMap[record.tarea_id]) {
              progressMap[record.tarea_id] = 0;
            }
            progressMap[record.tarea_id] += record.medicion_avance || 0;
          });
        }
      }

      // Transformar los datos
      const tareasTransformadas: TareaAsignada[] = (tareasData || []).map((tarea: any) => {
        // Obtener nombres de responsables
        const responsablesNombres = (tarea.responsables_ids || [])
          .map((id: string) => responsablesMap[id] || 'Desconocido')
          .join(', ');

        return {
          id: tarea.id,
          descripcion: tarea.descripcion || 'Sin descripción',
          objetivo: tarea.objetivo || 'Sin objetivo',
          meta: tarea.meta || 'Sin meta',
          recursos: tarea.recursos || 'Sin recursos',
          fecha_inicio: tarea.fecha_inicio,
          fecha_final: tarea.fecha_fin,
          actividad_nombre: tarea.actividad?.descripcion || 'Sin actividad',
          estrategia_nombre: tarea.actividad?.estrategia?.nombre || 'Sin estrategia',
          proyecto_nombre: tarea.actividad?.estrategia?.proyecto?.nombre || 'Sin proyecto',
          proceso_nombre: tarea.actividad?.estrategia?.proyecto?.periodo?.proceso || 'Sin proceso',
          responsable_nombre: responsablesNombres || 'Sin responsable',
          porcentaje_acumulado: progressMap[tarea.id] || 0,
        };
      });

      // Ordenar tareas por fecha de inicio (ascendente)
      tareasTransformadas.sort((a, b) => {
        const fechaA = new Date(a.fecha_inicio).getTime();
        const fechaB = new Date(b.fecha_inicio).getTime();
        return fechaA - fechaB;
      });

      setTareas(tareasTransformadas);
    } catch (error: any) {
      console.error('Error al cargar tareas asignadas:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudieron cargar tus tareas',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Sin fecha';
    try {
      return formatDateUtil(dateString);
    } catch {
      return 'Fecha inválida';
    }
  };

  const handleOpenAvanceDialog = (tarea: TareaAsignada) => {
    setSelectedTarea(tarea);
    setFormData({
      año: new Date().getFullYear(),
      fecha_avance: '',
      descripcion_avance: '',
      medicion_avance: '',
      soporte_avance: '',
      alertas: '',
    });
    setAvanceDialogOpen(true);
  };

  const handleOpenDetalleDialog = (tarea: TareaAsignada) => {
    setSelectedTarea(tarea);
    setDetalleDialogOpen(true);
  };

  const handleCloseAvanceDialog = () => {
    setAvanceDialogOpen(false);
    setSelectedTarea(null);
  };

  const handleCloseDetalleDialog = () => {
    setDetalleDialogOpen(false);
    setSelectedTarea(null);
  };

  const handleTaskClickFromGantt = (tareaId: string) => {
    // Encontrar el elemento de la fila de la tarea en la tabla
    const tareaElement = document.getElementById(`tarea-row-${tareaId}`);
    
    if (tareaElement) {
      // Scroll suave hacia el elemento
      tareaElement.scrollIntoView({ 
        behavior: 'smooth', 
        block: 'center' 
      });
      
      // Resaltar la tarea temporalmente
      setHighlightedTaskId(tareaId);
      
      // Remover el resaltado después de 3 segundos
      setTimeout(() => {
        setHighlightedTaskId(null);
      }, 3000);
    }
  };

  const handleSubmitAvance = async () => {
    if (!selectedTarea || !profile?.id) return;

    // Validaciones
    if (!formData.fecha_avance) {
      toast({
        title: 'Error',
        description: 'La fecha del avance es requerida',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.descripcion_avance.trim()) {
      toast({
        title: 'Error',
        description: 'La descripción del avance es requerida',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.medicion_avance || parseFloat(formData.medicion_avance) < 0 || parseFloat(formData.medicion_avance) > 100) {
      toast({
        title: 'Error',
        description: 'La medición del avance debe estar entre 0 y 100',
        variant: 'destructive',
      });
      return;
    }

    try {
      setSubmitting(true);

      // Mes y año según el texto de la fecha (sin new Date(), que en Colombia
      // corre el día 1 al mes anterior). La base de datos también los recalcula.
      const { mes, año } = periodoDeFecha(formData.fecha_avance);

      if ((selectedTarea.porcentaje_acumulado || 0) + parseFloat(formData.medicion_avance) > 100.0001) {
        toast({
          title: 'Error',
          description: `Con este avance la tarea superaría el 100 % (ya acumula ${(selectedTarea.porcentaje_acumulado || 0).toFixed(1)} %).`,
          variant: 'destructive',
        });
        setSubmitting(false);
        return;
      }

      const avanceData = {
        tarea_id: selectedTarea.id,
        mes,
        año,
        fecha_avance: formData.fecha_avance,
        descripcion_avance: formData.descripcion_avance,
        medicion_avance: parseFloat(formData.medicion_avance),
        soporte_avance: formData.soporte_avance || null,
        alertas: formData.alertas || 'Ninguna',
      };

      const { error } = await supabase
        .from('seguimiento_tareas')
        .insert(avanceData as any);

      if (error) throw error;

      toast({
        title: 'Éxito',
        description: 'Avance registrado correctamente',
      });

      handleCloseAvanceDialog();
      loadTareasAsignadas(); // Recargar tareas para actualizar porcentajes
    } catch (error: any) {
      console.error('Error al registrar avance:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudo registrar el avance',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Calcular estadísticas
  const calcularEstadisticas = () => {
    const totalTareas = tareas.length;
    const tareasCompletadas = tareas.filter(t => t.porcentaje_acumulado >= 100).length;
    const tareasEnProgreso = tareas.filter(t => t.porcentaje_acumulado > 0 && t.porcentaje_acumulado < 100).length;
    const tareasSinIniciar = tareas.filter(t => t.porcentaje_acumulado === 0).length;
    const promedioAvance = totalTareas > 0 
      ? tareas.reduce((sum, t) => sum + t.porcentaje_acumulado, 0) / totalTareas 
      : 0;

    return {
      totalTareas,
      tareasCompletadas,
      tareasEnProgreso,
      tareasSinIniciar,
      promedioAvance,
    };
  };

  const mesesNombres = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  // Construye el informe con el formato institucional (ver lib/formatoInstitucional.ts)
  // y devuelve la posición donde terminó el contenido, para añadir el cierre.
  const construirPDF = (
    doc: jsPDF,
    subtituloPeriodo: string,
    tareasConAvances: { tarea: TareaAsignada; avances: any[] }[]
  ): number => {
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = MARGENES.izquierdo;

    // Bloque inicial: fecha, dependencia (proceso) y responsable (nombre y cargo).
    let yPosition = datosGenerales(doc, {
      dependencia: profile?.proceso || 'Sin proceso asignado',
      responsable: { nombre: profile?.nombre_completo, cargo: profile?.cargo },
      periodo: subtituloPeriodo,
    });

    if (tareasConAvances.length === 0) {
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.text('No se registraron avances en el período seleccionado.', margin, yPosition);
      return yPosition + 6;
    }

    tareasConAvances.forEach(({ tarea, avances }, index) => {
      // Nueva página si se necesita
      yPosition = asegurarEspacio(doc, yPosition, 50);

      // Título de la tarea
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text(`Tarea ${index + 1}`, margin, yPosition);
      yPosition += 6;

      // Descripción
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text('Descripción:', margin, yPosition);
      doc.setFont('helvetica', 'normal');
      const descripcionLines = doc.splitTextToSize(tarea.descripcion, pageWidth - 2 * margin);
      doc.text(descripcionLines, margin, yPosition + 5);
      yPosition += 5 + descripcionLines.length * 5;

      // Contexto jerárquico
      yPosition = asegurarEspacio(doc, yPosition, 40);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text('Contexto:', margin, yPosition);
      yPosition += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`• Proceso: ${tarea.proceso_nombre}`, margin + 5, yPosition); yPosition += 4;
      doc.text(`• Proyecto: ${tarea.proyecto_nombre}`, margin + 5, yPosition); yPosition += 4;
      doc.text(`• Estrategia: ${tarea.estrategia_nombre}`, margin + 5, yPosition); yPosition += 4;
      doc.text(`• Actividad: ${tarea.actividad_nombre}`, margin + 5, yPosition); yPosition += 4;
      doc.text(`• Responsable(s): ${tarea.responsable_nombre}`, margin + 5, yPosition); yPosition += 5;

      // % Ejecución acumulado
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text(`% Ejecución Acumulado Total: ${tarea.porcentaje_acumulado.toFixed(1)}%`, margin, yPosition);
      yPosition += 6;

      // Encabezado tabla
      doc.setFont('helvetica', 'bold');
      doc.text('Avances Registrados:', margin, yPosition);
      yPosition += 5;

      yPosition = asegurarEspacio(doc, yPosition, 20);

      const avancesTableData = avances.map((avance: any) => [
        mesesNombres[(avance.mes || 1) - 1] || avance.mes,
        formatDateUtil(avance.fecha_avance),
        avance.descripcion_avance || 'N/A',
        `${avance.medicion_avance}%`,
        avance.alertas || 'N/A',
      ]);

      autoTable(doc, {
        startY: yPosition,
        ...estiloTabla,
        head: [['Mes', 'Fecha', 'Descripción', '% Avance', 'Alertas']],
        body: avancesTableData,
        columnStyles: {
          0: { cellWidth: 22 },
          1: { cellWidth: 23 },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 42 },
        },
        margin: margenTablas,
      });

      yPosition = (doc as any).lastAutoTable.finalY + 10;
    });

    return yPosition;
  };

  // Formato con la firma del responsable (nombre y cargo de quien genera el informe).
  const formatoInforme = (base: DatosFormato): DatosFormato => ({
    ...base,
    firmas: base.firmas.map((f, i) =>
      i === 0 ? { ...f, nombre: profile?.nombre_completo, cargo: profile?.cargo } : f
    ),
  });

  // Generar PDF del informe mensualizado (solo el mes seleccionado)
  const generarInformePDF = async () => {
    try {
      const mes = parseInt(selectedMonth);
      const año = parseInt(selectedYear);

      const tareaIds = tareas.map(t => t.id);
      if (tareaIds.length === 0) {
        toast({ title: 'Sin datos', description: 'No hay tareas para generar el informe', variant: 'destructive' });
        return;
      }

      setGenerandoPDF(true);

      const { data: avancesData, error } = await supabase
        .from('seguimiento_tareas')
        .select('*')
        .in('tarea_id', tareaIds)
        .eq('mes', mes)
        .eq('año', año)
        .order('fecha_avance', { ascending: true });

      if (error) throw error;

      // Agrupar avances por tarea
      const avancesPorTarea: Record<string, any[]> = {};
      (avancesData || []).forEach((avance: any) => {
        if (!avancesPorTarea[avance.tarea_id]) avancesPorTarea[avance.tarea_id] = [];
        avancesPorTarea[avance.tarea_id].push(avance);
      });

      const tareasConAvances = tareas
        .filter(t => avancesPorTarea[t.id]?.length > 0)
        .map(t => ({ tarea: t, avances: avancesPorTarea[t.id] }));

      const doc = crearDocumento();
      const yFin = construirPDF(doc, `${mesesNombres[mes - 1]} ${año}`, tareasConAvances);

      await finalizarYGuardar(
        doc,
        yFin,
        formatoInforme(FORMATOS.informeMensual),
        `Informe_Mensualizado_${mesesNombres[mes - 1]}_${año}.pdf`
      );
      toast({ title: 'Éxito', description: 'Informe mensualizado generado correctamente' });
    } catch (error: any) {
      console.error('Error al generar PDF mensualizado:', error);
      toast({ title: 'Error', description: 'No se pudo generar el informe PDF', variant: 'destructive' });
    } finally {
      setGenerandoPDF(false);
    }
  };

  // Generar PDF del informe acumulado (desde enero hasta el mes seleccionado)
  const generarInformeAcumuladoPDF = async () => {
    try {
      const mes = parseInt(selectedMonth);
      const año = parseInt(selectedYear);

      const tareaIds = tareas.map(t => t.id);
      if (tareaIds.length === 0) {
        toast({ title: 'Sin datos', description: 'No hay tareas para generar el informe', variant: 'destructive' });
        return;
      }

      setGenerandoAcumulado(true);

      // Obtener avances desde enero hasta el mes seleccionado (inclusive)
      const { data: avancesData, error } = await supabase
        .from('seguimiento_tareas')
        .select('*')
        .in('tarea_id', tareaIds)
        .eq('año', año)
        .lte('mes', mes)
        .order('mes', { ascending: true })
        .order('fecha_avance', { ascending: true });

      if (error) throw error;

      // Agrupar avances por tarea
      const avancesPorTarea: Record<string, any[]> = {};
      (avancesData || []).forEach((avance: any) => {
        if (!avancesPorTarea[avance.tarea_id]) avancesPorTarea[avance.tarea_id] = [];
        avancesPorTarea[avance.tarea_id].push(avance);
      });

      const tareasConAvances = tareas
        .filter(t => avancesPorTarea[t.id]?.length > 0)
        .map(t => ({ tarea: t, avances: avancesPorTarea[t.id] }));

      const doc = crearDocumento();
      const subtitulo = mes === 1
        ? `${mesesNombres[0]} ${año}`
        : `Enero - ${mesesNombres[mes - 1]} ${año}`;

      const yFin = construirPDF(doc, subtitulo, tareasConAvances);

      await finalizarYGuardar(
        doc,
        yFin,
        formatoInforme(FORMATOS.informeAcumulado),
        `Informe_Acumulado_Enero_${mesesNombres[mes - 1]}_${año}.pdf`
      );
      toast({ title: 'Éxito', description: 'Informe acumulado generado correctamente' });
    } catch (error: any) {
      console.error('Error al generar PDF acumulado:', error);
      toast({ title: 'Error', description: 'No se pudo generar el informe acumulado', variant: 'destructive' });
    } finally {
      setGenerandoAcumulado(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-12 w-64 bg-muted" />
        <Skeleton className="h-96 bg-muted" />
      </div>
    );
  }

  const estadisticas = calcularEstadisticas();

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <ClipboardList className="h-8 w-8" />
          Mis Tareas Asignadas
        </h1>
        <p className="text-muted-foreground mt-1">
          Listado de todas las tareas donde eres responsable
        </p>
      </div>

      {/* Estadísticas */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total de Tareas</CardTitle>
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{estadisticas.totalTareas}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Tareas asignadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completadas</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{estadisticas.tareasCompletadas}</div>
            <p className="text-xs text-muted-foreground mt-1">
              100% de avance
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">En Progreso</CardTitle>
            <Clock className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{estadisticas.tareasEnProgreso}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Con avance parcial
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Promedio de Avance</CardTitle>
            <TrendingUp className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{estadisticas.promedioAvance.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              Avance general
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros y descarga de informe */}
      <Card>
        <CardHeader>
          <CardTitle>Informes de Gestión</CardTitle>
          <CardDescription>
            Genera informes PDF con los avances registrados — mensualizado (solo el mes) o acumulado (enero hasta el mes seleccionado)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="mes-informe">Mes</Label>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger id="mes-informe">
                  <SelectValue placeholder="Seleccionar mes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Enero</SelectItem>
                  <SelectItem value="2">Febrero</SelectItem>
                  <SelectItem value="3">Marzo</SelectItem>
                  <SelectItem value="4">Abril</SelectItem>
                  <SelectItem value="5">Mayo</SelectItem>
                  <SelectItem value="6">Junio</SelectItem>
                  <SelectItem value="7">Julio</SelectItem>
                  <SelectItem value="8">Agosto</SelectItem>
                  <SelectItem value="9">Septiembre</SelectItem>
                  <SelectItem value="10">Octubre</SelectItem>
                  <SelectItem value="11">Noviembre</SelectItem>
                  <SelectItem value="12">Diciembre</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 space-y-2">
              <Label htmlFor="año-informe">Año</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger id="año-informe">
                  <SelectValue placeholder="Seleccionar año" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i).map((year) => (
                    <SelectItem key={year} value={String(year)}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col md:flex-row gap-2 shrink-0">
              <Button
                onClick={generarInformePDF}
                disabled={generandoPDF || generandoAcumulado}
                variant="default"
                className="flex items-center gap-2"
              >
                <FileText className="h-4 w-4" />
                {generandoPDF ? 'Generando...' : 'Informe Mensual'}
              </Button>
              <Button
                onClick={generarInformeAcumuladoPDF}
                disabled={generandoPDF || generandoAcumulado}
                variant="secondary"
                className="flex items-center gap-2"
              >
                <CalendarRange className="h-4 w-4" />
                {generandoAcumulado ? 'Generando...' : 'Informe Acumulado'}
              </Button>
            </div>
          </div>

          {/* Leyenda explicativa */}
          <div className="mt-3 flex flex-col sm:flex-row gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <FileText className="h-3.5 w-3.5" />
              <strong>Informe Mensual:</strong>&nbsp;avances registrados solo en el mes seleccionado
            </span>
            <span className="flex items-center gap-1">
              <CalendarRange className="h-3.5 w-3.5" />
              <strong>Informe Acumulado:</strong>&nbsp;avances desde Enero hasta el mes seleccionado
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Diagrama de Gantt */}
      <Card>
        <CardHeader>
          <CardTitle>Diagrama de Gantt - Mis Tareas</CardTitle>
          <CardDescription>
            Visualización temporal de tus tareas asignadas
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tareas.length === 0 ? (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription>
                No tienes tareas asignadas para mostrar en el diagrama de Gantt.
              </AlertDescription>
            </Alert>
          ) : (
            <GanttChart
              tareas={tareas.map((tarea) => ({
                id: tarea.id,
                descripcion: tarea.descripcion,
                fecha_inicio: tarea.fecha_inicio,
                fecha_fin: tarea.fecha_final,
                ejecucion: tarea.porcentaje_acumulado,
                proyecto_nombre: tarea.proyecto_nombre,
                proceso_nombre: tarea.proceso_nombre,
              }))}
              onTaskClick={handleTaskClickFromGantt}
            />
          )}
        </CardContent>
      </Card>

      {/* Tabla de Tareas */}
      <Card>
        <CardHeader>
          <CardTitle>Listado de Tareas</CardTitle>
          <CardDescription>
            Todas las tareas asignadas a ti en diferentes procesos
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tareas.length === 0 ? (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription>
                No tienes tareas asignadas actualmente.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[300px]">Descripción</TableHead>
                    <TableHead className="min-w-[120px]">Fecha Inicio</TableHead>
                    <TableHead className="min-w-[120px]">Fecha Final</TableHead>
                    <TableHead className="min-w-[120px]">% Ejecución</TableHead>
                    <TableHead className="min-w-[200px]">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tareas.map((tarea) => (
                    <TableRow 
                      key={tarea.id}
                      id={`tarea-row-${tarea.id}`}
                      className={`transition-all duration-500 ${
                        highlightedTaskId === tarea.id 
                          ? 'bg-accent/50 ring-2 ring-accent' 
                          : ''
                      }`}
                    >
                      <TableCell>
                        <div className="flex items-start gap-2">
                          <FileText className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                          <span className="line-clamp-3">{tarea.descripcion}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-sm">
                          <Calendar className="h-3 w-3 text-muted-foreground" />
                          {formatDate(tarea.fecha_inicio)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-sm">
                          <Calendar className="h-3 w-3 text-muted-foreground" />
                          {formatDate(tarea.fecha_final)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all"
                              style={{ width: `${Math.min(tarea.porcentaje_acumulado, 100)}%` }}
                            />
                          </div>
                          <span className="text-sm font-medium whitespace-nowrap">
                            {tarea.porcentaje_acumulado.toFixed(1)}%
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenDetalleDialog(tarea)}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            Ver Detalles
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleOpenAvanceDialog(tarea)}
                          >
                            <Plus className="h-4 w-4 mr-1" />
                            Registrar Avance
                          </Button>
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

      {/* Dialog para ver detalles de la tarea */}
      <Dialog open={detalleDialogOpen} onOpenChange={setDetalleDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalles de la Tarea</DialogTitle>
            <DialogDescription>
              Información completa de la tarea asignada
            </DialogDescription>
          </DialogHeader>

          {selectedTarea && (
            <div className="space-y-4">
              <div className="grid gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">ID</Label>
                  <p className="text-sm font-mono bg-muted p-2 rounded">{selectedTarea.id}</p>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Descripción</Label>
                  <p className="text-sm bg-muted p-3 rounded">{selectedTarea.descripcion}</p>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Objetivo</Label>
                  <p className="text-sm bg-muted p-3 rounded">{selectedTarea.objetivo}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Responsable</Label>
                    <p className="text-sm bg-muted p-2 rounded">{selectedTarea.responsable_nombre}</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">% Ejecución Acumulado</Label>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-muted rounded-full h-3 overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{ width: `${Math.min(selectedTarea.porcentaje_acumulado, 100)}%` }}
                        />
                      </div>
                      <span className="text-sm font-semibold">
                        {selectedTarea.porcentaje_acumulado.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Meta</Label>
                    <Badge variant="outline" className="text-sm">{selectedTarea.meta}</Badge>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Recursos</Label>
                    <p className="text-sm bg-muted p-2 rounded">{selectedTarea.recursos}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Fecha Inicio</Label>
                    <p className="text-sm bg-muted p-2 rounded flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      {formatDate(selectedTarea.fecha_inicio)}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Fecha Final</Label>
                    <p className="text-sm bg-muted p-2 rounded flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      {formatDate(selectedTarea.fecha_final)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Contexto</Label>
                  <div className="bg-muted p-3 rounded space-y-2">
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="font-medium">Proceso:</span> {selectedTarea.proceso_nombre}
                      </div>
                      <div>
                        <span className="font-medium">Proyecto:</span> {selectedTarea.proyecto_nombre}
                      </div>
                      <div>
                        <span className="font-medium">Estrategia:</span> {selectedTarea.estrategia_nombre}
                      </div>
                      <div>
                        <span className="font-medium">Actividad:</span> {selectedTarea.actividad_nombre}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button onClick={handleCloseDetalleDialog}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog para registrar avance */}
      <Dialog open={avanceDialogOpen} onOpenChange={setAvanceDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar Avance de Tarea</DialogTitle>
            <DialogDescription>
              Complete la información del avance realizado en la tarea
            </DialogDescription>
          </DialogHeader>

          {selectedTarea && (
            <div className="space-y-4">
              {/* Información de la tarea */}
              <div className="bg-muted p-4 rounded-lg space-y-2">
                <h4 className="font-semibold text-sm">Tarea:</h4>
                <p className="text-sm">{selectedTarea.descripcion}</p>
                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                  <div>
                    <span className="font-medium">Proceso:</span> {selectedTarea.proceso_nombre}
                  </div>
                  <div>
                    <span className="font-medium">Proyecto:</span> {selectedTarea.proyecto_nombre}
                  </div>
                </div>
              </div>

              {/* Formulario */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="año">Año *</Label>
                  <Input
                    id="año"
                    type="number"
                    min="2020"
                    max="2030"
                    value={formData.año}
                    onChange={(e) => setFormData({ ...formData, año: parseInt(e.target.value) || new Date().getFullYear() })}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fecha_avance">Fecha del Avance *</Label>
                  <Input
                    id="fecha_avance"
                    type="date"
                    value={toDateInputValue(formData.fecha_avance)}
                    onChange={(e) => setFormData({ ...formData, fecha_avance: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="descripcion_avance">Descripción del Avance *</Label>
                <Textarea
                  id="descripcion_avance"
                  placeholder="Describa el avance realizado..."
                  value={formData.descripcion_avance}
                  onChange={(e) => setFormData({ ...formData, descripcion_avance: e.target.value })}
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="medicion_avance">Medición del Avance (%) *</Label>
                <Input
                  id="medicion_avance"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  placeholder="0.00"
                  value={formData.medicion_avance}
                  onChange={(e) => setFormData({ ...formData, medicion_avance: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  Ingrese el porcentaje de avance (0-100)
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="soporte_avance">Soporte del Avance (URL)</Label>
                <Input
                  id="soporte_avance"
                  type="url"
                  placeholder="https://ejemplo.com/documento"
                  value={formData.soporte_avance}
                  onChange={(e) => setFormData({ ...formData, soporte_avance: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  Enlace a evidencias, documentos o archivos de soporte
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="alertas">Alertas o Observaciones</Label>
                <Textarea
                  id="alertas"
                  placeholder="Dificultades, riesgos, necesidades de apoyo..."
                  value={formData.alertas}
                  onChange={(e) => setFormData({ ...formData, alertas: e.target.value })}
                  rows={2}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={handleCloseAvanceDialog} disabled={submitting}>
              Cancelar
            </Button>
            <Button onClick={handleSubmitAvance} disabled={submitting}>
              {submitting ? 'Guardando...' : 'Guardar Avance'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
