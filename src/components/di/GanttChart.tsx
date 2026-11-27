import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate, parseDateOnly } from '@/lib/dateUtils';

interface TareaGantt {
  id: string;
  descripcion: string;
  fecha_inicio: string;
  fecha_fin: string;
  ejecucion: number;
  proyecto_nombre?: string;
  proceso_nombre?: string;
}

interface GanttChartProps {
  tareas: TareaGantt[];
  onTaskClick?: (tareaId: string) => void;
}

export default function GanttChart({ tareas, onTaskClick }: GanttChartProps) {
  // Calcular rango de fechas
  const { minDate, maxDate, totalDays } = useMemo(() => {
    if (tareas.length === 0) {
      return { minDate: new Date(), maxDate: new Date(), totalDays: 0 };
    }

    const fechas = tareas.flatMap((t) => [
      parseDateOnly(t.fecha_inicio),
      parseDateOnly(t.fecha_fin),
    ]);

    const min = new Date(Math.min(...fechas.map((f) => f.getTime())));
    const max = new Date(Math.max(...fechas.map((f) => f.getTime())));

    // Agregar margen de 7 días antes y después
    min.setDate(min.getDate() - 7);
    max.setDate(max.getDate() + 7);

    const days = Math.ceil((max.getTime() - min.getTime()) / (1000 * 60 * 60 * 24));

    return { minDate: min, maxDate: max, totalDays: days };
  }, [tareas]);

  // Generar meses para el header
  const meses = useMemo(() => {
    const mesesArray: { nombre: string; dias: number }[] = [];
    const current = new Date(minDate);
    const end = new Date(maxDate);

    while (current <= end) {
      const mesInicio = new Date(current);
      const mesFin = new Date(current.getFullYear(), current.getMonth() + 1, 0);
      const ultimoDia = mesFin > end ? end : mesFin;

      const dias = Math.ceil(
        (ultimoDia.getTime() - mesInicio.getTime()) / (1000 * 60 * 60 * 24)
      ) + 1;

      mesesArray.push({
        nombre: mesInicio.toLocaleDateString('es-ES', {
          month: 'short',
          year: 'numeric',
        }),
        dias,
      });

      current.setMonth(current.getMonth() + 1);
      current.setDate(1);
    }

    return mesesArray;
  }, [minDate, maxDate]);

  // Calcular posición y ancho de cada tarea
  const calcularPosicion = (fechaInicio: string, fechaFin: string) => {
    const inicio = parseDateOnly(fechaInicio);
    const fin = parseDateOnly(fechaFin);

    const diasDesdeInicio = Math.ceil(
      (inicio.getTime() - minDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const duracion = Math.ceil(
      (fin.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24)
    ) + 1;

    const left = (diasDesdeInicio / totalDays) * 100;
    const width = (duracion / totalDays) * 100;

    return { left: `${left}%`, width: `${width}%` };
  };

  // Obtener color según ejecución
  const getColorByEjecucion = (ejecucion: number) => {
    if (ejecucion >= 100) return 'bg-green-600';
    if (ejecucion >= 75) return 'bg-blue-600';
    if (ejecucion >= 50) return 'bg-yellow-600';
    if (ejecucion >= 25) return 'bg-orange-600';
    return 'bg-red-600';
  };

  if (tareas.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No hay tareas para mostrar en el diagrama de Gantt
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Leyenda */}
      <div className="flex flex-wrap gap-4 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-green-600 rounded"></div>
          <span>100% Completado</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-blue-600 rounded"></div>
          <span>75-99%</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-yellow-600 rounded"></div>
          <span>50-74%</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-orange-600 rounded"></div>
          <span>25-49%</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-red-600 rounded"></div>
          <span>0-24%</span>
        </div>
      </div>

      {/* Contenedor con scroll horizontal */}
      <div className="overflow-x-auto border rounded-lg">
        <div className="min-w-[800px]">
          {/* Header de meses */}
          <div className="flex border-b bg-muted">
            <div className="w-64 flex-shrink-0 p-2 font-semibold border-r">
              Tarea
            </div>
            <div className="flex-1 flex">
              {meses.map((mes, index) => (
                <div
                  key={index}
                  className="border-r last:border-r-0 p-2 text-center text-xs font-medium"
                  style={{ width: `${(mes.dias / totalDays) * 100}%` }}
                >
                  {mes.nombre}
                </div>
              ))}
            </div>
          </div>

          {/* Filas de tareas */}
          <div className="divide-y">
            {tareas.map((tarea) => {
              const posicion = calcularPosicion(tarea.fecha_inicio, tarea.fecha_fin);
              return (
                <div key={tarea.id} className="flex hover:bg-muted/50 transition-colors">
                  {/* Nombre de la tarea */}
                  <div className="w-64 flex-shrink-0 p-3 border-r">
                    <div className="text-sm font-medium truncate" title={tarea.descripcion}>
                      {tarea.descripcion}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-1">
                      {tarea.proyecto_nombre}
                    </div>
                    {tarea.proceso_nombre && (
                      <div className="text-xs text-muted-foreground truncate mt-1">
                        <Badge variant="secondary" className="text-xs">
                          {tarea.proceso_nombre}
                        </Badge>
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs">
                        {tarea.ejecucion.toFixed(0)}%
                      </Badge>
                    </div>
                  </div>

                  {/* Timeline */}
                  <div className="flex-1 relative p-3">
                    {/* Líneas de guía verticales (una por mes) */}
                    <div className="absolute inset-0 flex">
                      {meses.map((mes, index) => (
                        <div
                          key={index}
                          className="border-r border-border/30"
                          style={{ width: `${(mes.dias / totalDays) * 100}%` }}
                        ></div>
                      ))}
                    </div>

                    {/* Barra de la tarea */}
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 h-8 rounded ${getColorByEjecucion(
                        tarea.ejecucion
                      )} shadow-sm flex items-center justify-center text-white text-xs font-medium cursor-pointer hover:opacity-90 transition-opacity`}
                      style={{
                        left: posicion.left,
                        width: posicion.width,
                        minWidth: '40px',
                      }}
                      title={`${formatDate(tarea.fecha_inicio)} - ${formatDate(tarea.fecha_fin)} - Click para ver detalles`}
                      onClick={() => onTaskClick?.(tarea.id)}
                    >
                      <span className="truncate px-2">
                        {tarea.ejecucion.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Información adicional */}
      <div className="text-xs text-muted-foreground">
        <p>
          <span className="font-medium">Periodo:</span> {formatDate(minDate.toISOString())} -{' '}
          {formatDate(maxDate.toISOString())}
        </p>
        <p>
          <span className="font-medium">Total de tareas:</span> {tareas.length}
        </p>
      </div>
    </div>
  );
}
