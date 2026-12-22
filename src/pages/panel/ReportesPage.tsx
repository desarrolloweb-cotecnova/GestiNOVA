import { useEffect, useState, Fragment } from 'react';
import * as XLSX from 'xlsx';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BarChart3, FileSpreadsheet, TrendingUp, Target, CheckCircle2, AlertCircle, FileText, FileDown, FolderKanban, Loader2, ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import * as api from '@/db/api';
import { LOGOSIMBOLO_URL } from '@/lib/assets';

interface ProcesoReporteData {
  proceso_nombre: string;
  eje: string;
  macroproceso: string;
  porcentaje_ejecucion: number;
  porcentaje_proyectado: number;
}

interface ProyectoEjecucion {
  proyecto_id: string;
  proyecto_nombre: string;
  ponderacion: number;
  porcentaje_ejecucion: number;
  porcentaje_proyectado: number;
}

export default function ReportesPage() {
  const { profile, isPlanner } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [loading, setLoading] = useState(true);
  const [excelLoading, setExcelLoading] = useState(false);
  const [procesosData, setProcesosData] = useState<ProcesoReporteData[]>([]);
  const [filteredData, setFilteredData] = useState<ProcesoReporteData[]>([]);
  const [año, setAño] = useState(new Date().getFullYear());
  const [mes, setMes] = useState(12); // Default to December (full year)
  const [ejeFilter, setEjeFilter] = useState<string>('Todos');
  const [ejesDisponibles, setEjesDisponibles] = useState<string[]>([]);
  
  // Estados para el Dialog de proyectos
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProceso, setSelectedProceso] = useState<ProcesoReporteData | null>(null);
  const [proyectos, setProyectos] = useState<ProyectoEjecucion[]>([]);
  const [loadingProyectos, setLoadingProyectos] = useState(false);
  const [expandedProyectos, setExpandedProyectos] = useState<Record<string, boolean>>({});
  const [estrategiasPorProyecto, setEstrategiasPorProyecto] = useState<Record<string, api.EstrategiaEjecucionReporte[]>>({});
  const [loadingEstrategias, setLoadingEstrategias] = useState<Record<string, boolean>>({});

  const [stats, setStats] = useState({
    totalProcesos: 0,
    procesosCompletados: 0,
    promedioEjecucion: 0,
    procesosEnRiesgo: 0,
  });

  // Verificar permisos
  // Reportes: planeadores y líderes de proceso (solo lectura)
  const hasAccess = isPlanner || profile?.role === 'lider';

  useEffect(() => {
    if (hasAccess) {
      loadProcesosData();
      setExpandedProyectos({});
      setEstrategiasPorProyecto({});
      setLoadingEstrategias({});
    }
  }, [año, mes, hasAccess]);

  useEffect(() => {
    if (procesosData.length > 0) {
      // Extraer ejes únicos
      const ejes = Array.from(new Set(procesosData.map(p => p.eje))).sort();
      setEjesDisponibles(ejes);
      
      // Aplicar filtro
      applyFilter();
    }
  }, [procesosData, ejeFilter]);

  const applyFilter = () => {
    if (ejeFilter === 'Todos') {
      setFilteredData(procesosData);
    } else {
      setFilteredData(procesosData.filter(p => p.eje === ejeFilter));
    }
  };

  useEffect(() => {
    if (filteredData.length > 0) {
      calculateStats();
    }
  }, [filteredData]);

  // Mostrar mensaje si no tiene acceso
  if (!profile || !hasAccess) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Acceso Denegado</AlertTitle>
          <AlertDescription>
            Los reportes están disponibles para el Rector, el Admin General, el Admin de Desarrollo Institucional y los Líderes de proceso.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const loadProcesosData = async () => {
    try {
      setLoading(true);
      console.log('Cargando reporte de procesos para año:', año, 'mes:', mes);
      
      // Usar la función RPC con mes
      const data = await api.getProcesoEjecucionReporte(año, mes);
      
      console.log('Datos de procesos cargados:', data.length, 'procesos');
      setProcesosData(data);
    } catch (error: any) {
      console.error('Error al cargar datos de procesos:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudieron cargar los datos de procesos',
        variant: 'destructive',
      });
      setProcesosData([]);
    } finally {
      setLoading(false);
    }
  };

  const handleVerProyectos = async (proceso: ProcesoReporteData) => {
    setSelectedProceso(proceso);
    setDialogOpen(true);
    setLoadingProyectos(true);
    setExpandedProyectos({});
    setEstrategiasPorProyecto({});
    setLoadingEstrategias({});
    
    try {
      const data = await api.getProyectosByProceso(proceso.proceso_nombre, año, mes);
      setProyectos(data);
    } catch (error: any) {
      console.error('Error al cargar proyectos:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudieron cargar los proyectos',
        variant: 'destructive',
      });
      setProyectos([]);
    } finally {
      setLoadingProyectos(false);
    }
  };

  const handleToggleProyectoEstrategias = async (proyectoId: string) => {
    const isCurrentlyExpanded = !!expandedProyectos[proyectoId];

    if (isCurrentlyExpanded) {
      setExpandedProyectos(prev => ({ ...prev, [proyectoId]: false }));
      return;
    }

    setExpandedProyectos(prev => ({ ...prev, [proyectoId]: true }));

    // Si ya fueron cargadas para este proyecto, evitar nueva petición
    if (estrategiasPorProyecto[proyectoId]) {
      return;
    }

    try {
      setLoadingEstrategias(prev => ({ ...prev, [proyectoId]: true }));
      const data = await api.getEstrategiasByProyectoReporte(proyectoId, año, mes);
      setEstrategiasPorProyecto(prev => ({ ...prev, [proyectoId]: data }));
    } catch (error: any) {
      console.error('Error al cargar estrategias del proyecto:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudieron cargar las estrategias del proyecto',
        variant: 'destructive',
      });
      setEstrategiasPorProyecto(prev => ({ ...prev, [proyectoId]: [] }));
    } finally {
      setLoadingEstrategias(prev => ({ ...prev, [proyectoId]: false }));
    }
  };

  const calculateStats = () => {
    const total = filteredData.length;
    const completados = filteredData.filter(p => p.porcentaje_ejecucion >= 100).length;
    const promedio = total > 0 
      ? filteredData.reduce((sum, p) => sum + Math.min(p.porcentaje_ejecucion, 100), 0) / total 
      : 0;
    
    // Calcular procesos en riesgo (pendiente mayor al 5%)
    const enRiesgo = filteredData.filter(p => {
      const pendiente = calcularPendiente(p.porcentaje_ejecucion, p.porcentaje_proyectado);
      return pendiente > 5;
    }).length;

    setStats({
      totalProcesos: total,
      procesosCompletados: completados,
      promedioEjecucion: Math.round(promedio * 100) / 100,
      procesosEnRiesgo: enRiesgo,
    });
  };

  const exportToExcel = async () => {
    if (procesosData.length === 0) {
      toast({ title: 'Sin datos', description: 'No hay datos para exportar', variant: 'destructive' });
      return;
    }

    setExcelLoading(true);
    try {
      toast({ title: 'Generando Excel...', description: 'Cargando datos completos, por favor espera.' });

      // Obtener jerarquía completa
      const filas = await api.getReporteCompletoParaExcel(procesosData, año, mes);

      // Cabeceras de columnas
      const HEADERS = [
        'Eje', 'Macroproceso', 'Proceso',
        'Proyecto', 'Ponderación Proyecto (%)', '% Ejecución Proyecto', '% Proyectado Proyecto',
        'Estrategia', 'Ponderación Estrategia (%)', 'Resultado Esperado',
        'Actividad', 'Meta Actividad', 'Ponderación Actividad (%)', 'Se Mide Por',
        'Tarea', 'Objetivo Tarea', 'Meta Tarea', 'Responsables', 'Recursos',
        'Meses Programados', '% Ejecución Tarea',
        'Mes Seguimiento', 'Fecha Avance', 'Descripción Avance',
        'Medición Avance (%)', 'Alertas', 'Revisión Dirección',
      ];

      // Agrupar filas por eje
      const filasPorEje: Record<string, api.FilaReporteExcel[]> = {};
      filas.forEach((fila) => {
        const eje = fila.eje || 'Sin Eje';
        if (!filasPorEje[eje]) filasPorEje[eje] = [];
        filasPorEje[eje].push(fila);
      });

      // Hoja resumen con todos los procesos (igual que la vista actual)
      const resumenRows = procesosData.map((p) => ({
        Eje: p.eje,
        Macroproceso: p.macroproceso,
        Proceso: p.proceso_nombre,
        '% Ejecución': Number(p.porcentaje_ejecucion.toFixed(2)),
        '% Proyectado': Number(p.porcentaje_proyectado.toFixed(2)),
        '% Pendiente': Number((p.porcentaje_proyectado - p.porcentaje_ejecucion).toFixed(2)),
        Estado: p.porcentaje_ejecucion >= 100
          ? 'Completado'
          : (p.porcentaje_proyectado - p.porcentaje_ejecucion) > 5
            ? 'En Riesgo'
            : 'En Progreso',
      }));

      const wb = XLSX.utils.book_new();

      // --- Hoja 1: Resumen ---
      const wsResumen = XLSX.utils.json_to_sheet(resumenRows);
      // Ancho de columnas del resumen
      wsResumen['!cols'] = [
        { wch: 25 }, { wch: 40 }, { wch: 45 },
        { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

      // --- Hojas por eje ---
      const ejesOrdenados = Object.keys(filasPorEje).sort();
      ejesOrdenados.forEach((eje) => {
        const filasDeLHoja = filasPorEje[eje];
        const data = filasDeLHoja.map((f) => ({
          'Eje': f.eje,
          'Macroproceso': f.macroproceso,
          'Proceso': f.proceso,
          'Proyecto': f.proyecto,
          'Ponderación Proyecto (%)': f.ponderacion_proyecto || '',
          '% Ejecución Proyecto': f.porcentaje_ejecucion_proyecto ? Number(f.porcentaje_ejecucion_proyecto.toFixed(2)) : '',
          '% Proyectado Proyecto': f.porcentaje_proyectado_proyecto ? Number(f.porcentaje_proyectado_proyecto.toFixed(2)) : '',
          'Estrategia': f.estrategia,
          'Ponderación Estrategia (%)': f.ponderacion_estrategia || '',
          'Resultado Esperado': f.resultado_esperado_estrategia,
          'Actividad': f.actividad,
          'Meta Actividad': f.meta_actividad,
          'Ponderación Actividad (%)': f.ponderacion_actividad || '',
          'Se Mide Por': f.fuente_actividad,
          'Tarea': f.tarea,
          'Objetivo Tarea': f.objetivo_tarea,
          'Meta Tarea': f.meta_tarea,
          'Responsables': f.responsables,
          'Recursos': f.recursos,
          'Meses Programados': f.meses_tarea,
          '% Ejecución Tarea': f.porcentaje_ejecucion_tarea ? Number(f.porcentaje_ejecucion_tarea.toFixed(2)) : '',
          'Mes Seguimiento': f.mes_seguimiento,
          'Fecha Avance': f.fecha_avance,
          'Descripción Avance': f.descripcion_avance,
          'Medición Avance (%)': f.medicion_avance || '',
          'Alertas': f.alertas,
          'Revisión Dirección': f.revision_direccion,
        }));

        const ws = XLSX.utils.json_to_sheet(data, { header: HEADERS });
        // Anchos de columnas
        ws['!cols'] = [
          { wch: 22 }, { wch: 36 }, { wch: 42 },
          { wch: 36 }, { wch: 16 }, { wch: 16 }, { wch: 16 },
          { wch: 36 }, { wch: 16 }, { wch: 40 },
          { wch: 40 }, { wch: 30 }, { wch: 16 }, { wch: 36 },
          { wch: 40 }, { wch: 36 }, { wch: 30 }, { wch: 36 }, { wch: 30 },
          { wch: 24 }, { wch: 16 },
          { wch: 16 }, { wch: 14 }, { wch: 50 },
          { wch: 16 }, { wch: 40 }, { wch: 40 },
        ];

        // Nombre de hoja: máximo 31 chars (límite de Excel), limpiando caracteres no permitidos
        const nombreHoja = eje.replace(/[\\\/\*\?\[\]:]/g, '-').substring(0, 31);
        XLSX.utils.book_append_sheet(wb, ws, nombreHoja);
      });

      // Generar nombre de archivo
      let filename = `reporte_desarrollo_institucional_${año}`;
      if (mes < 12) filename += `_${getMesNombre(mes)}`;
      filename += '.xlsx';

      XLSX.writeFile(wb, filename);

      toast({
        title: 'Excel generado',
        description: `Archivo descargado con ${ejesOrdenados.length + 1} hojas (Resumen + ${ejesOrdenados.length} ejes).`,
      });
    } catch (err: any) {
      console.error('Error al exportar Excel:', err);
      toast({
        title: 'Error al exportar',
        description: err.message || 'No se pudo generar el archivo Excel',
        variant: 'destructive',
      });
    } finally {
      setExcelLoading(false);
    }
  };

  const exportToPDF = () => {
    // Crear ventana de impresión con estilos optimizados
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast({
        title: 'Error',
        description: 'No se pudo abrir la ventana de impresión. Verifica los permisos del navegador.',
        variant: 'destructive',
      });
      return;
    }

    // Construir título del reporte
    let reportTitle = `Reporte de Ejecución de Procesos - Año ${año}`;
    if (mes < 12) {
      reportTitle += ` - Hasta ${getMesNombre(mes)}`;
    }
    if (ejeFilter !== 'Todos') {
      reportTitle += ` - ${ejeFilter}`;
    }

    // Generar HTML con estilos para impresión
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${reportTitle}</title>
        <style>
          @page {
            size: A4 landscape;
            margin: 1.5cm;
          }
          
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #0D0D0D;
            background: white;
            padding: 20px;
          }
          
          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 30px;
            padding-bottom: 20px;
            border-bottom: 4px solid #025928;
          }
          
          .header-left {
            display: flex;
            align-items: center;
            gap: 20px;
          }
          
          .logo {
            width: 80px;
            height: 80px;
            flex-shrink: 0;
          }
          
          .header-info h1 {
            color: #025928;
            font-size: 24px;
            font-weight: bold;
            margin-bottom: 5px;
          }
          
          .header-info p {
            color: #6B7280;
            font-size: 14px;
          }
          
          .header-right {
            text-align: right;
          }
          
          .header-right h2 {
            color: #025928;
            font-size: 18px;
            font-weight: bold;
            margin-bottom: 5px;
          }
          
          .header-right p {
            color: #6B7280;
            font-size: 12px;
          }
          
          .stats-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 15px;
            margin-bottom: 30px;
          }
          
          .stat-card {
            background: #F2F2F2;
            border: 2px solid #87A686;
            border-radius: 8px;
            padding: 15px;
          }
          
          .stat-card h3 {
            color: #025928;
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 8px;
            text-transform: uppercase;
          }
          
          .stat-card .value {
            color: #025928;
            font-size: 28px;
            font-weight: bold;
            margin-bottom: 5px;
          }
          
          .stat-card .label {
            color: #6B7280;
            font-size: 11px;
          }
          
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
            background: white;
          }
          
          thead {
            background: #025928;
            color: white;
          }
          
          th {
            padding: 12px 10px;
            text-align: left;
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
          }
          
          th.center {
            text-align: center;
          }
          
          tbody tr {
            border-bottom: 1px solid #E5E7EB;
          }
          
          tbody tr:nth-child(even) {
            background: #F9FAFB;
          }
          
          td {
            padding: 10px;
            font-size: 11px;
          }
          
          td.center {
            text-align: center;
          }
          
          .progress-container {
            display: flex;
            align-items: center;
            gap: 10px;
          }
          
          .progress-bar {
            flex: 1;
            height: 8px;
            background: #E5E7EB;
            border-radius: 4px;
            overflow: hidden;
          }
          
          .progress-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.3s ease;
          }
          
          .progress-fill.completado {
            background: #10B981;
          }
          
          .progress-fill.en-progreso {
            background: #3B82F6;
          }
          
          .progress-fill.medio {
            background: #F59E0B;
          }
          
          .progress-fill.bajo {
            background: #EF4444;
          }
          
          .badge {
            display: inline-block;
            padding: 4px 10px;
            border-radius: 12px;
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
          }
          
          .badge.completado {
            background: #D1FAE5;
            color: #065F46;
          }
          
          .badge.en-progreso {
            background: #DBEAFE;
            color: #1E40AF;
          }
          
          .badge.medio {
            background: #FEF3C7;
            color: #92400E;
          }
          
          .badge.en-riesgo {
            background: #FEE2E2;
            color: #991B1B;
          }
          
          .footer {
            margin-top: 30px;
            padding-top: 15px;
            border-top: 2px solid #E5E7EB;
            text-align: center;
            color: #6B7280;
            font-size: 10px;
          }
          
          .percentage {
            font-weight: bold;
            font-size: 12px;
          }
          
          .percentage.completado {
            color: #10B981;
          }
          
          .percentage.en-progreso {
            color: #3B82F6;
          }
          
          .percentage.medio {
            color: #F59E0B;
          }
          
          .percentage.bajo {
            color: #EF4444;
          }
          
          @media print {
            body {
              padding: 0;
            }
            
            .no-print {
              display: none;
            }
          }
        </style>
      </head>
      <body>
        <!-- Header -->
        <div class="header">
          <div class="header-left">
            <img src="${window.location.origin}${LOGOSIMBOLO_URL}" alt="GestiNOVA" class="logo">
            <div class="header-info">
              <h1>COTECNOVA</h1>
              <p>Corporación de Estudios Tecnológicos del Norte del Valle</p>
            </div>
          </div>
          <div class="header-right">
            <h2>Desarrollo Institucional</h2>
            <p>Fecha de generación: ${new Date().toLocaleDateString('es-CO', { 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
        </div>

        <!-- Title -->
        <h2 style="color: #025928; font-size: 20px; margin-bottom: 20px; text-align: center;">
          ${reportTitle}
        </h2>

        <!-- Statistics -->
        <div class="stats-grid">
          <div class="stat-card">
            <h3>Total Procesos</h3>
            <div class="value">${stats.totalProcesos}</div>
            <div class="label">Procesos registrados</div>
          </div>
          <div class="stat-card">
            <h3>Completados</h3>
            <div class="value">${stats.procesosCompletados}</div>
            <div class="label">${stats.totalProcesos > 0 
              ? `${((stats.procesosCompletados / stats.totalProcesos) * 100).toFixed(1)}% del total`
              : 'Sin datos'}</div>
          </div>
          <div class="stat-card">
            <h3>Promedio Ejecución</h3>
            <div class="value">${stats.promedioEjecucion.toFixed(1)}%</div>
            <div class="label">Ejecución promedio</div>
          </div>
          <div class="stat-card">
            <h3>En Riesgo</h3>
            <div class="value">${stats.procesosEnRiesgo}</div>
            <div class="label">Con pendiente mayor al 5%</div>
          </div>
        </div>

        <!-- Table -->
        <table>
          <thead>
            <tr>
              <th style="width: 25%;">Proceso</th>
              <th style="width: 12%;">Eje</th>
              <th style="width: 15%;">Macroproceso</th>
              <th class="center" style="width: 20%;">Porcentaje de Ejecución</th>
              <th class="center" style="width: 14%;">Proyectado</th>
              <th class="center" style="width: 14%;">Pendiente</th>
            </tr>
          </thead>
          <tbody>
            ${filteredData.map(proceso => {
              const porcentaje = proceso.porcentaje_ejecucion;
              const proyectado = proceso.porcentaje_proyectado;
              const pendiente = proyectado - porcentaje;
              
              const progressClass = porcentaje >= 100 ? 'completado' : 
                                   porcentaje >= 75 ? 'en-progreso' : 'medio';
              
              const pendienteBadgeClass = pendiente > 5 ? 'en-riesgo' : 
                                         pendiente < -5 ? 'completado' : 'medio';
              
              return `
                <tr>
                  <td><strong>${proceso.proceso_nombre}</strong></td>
                  <td>${proceso.eje}</td>
                  <td>${proceso.macroproceso}</td>
                  <td>
                    <div class="progress-container">
                      <span class="percentage ${progressClass}">${porcentaje.toFixed(2)}%</span>
                      <div class="progress-bar">
                        <div class="progress-fill ${progressClass}" style="width: ${Math.min(porcentaje, 100)}%;"></div>
                      </div>
                    </div>
                  </td>
                  <td class="center">
                    <span class="badge medio">${proyectado.toFixed(2)}%</span>
                  </td>
                  <td class="center">
                    <span class="badge ${pendienteBadgeClass}">${pendiente.toFixed(2)}%</span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <!-- Footer -->
        <div class="footer">
          <p><strong>MiCotecnova</strong> - Sistema de Gestión Administrativa</p>
          <p>© ${new Date().getFullYear()} COTECNOVA - Corporación de Estudios Tecnológicos del Norte del Valle</p>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();

    // Esperar a que se cargue la imagen antes de imprimir
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
      }, 250);
    };

    toast({
      title: 'Generando PDF',
      description: 'Se abrirá el diálogo de impresión. Selecciona "Guardar como PDF".',
    });
  };

  const getEjecucionColor = (porcentaje: number) => {
    if (porcentaje >= 100) return 'text-success';
    if (porcentaje >= 75) return 'text-info';
    return 'text-foreground';
  };

  const getEjecucionBadgeVariant = (porcentaje: number): "default" | "secondary" | "destructive" | "outline" => {
    if (porcentaje >= 100) return 'default';
    if (porcentaje >= 75) return 'secondary';
    return 'outline';
  };

  // Calcular el pendiente (proyectado - ejecutado)
  const calcularPendiente = (porcentajeEjecucion: number, porcentajeProyectado: number): number => {
    return porcentajeProyectado - porcentajeEjecucion;
  };

  // Obtener color del badge según el pendiente
  const getPendienteBadgeVariant = (pendiente: number): "default" | "secondary" | "destructive" => {
    // Verde si está adelantado (pendiente negativo), rojo si está atrasado (pendiente positivo)
    if (pendiente > 5) return 'destructive'; // Atrasado
    if (pendiente < -5) return 'default'; // Adelantado
    return 'secondary'; // Neutral
  };

  const getMesNombre = (mesNum: number): string => {
    const meses = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    return meses[mesNum - 1] || 'Diciembre';
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-12 w-64 bg-muted" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-32 bg-muted" />
          ))}
        </div>
        <Skeleton className="h-96 bg-muted" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <BarChart3 className="h-8 w-8" />
            Reportes
          </h1>
          <p className="text-muted-foreground mt-1">
            Listado de procesos con su porcentaje de ejecución
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Label htmlFor="año">Año:</Label>
            <Select value={año.toString()} onValueChange={(value) => setAño(parseInt(value))}>
              <SelectTrigger id="año" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i).map((y) => (
                  <SelectItem key={y} value={y.toString()}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="mes">Mes:</Label>
            <Select value={mes.toString()} onValueChange={(value) => setMes(parseInt(value))}>
              <SelectTrigger id="mes" className="w-40">
                <SelectValue />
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
                <SelectItem value="12">Diciembre (Año completo)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="eje">Eje:</Label>
            <Select value={ejeFilter} onValueChange={setEjeFilter}>
              <SelectTrigger id="eje" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Todos">Todos los Ejes</SelectItem>
                {ejesDisponibles.map((eje) => (
                  <SelectItem key={eje} value={eje}>
                    {eje}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={exportToExcel} variant="outline" className="gap-2" disabled={excelLoading}>
              {excelLoading
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <FileSpreadsheet className="h-4 w-4" />}
              {excelLoading ? 'Generando...' : 'Exportar Excel'}
            </Button>
            <Button onClick={exportToPDF} className="gap-2 bg-accent text-white hover:bg-accent/90">
              <FileDown className="h-4 w-4" />
              Exportar PDF
            </Button>
          </div>
        </div>
      </div>

      {/* Estadísticas */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Procesos</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalProcesos}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Procesos registrados
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completados</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">{stats.procesosCompletados}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.totalProcesos > 0 
                ? `${((stats.procesosCompletados / stats.totalProcesos) * 100).toFixed(1)}% del total`
                : '0% del total'
              }
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Promedio Ejecución</CardTitle>
            <TrendingUp className="h-4 w-4 text-info" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-info">{stats.promedioEjecucion.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              De todos los procesos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">En Riesgo</CardTitle>
            <AlertCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats.procesosEnRiesgo}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Con pendiente mayor al 5%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabla de Procesos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Listado de Procesos - Año {año}
            {mes < 12 && ` - Hasta ${getMesNombre(mes)}`}
            {ejeFilter !== 'Todos' && ` - ${ejeFilter}`}
          </CardTitle>
          <CardDescription>
            Porcentaje de ejecución de cada proceso institucional
            {mes < 12 && ` hasta ${getMesNombre(mes)}`}
            {ejeFilter !== 'Todos' && ` (filtrado por ${ejeFilter})`}
            <br />
            <span className="text-info">💡 Haz clic en el porcentaje de ejecución para ver los proyectos del proceso</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredData.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p className="font-semibold">No hay datos disponibles</p>
              <p className="text-sm mt-2">
                {procesosData.length === 0 
                  ? `No se encontraron procesos para el año ${año}`
                  : `No se encontraron procesos para el eje seleccionado`
                }
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[250px]">Proceso</TableHead>
                    <TableHead className="min-w-[150px]">Eje</TableHead>
                    <TableHead className="min-w-[150px]">Macroproceso</TableHead>
                    <TableHead className="text-center min-w-[200px]">Porcentaje de Ejecución</TableHead>
                    <TableHead className="text-center min-w-[120px]">Proyectado</TableHead>
                    <TableHead className="text-center min-w-[120px]">Pendiente</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredData.map((proceso, index) => {
                    const pendiente = calcularPendiente(proceso.porcentaje_ejecucion, proceso.porcentaje_proyectado);
                    
                    return (
                      <TableRow key={index}>
                        <TableCell className="font-medium">
                          {proceso.proceso_nombre}
                        </TableCell>
                        <TableCell>
                          {proceso.eje}
                        </TableCell>
                        <TableCell>
                          {proceso.macroproceso}
                        </TableCell>
                        <TableCell>
                          <div 
                            className="space-y-2 cursor-pointer hover:opacity-80 transition-opacity"
                            onClick={() => handleVerProyectos(proceso)}
                            title="Clic para ver proyectos"
                          >
                            <div className="flex items-center justify-between">
                              <span className={`font-semibold ${getEjecucionColor(proceso.porcentaje_ejecucion)}`}>
                                {proceso.porcentaje_ejecucion.toFixed(2)}%
                              </span>
                              <FolderKanban className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <Progress 
                              value={Math.min(proceso.porcentaje_ejecucion, 100)} 
                              className="h-2"
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline">
                            {proceso.porcentaje_proyectado.toFixed(2)}%
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant={getPendienteBadgeVariant(pendiente)}>
                            {pendiente.toFixed(2)}%
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog de Proyectos */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderKanban className="h-5 w-5" />
              Proyectos del Proceso
            </DialogTitle>
            <DialogDescription>
              {selectedProceso && (
                <div className="space-y-1 mt-2">
                  <div className="text-base font-semibold text-foreground">{selectedProceso.proceso_nombre}</div>
                  <div className="flex items-center gap-4 text-sm">
                    <span><strong>Eje:</strong> {selectedProceso.eje}</span>
                    <span><strong>Macroproceso:</strong> {selectedProceso.macroproceso}</span>
                    <span><strong>Ejecución del Proceso:</strong> <span className={getEjecucionColor(selectedProceso.porcentaje_ejecucion)}>{selectedProceso.porcentaje_ejecucion.toFixed(2)}%</span></span>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">
                    💡 Haz clic sobre el <strong>Porcentaje de Ejecución</strong> de un proyecto para desglosar sus estrategias.
                  </p>
                </div>
              )}
            </DialogDescription>
          </DialogHeader>
          
          <div className="mt-4">
            {loadingProyectos ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : proyectos.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <FolderKanban className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="font-semibold">No hay proyectos registrados</p>
                <p className="text-sm mt-2">
                  Este proceso no tiene proyectos para el año {año}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[300px]">Proyecto</TableHead>
                      <TableHead className="text-center min-w-[120px]">Ponderación</TableHead>
                      <TableHead className="text-center min-w-[220px]">Porcentaje de Ejecución</TableHead>
                      <TableHead className="text-center min-w-[120px]">Proyectado</TableHead>
                      <TableHead className="text-center min-w-[120px]">Pendiente</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {proyectos.map((proyecto) => {
                      const pendiente = calcularPendiente(proyecto.porcentaje_ejecucion, proyecto.porcentaje_proyectado);
                      const isExpanded = !!expandedProyectos[proyecto.proyecto_id];
                      const estrategias = estrategiasPorProyecto[proyecto.proyecto_id] || [];
                      const isLoadingEst = !!loadingEstrategias[proyecto.proyecto_id];
                      
                      return (
                        <Fragment key={proyecto.proyecto_id}>
                          <TableRow className={isExpanded ? "bg-muted/30 border-b-0" : undefined}>
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground shrink-0"
                                  onClick={() => handleToggleProyectoEstrategias(proyecto.proyecto_id)}
                                  title={isExpanded ? "Ocultar estrategias" : "Ver estrategias"}
                                >
                                  {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                </Button>
                                <span 
                                  className="cursor-pointer hover:text-primary transition-colors"
                                  onClick={() => handleToggleProyectoEstrategias(proyecto.proyecto_id)}
                                >
                                  {proyecto.proyecto_nombre}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant="secondary">
                                {proyecto.ponderacion.toFixed(0)}%
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <div 
                                className="space-y-2 cursor-pointer p-2 rounded-md hover:bg-muted/80 transition-all border border-transparent hover:border-border/60 group"
                                onClick={() => handleToggleProyectoEstrategias(proyecto.proyecto_id)}
                                title={isExpanded ? "Clic para ocultar desglose de estrategias" : "Clic para desglosar el porcentaje de ejecución de las estrategias"}
                              >
                                <div className="flex items-center justify-between">
                                  <span className={`font-semibold ${getEjecucionColor(proyecto.porcentaje_ejecucion)} group-hover:underline`}>
                                    {proyecto.porcentaje_ejecucion.toFixed(2)}%
                                  </span>
                                  <div className="flex items-center gap-1 text-xs text-muted-foreground group-hover:text-primary transition-colors">
                                    <span className="font-medium text-[11px]">{isExpanded ? 'Ocultar' : 'Estrategias'}</span>
                                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                  </div>
                                </div>
                                <Progress 
                                  value={Math.min(proyecto.porcentaje_ejecucion, 100)} 
                                  className="h-2"
                                />
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant="outline">
                                {proyecto.porcentaje_proyectado.toFixed(2)}%
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant={getPendienteBadgeVariant(pendiente)}>
                                {pendiente.toFixed(2)}%
                              </Badge>
                            </TableCell>
                          </TableRow>

                          {/* Desglose interactivo de estrategias */}
                          {isExpanded && (
                            <TableRow className="bg-muted/15 hover:bg-muted/20 border-t-0">
                              <TableCell colSpan={5} className="p-3 md:p-4">
                                <div className="rounded-lg border bg-card p-4 shadow-sm space-y-3">
                                  <div className="flex items-center justify-between border-b pb-2">
                                    <div className="flex items-center gap-2">
                                      <Layers className="h-4 w-4 text-primary" />
                                      <span className="font-semibold text-sm text-foreground">
                                        Estrategias que componen el proyecto
                                      </span>
                                      {!isLoadingEst && (
                                        <Badge variant="outline" className="text-xs">
                                          {estrategias.length} {estrategias.length === 1 ? 'estrategia' : 'estrategias'}
                                        </Badge>
                                      )}
                                    </div>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-xs text-muted-foreground hover:text-foreground"
                                      onClick={() => handleToggleProyectoEstrategias(proyecto.proyecto_id)}
                                    >
                                      Cerrar desglose
                                    </Button>
                                  </div>

                                  {isLoadingEst ? (
                                    <div className="space-y-2 py-3">
                                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                                        <span>Calculando ejecución de las estrategias...</span>
                                      </div>
                                      <Skeleton className="h-9 w-full" />
                                      <Skeleton className="h-9 w-full" />
                                    </div>
                                  ) : estrategias.length === 0 ? (
                                    <div className="py-4 text-center text-xs text-muted-foreground">
                                      No se encontraron estrategias registradas para este proyecto en el año {año}.
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto rounded-md border bg-background">
                                      <Table className="text-xs">
                                        <TableHeader className="bg-muted/50">
                                          <TableRow>
                                            <TableHead className="min-w-[220px]">Estrategia</TableHead>
                                            <TableHead className="text-center min-w-[100px]">Ponderación</TableHead>
                                            <TableHead className="text-center min-w-[180px]">Porcentaje de Ejecución</TableHead>
                                            <TableHead className="text-center min-w-[100px]">Proyectado</TableHead>
                                            <TableHead className="text-center min-w-[100px]">Pendiente</TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {estrategias.map((est) => {
                                            const estPendiente = calcularPendiente(est.porcentaje_ejecucion, est.porcentaje_proyectado);
                                            return (
                                              <TableRow key={est.estrategia_id} className="hover:bg-muted/40">
                                                <TableCell className="font-medium">
                                                  <div>
                                                    <div className="text-foreground font-medium">{est.estrategia_nombre}</div>
                                                    {est.resultado_esperado && (
                                                      <div className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                                                        <span className="font-medium text-foreground/80">Resultado:</span> {est.resultado_esperado}
                                                      </div>
                                                    )}
                                                  </div>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                  <Badge variant="secondary" className="text-xs font-normal">
                                                    {est.ponderacion.toFixed(0)}%
                                                  </Badge>
                                                </TableCell>
                                                <TableCell>
                                                  <div className="space-y-1.5 px-2">
                                                    <div className="flex items-center justify-between">
                                                      <span className={`font-semibold ${getEjecucionColor(est.porcentaje_ejecucion)}`}>
                                                        {est.porcentaje_ejecucion.toFixed(2)}%
                                                      </span>
                                                    </div>
                                                    <Progress
                                                      value={Math.min(est.porcentaje_ejecucion, 100)}
                                                      className="h-1.5"
                                                    />
                                                  </div>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                  <Badge variant="outline" className="text-xs font-normal">
                                                    {est.porcentaje_proyectado.toFixed(2)}%
                                                  </Badge>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                  <Badge variant={getPendienteBadgeVariant(estPendiente)} className="text-xs font-normal">
                                                    {estPendiente.toFixed(2)}%
                                                  </Badge>
                                                </TableCell>
                                              </TableRow>
                                            );
                                          })}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Info Card */}
      <Card>
        <CardHeader>
          <CardTitle>ℹ️ Información del Reporte</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <strong>Filtros disponibles:</strong>
            <p className="text-muted-foreground">Puedes filtrar los procesos por año, mes y eje estratégico para analizar el avance en períodos específicos</p>
          </div>
          <div>
            <strong>Porcentaje Proyectado:</strong>
            <p className="text-muted-foreground">Indica el avance esperado al mes seleccionado, según los meses programados en cada tarea. Por ejemplo, una tarea programada en marzo, junio, septiembre y diciembre debe ir en 50% al cierre de junio (2 de 4 meses). Las actividades, estrategias, proyectos y procesos usan las mismas ponderaciones que la ejecución</p>
          </div>
          <div>
            <strong>Indicador Pendiente:</strong>
            <p className="text-muted-foreground">
              Muestra la diferencia entre el proyectado y la ejecución real (Proyectado - Ejecutado). Los colores indican el estado: 
              <span className="font-medium text-destructive"> Rojo:</span> Atrasado más del 5% • 
              <span className="font-medium text-warning"> Amarillo:</span> Dentro del rango aceptable (±5%) • 
              <span className="font-medium text-success"> Verde:</span> Adelantado más del 5%
            </p>
          </div>
          <div>
            <strong>Exportación de datos:</strong>
            <p className="text-muted-foreground">Puedes exportar el reporte en formato CSV para análisis en Excel, o en formato PDF optimizado para impresión con el escudo y colores institucionales de COTECNOVA</p>
          </div>
          <div>
            <strong>Estadísticas generales:</strong>
            <p className="text-muted-foreground">En la parte superior se muestran indicadores clave: total de procesos, porcentaje promedio de ejecución, procesos completados y procesos en riesgo</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
