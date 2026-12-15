import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Plus, Edit, Trash2, ExternalLink, AlertCircle } from 'lucide-react';
import { formatDate, toDateInputValue } from '@/lib/dateUtils';
import { useToast } from '@/hooks/use-toast';
import * as api from '@/db/api';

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

interface TareaInfo {
  id: string;
  descripcion: string;
  objetivo: string;
  meta: string;
  recursos: string;
  fecha_inicio: string;
  fecha_fin: string;
  responsables?: any[];
  bloqueada?: boolean;
}

interface RegistroAvanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tareaId: string;
  periodoId?: string;
}

export default function RegistroAvanceDialog({
  open,
  onOpenChange,
  tareaId,
  periodoId,
}: RegistroAvanceDialogProps) {
  const { toast } = useToast();
  
  const [año, setAño] = useState<number>(new Date().getFullYear());
  const [tareaInfo, setTareaInfo] = useState<TareaInfo | null>(null);
  const [seguimientos, setSeguimientos] = useState<SeguimientoWithCumulative[]>([]);
  const [loading, setLoading] = useState(true);
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  
  const [formData, setFormData] = useState({
    id: '',
    fecha_avance: '',
    descripcion_avance: '',
    medicion_avance: 0,
    soporte_avance: '',
    alertas: '',
  });

  useEffect(() => {
    if (open && tareaId) {
      loadData();
    }
  }, [open, tareaId, periodoId]);

  const loadData = async () => {
    try {
      setLoading(true);
      
      // Cargar información de la tarea
      const tarea = await api.getTareaById(tareaId);
      setTareaInfo(tarea);
      
      // Año del plan. Se usa en esta misma carga: si solo se guardara en el
      // estado, la consulta saldría antes con el año anterior.
      const añoPlan = periodoId ? (await api.getPeriodoById(periodoId)).año : año;
      setAño(añoPlan);
      
      // Cargar seguimientos
      const allSeguimientos = await api.getSeguimientoByTarea(tareaId, añoPlan);
      
      // Ordenar por fecha (más antiguo primero)
      const sortedSeguimientos = allSeguimientos.sort((a: SeguimientoTarea, b: SeguimientoTarea) => 
        new Date(a.fecha_avance).getTime() - new Date(b.fecha_avance).getTime()
      );
      
      // Calcular porcentaje acumulado
      let acumulado = 0;
      const seguimientosWithCumulative: SeguimientoWithCumulative[] = sortedSeguimientos.map((seg: SeguimientoTarea) => {
        acumulado += seg.medicion_avance;
        return { ...seg, acumulado };
      });
      
      setSeguimientos(seguimientosWithCumulative);
    } catch (error: any) {
      console.error('Error loading data:', error);
      toast({
        title: 'Error',
        description: error.message || 'No se pudo cargar la información',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenFormDialog = (seguimiento?: SeguimientoWithCumulative) => {
    if (seguimiento) {
      setFormData({
        id: seguimiento.id,
        fecha_avance: seguimiento.fecha_avance,
        descripcion_avance: seguimiento.descripcion_avance,
        medicion_avance: seguimiento.medicion_avance,
        soporte_avance: seguimiento.soporte_avance || '',
        alertas: seguimiento.alertas || '',
      });
    } else {
      setFormData({
        id: '',
        fecha_avance: '',
        descripcion_avance: '',
        medicion_avance: 0,
        soporte_avance: '',
        alertas: '',
      });
    }
    setFormDialogOpen(true);
  };



  const handleSubmit = async () => {
    try {
      if (!formData.fecha_avance || !formData.descripcion_avance || formData.medicion_avance <= 0) {
        toast({
          title: 'Error',
          description: 'Complete todos los campos requeridos',
          variant: 'destructive',
        });
        return;
      }

      if (formData.medicion_avance > 100) {
        toast({ title: 'Error', description: 'La medición no puede superar 100 %', variant: 'destructive' });
        return;
      }
      // El acumulado de la tarea no puede pasar de 100 %
      const otros = seguimientos
        .filter((seg) => seg.id !== formData.id)
        .reduce((sum, seg) => sum + Number(seg.medicion_avance), 0);
      if (otros + Number(formData.medicion_avance) > 100.0001) {
        toast({
          title: 'Error',
          description: `Con este avance la tarea superaría el 100 % (ya acumula ${otros.toFixed(1)} %).`,
          variant: 'destructive',
        });
        return;
      }

      // Mes según el texto de la fecha (sin new Date(): ver api.periodoDeFecha)
      const { mes } = api.periodoDeFecha(formData.fecha_avance);

      if (formData.id) {
        // Actualizar
        await api.updateSeguimientoTarea(formData.id, {
          mes: mes,
          fecha_avance: formData.fecha_avance,
          descripcion_avance: formData.descripcion_avance,
          medicion_avance: formData.medicion_avance,
          soporte_avance: formData.soporte_avance || undefined,
          alertas: formData.alertas || undefined,
        });
      } else {
        // Crear
        await api.createSeguimientoTarea({
          tarea_id: tareaId,
          mes: mes,
          año: año,
          fecha_avance: formData.fecha_avance,
          descripcion_avance: formData.descripcion_avance,
          medicion_avance: formData.medicion_avance,
          soporte_avance: formData.soporte_avance || undefined,
          alertas: formData.alertas || undefined,
        });
      }

      toast({
        title: 'Éxito',
        description: `Avance ${formData.id ? 'actualizado' : 'registrado'} correctamente`,
      });

      setFormDialogOpen(false);
      await loadData();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo guardar el avance',
        variant: 'destructive',
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este registro de avance?')) return;

    try {
      await api.deleteSeguimientoTarea(id);
      toast({
        title: 'Éxito',
        description: 'Avance eliminado correctamente',
      });
      await loadData();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo eliminar el avance',
        variant: 'destructive',
      });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registro de Avance de Tarea</DialogTitle>
          </DialogHeader>

          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-32 w-full bg-muted" />
              <Skeleton className="h-64 w-full bg-muted" />
            </div>
          ) : !tareaInfo ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>No se encontró la información de la tarea</AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-6">
              {/* Información de la Tarea */}
              <div className="border rounded-lg p-4 bg-muted/30">
                <h3 className="font-semibold text-lg mb-3">Información de la Tarea</h3>
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="font-semibold">Descripción:</span> {tareaInfo.descripcion}
                  </div>
                  <div>
                    <span className="font-semibold">Objetivo:</span> {tareaInfo.objetivo}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="font-semibold">Meta:</span> {tareaInfo.meta}
                    </div>
                    <div>
                      <span className="font-semibold">Recursos:</span> {tareaInfo.recursos}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="font-semibold">Fecha Inicio:</span>{' '}
                      {formatDate(tareaInfo.fecha_inicio)}
                    </div>
                    <div>
                      <span className="font-semibold">Fecha Fin:</span>{' '}
                      {formatDate(tareaInfo.fecha_fin)}
                    </div>
                  </div>
                  {tareaInfo.responsables && tareaInfo.responsables.length > 0 && (
                    <div>
                      <span className="font-semibold">Responsables:</span>{' '}
                      <div className="flex flex-wrap gap-1 mt-1">
                        {tareaInfo.responsables.map((resp: any) => (
                          <Badge key={resp.id} variant="secondary" className="text-xs">
                            {resp.nombre_completo}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {tareaInfo.bloqueada && (
                    <Alert variant="destructive" className="mt-2">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription className="text-xs">
                        Esta tarea está bloqueada. No se pueden registrar nuevos avances hasta que sea desbloqueada por el Rector.
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              </div>

              {/* Tabla de Seguimientos */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-lg">Registros de Avance - Año {año}</h3>
                  <Button 
                    size="sm" 
                    onClick={() => handleOpenFormDialog()} 
                    disabled={tareaInfo.bloqueada}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Registrar Avance
                  </Button>
                </div>

                {seguimientos.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground border rounded-lg">
                    <p className="font-semibold">No hay avances registrados</p>
                    <p className="text-sm mt-2">
                      Comience registrando el primer avance de esta tarea
                    </p>
                  </div>
                ) : (
                  <div className="border rounded-md overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[50px]">#</TableHead>
                          <TableHead className="w-[100px]">Fecha</TableHead>
                          <TableHead className="min-w-[200px]">Descripción</TableHead>
                          <TableHead className="w-[80px] text-center">Med.</TableHead>
                          <TableHead className="w-[80px] text-center">Acum.</TableHead>
                          <TableHead className="w-[100px]">Soporte</TableHead>
                          <TableHead className="min-w-[120px]">Alertas</TableHead>
                          <TableHead className="w-[100px] text-center">Acciones</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {seguimientos.map((seg, index) => (
                          <TableRow key={seg.id}>
                            <TableCell className="font-medium text-sm">{index + 1}</TableCell>
                            <TableCell className="text-sm">
                              {formatDate(seg.fecha_avance)}
                            </TableCell>
                            <TableCell className="text-sm">{seg.descripcion_avance}</TableCell>
                            <TableCell className="text-center">
                              <Badge variant="secondary" className="text-xs">
                                {seg.medicion_avance.toFixed(1)}%
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant="default" className="text-xs">
                                {seg.acumulado.toFixed(1)}%
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {seg.soporte_avance ? (
                                <a
                                  href={seg.soporte_avance}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary hover:underline flex items-center gap-1 text-xs"
                                >
                                  Ver
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <span className="text-muted-foreground text-xs">-</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {seg.alertas || '-'}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1 justify-center">
                                {!tareaInfo.bloqueada && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleOpenFormDialog(seg)}
                                      title="Editar"
                                    >
                                      <Edit className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleDelete(seg.id)}
                                      title="Eliminar"
                                    >
                                      <Trash2 className="h-3 w-3 text-destructive" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog de Formulario de Registro/Edición */}
      <Dialog open={formDialogOpen} onOpenChange={setFormDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{formData.id ? 'Editar' : 'Registrar'} Avance</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="fecha_avance">Fecha de Avance *</Label>
              <Input
                id="fecha_avance"
                type="date"
                value={toDateInputValue(formData.fecha_avance)}
                onChange={(e) => setFormData({ ...formData, fecha_avance: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="descripcion_avance">Descripción del Avance *</Label>
              <Textarea
                id="descripcion_avance"
                value={formData.descripcion_avance}
                onChange={(e) => setFormData({ ...formData, descripcion_avance: e.target.value })}
                rows={3}
                placeholder="Describa el avance realizado..."
              />
            </div>
            <div>
              <Label htmlFor="medicion_avance">Medición del Avance (%) *</Label>
              <Input
                id="medicion_avance"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={formData.medicion_avance}
                onChange={(e) => setFormData({ ...formData, medicion_avance: parseFloat(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="soporte_avance">Soporte del Avance (URL)</Label>
              <Input
                id="soporte_avance"
                type="url"
                value={formData.soporte_avance}
                onChange={(e) => setFormData({ ...formData, soporte_avance: e.target.value })}
                placeholder="https://ejemplo.com/documento"
              />
            </div>
            <div>
              <Label htmlFor="alertas">Alertas</Label>
              <Textarea
                id="alertas"
                value={formData.alertas}
                onChange={(e) => setFormData({ ...formData, alertas: e.target.value })}
                rows={2}
                placeholder="Registre cualquier alerta o situación relevante..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit}>
              {formData.id ? 'Actualizar' : 'Registrar'} Avance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
