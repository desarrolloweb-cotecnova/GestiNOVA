import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import MultiSelect from '@/components/ui/multi-select';
import RegistroAvanceDialog from './RegistroAvanceDialog';
import { Plus, Edit, Trash2, ClipboardCheck, Eye, Lock, Unlock } from 'lucide-react';
import { formatDate, toDateInputValue } from '@/lib/dateUtils';
import { useToast } from '@/hooks/use-toast';
import type { Profile } from '@/types/types';
import * as api from '@/db/api';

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
  bloqueada?: boolean;
  created_at: string;
  responsables?: Profile[];
  ejecucion?: number;
}

interface TareasTableProps {
  /** false: solo consulta (sin crear/editar/eliminar tareas). */
  canEdit?: boolean;
  actividadId: string;
  tareas: TareaPlaneacion[];
  usuarios: Profile[];
  onCrear: (tarea: Omit<TareaPlaneacion, 'id' | 'created_at' | 'responsables' | 'ejecucion' | 'bloqueada'>) => Promise<void>;
  onActualizar: (id: string, tarea: Omit<TareaPlaneacion, 'id' | 'created_at' | 'responsables' | 'ejecucion' | 'bloqueada'>) => Promise<void>;
  onEliminar: (id: string) => Promise<void>;
  onReload: () => Promise<void>;
  // Context for navigation to Seguimiento
  periodoId?: string;
  proceso?: string;
  proyectoId?: string;
  estrategiaId?: string;
  año?: number;
  // Hierarchical numbering
  proyectoIndex?: number;
  estrategiaIndex?: number;
  actividadIndex?: number;
}

export default function TareasTable({
  canEdit = true,
  actividadId,
  tareas,
  usuarios,
  onCrear,
  onActualizar,
  onEliminar,
  onReload,
  periodoId,
  proceso,
  proyectoId,
  estrategiaId,
  año,
  proyectoIndex = 1,
  estrategiaIndex = 1,
  actividadIndex = 1,
}: TareasTableProps) {
  const { profile, isFullAccess } = useAuth();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [registroAvanceOpen, setRegistroAvanceOpen] = useState(false);
  const [selectedTarea, setSelectedTarea] = useState<TareaPlaneacion | null>(null);
  const [tareaForm, setTareaForm] = useState({
    id: '',
    descripcion: '',
    objetivo: '',
    meta: '',
    responsables_ids: [] as string[],
    recursos: '',
    fecha_inicio: '',
    fecha_fin: '',
  });

  const handleOpenDialog = (tarea?: TareaPlaneacion) => {
    if (tarea) {
      setTareaForm({
        id: tarea.id,
        descripcion: tarea.descripcion,
        objetivo: tarea.objetivo,
        meta: tarea.meta,
        responsables_ids: tarea.responsables_ids,
        recursos: tarea.recursos,
        fecha_inicio: tarea.fecha_inicio,
        fecha_fin: tarea.fecha_fin,
      });
    } else {
      setTareaForm({
        id: '',
        descripcion: '',
        objetivo: '',
        meta: '',
        responsables_ids: [],
        recursos: '',
        fecha_inicio: '',
        fecha_fin: '',
      });
    }
    setDialogOpen(true);
  };

  const handleOpenViewDialog = (tarea: TareaPlaneacion) => {
    setSelectedTarea(tarea);
    setViewDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!tareaForm.descripcion.trim()) {
      toast({ title: 'Error', description: 'Escriba la descripción de la tarea', variant: 'destructive' });
      return;
    }
    if (tareaForm.responsables_ids.length === 0) {
      toast({ title: 'Error', description: 'Seleccione al menos un responsable', variant: 'destructive' });
      return;
    }
    if (!tareaForm.fecha_inicio || !tareaForm.fecha_fin || tareaForm.fecha_fin < tareaForm.fecha_inicio) {
      toast({ title: 'Error', description: 'Revise las fechas: la fecha final no puede ser anterior a la inicial', variant: 'destructive' });
      return;
    }
    const tareaData = {
      actividad_id: actividadId,
      descripcion: tareaForm.descripcion,
      objetivo: tareaForm.objetivo,
      meta: tareaForm.meta,
      responsables_ids: tareaForm.responsables_ids,
      recursos: tareaForm.recursos,
      fecha_inicio: tareaForm.fecha_inicio,
      fecha_fin: tareaForm.fecha_fin,
    };

    if (tareaForm.id) {
      await onActualizar(tareaForm.id, tareaData);
    } else {
      await onCrear(tareaData);
    }
    setDialogOpen(false);
  };

  const handleToggleBloqueo = async (tarea: TareaPlaneacion) => {
    try {
      await api.toggleTareaBloqueo(tarea.id, !tarea.bloqueada);
      toast({
        title: 'Éxito',
        description: `Tarea ${tarea.bloqueada ? 'desbloqueada' : 'bloqueada'} correctamente`,
      });
      await onReload();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo cambiar el estado de bloqueo',
        variant: 'destructive',
      });
    }
  };

  const getConsecutivo = (index: number) => {
    return `${proyectoIndex}.${estrategiaIndex}.${actividadIndex}.${index + 1}`;
  };

  const isRector = isFullAccess;
  const canEditOrDelete = (tarea: TareaPlaneacion) => canEdit && (!tarea.bloqueada || isRector);
  // Registrar avances: quien gestiona las tareas o los responsables de la tarea.
  const canRegistrarAvance = (tarea: TareaPlaneacion) =>
    canEdit || (!!profile && tarea.responsables_ids.includes(profile.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h6 className="font-semibold text-sm">Tareas</h6>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" disabled={!canEdit} onClick={() => handleOpenDialog()}>
              <Plus className="mr-2 h-3 w-3" />
              Nueva Tarea
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{tareaForm.id ? 'Editar' : 'Crear'} Tarea</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="tarea-descripcion">Tarea (Descripción)</Label>
                <Textarea
                  id="tarea-descripcion"
                  value={tareaForm.descripcion}
                  onChange={(e) =>
                    setTareaForm({ ...tareaForm, descripcion: e.target.value })
                  }
                  rows={2}
                />
              </div>
              <div>
                <Label htmlFor="tarea-objetivo">Objetivo</Label>
                <Textarea
                  id="tarea-objetivo"
                  value={tareaForm.objetivo}
                  onChange={(e) =>
                    setTareaForm({ ...tareaForm, objetivo: e.target.value })
                  }
                  rows={2}
                />
              </div>
              <div>
                <Label htmlFor="tarea-meta">Meta</Label>
                <Input
                  id="tarea-meta"
                  value={tareaForm.meta}
                  onChange={(e) =>
                    setTareaForm({ ...tareaForm, meta: e.target.value })
                  }
                />
              </div>
              <div>
                <Label>Responsables</Label>
                <MultiSelect
                  options={usuarios.map((u) => ({
                    value: u.id as string,
                    label: `${u.nombre_completo} - ${u.cargo || 'Sin cargo'}`,
                  }))}
                  value={tareaForm.responsables_ids}
                  onChange={(values) =>
                    setTareaForm({ ...tareaForm, responsables_ids: values })
                  }
                />
              </div>
              <div>
                <Label htmlFor="tarea-recursos">Recursos</Label>
                <Textarea
                  id="tarea-recursos"
                  value={tareaForm.recursos}
                  onChange={(e) =>
                    setTareaForm({ ...tareaForm, recursos: e.target.value })
                  }
                  rows={2}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="tarea-fecha-inicio">Fecha Inicio</Label>
                  <Input
                    id="tarea-fecha-inicio"
                    type="date"
                    value={toDateInputValue(tareaForm.fecha_inicio)}
                    onChange={(e) =>
                      setTareaForm({ ...tareaForm, fecha_inicio: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="tarea-fecha-fin">Fecha Final</Label>
                  <Input
                    id="tarea-fecha-fin"
                    type="date"
                    value={toDateInputValue(tareaForm.fecha_fin)}
                    onChange={(e) =>
                      setTareaForm({ ...tareaForm, fecha_fin: e.target.value })
                    }
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSubmit}>
                {tareaForm.id ? 'Actualizar' : 'Crear'} Tarea
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* View Dialog */}
      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalles de la Tarea</DialogTitle>
          </DialogHeader>
          {selectedTarea && (
            <div className="space-y-4">
              <div>
                <Label className="font-semibold">ID</Label>
                <p className="text-sm mt-1">{getConsecutivo(tareas.indexOf(selectedTarea))}</p>
              </div>
              <div>
                <Label className="font-semibold">Tarea (Descripción)</Label>
                <p className="text-sm mt-1">{selectedTarea.descripcion}</p>
              </div>
              <div>
                <Label className="font-semibold">Objetivo</Label>
                <p className="text-sm mt-1">{selectedTarea.objetivo}</p>
              </div>
              <div>
                <Label className="font-semibold">Meta</Label>
                <p className="text-sm mt-1">{selectedTarea.meta}</p>
              </div>
              <div>
                <Label className="font-semibold">Responsables</Label>
                {selectedTarea.responsables && selectedTarea.responsables.length > 0 ? (
                  <div className="space-y-2 mt-1">
                    {selectedTarea.responsables.map((resp) => (
                      <div key={resp.id as string} className="text-sm">
                        <div className="font-medium">{resp.nombre_completo as string}</div>
                        <div className="text-muted-foreground">{resp.cargo as string}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground mt-1">Sin responsables</p>
                )}
              </div>
              <div>
                <Label className="font-semibold">Recursos</Label>
                <p className="text-sm mt-1">{selectedTarea.recursos}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="font-semibold">Fecha Inicio</Label>
                  <p className="text-sm mt-1">
                    {formatDate(selectedTarea.fecha_inicio)}
                  </p>
                </div>
                <div>
                  <Label className="font-semibold">Fecha Final</Label>
                  <p className="text-sm mt-1">
                    {formatDate(selectedTarea.fecha_fin)}
                  </p>
                </div>
              </div>
              <div>
                <Label className="font-semibold">Ejecución</Label>
                <p className="text-sm mt-1">
                  <Badge variant="default">{selectedTarea.ejecucion?.toFixed(1) || '0.0'}%</Badge>
                </p>
              </div>
              <div>
                <Label className="font-semibold">Estado</Label>
                <p className="text-sm mt-1">
                  {selectedTarea.bloqueada ? (
                    <Badge variant="destructive">Bloqueada</Badge>
                  ) : (
                    <Badge variant="secondary">Editable</Badge>
                  )}
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            {selectedTarea && canEditOrDelete(selectedTarea) && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setViewDialogOpen(false);
                    handleOpenDialog(selectedTarea);
                  }}
                >
                  <Edit className="mr-2 h-4 w-4" />
                  Editar
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    setViewDialogOpen(false);
                    await onEliminar(selectedTarea.id);
                  }}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Eliminar
                </Button>
              </>
            )}
            <Button variant="secondary" onClick={() => setViewDialogOpen(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {tareas.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">
          No hay tareas definidas para esta actividad
        </p>
      ) : (
        <div className="border rounded-md overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">ID</TableHead>
                <TableHead className="min-w-[250px]">Tarea</TableHead>
                <TableHead className="w-[110px]">Fecha Inicio</TableHead>
                <TableHead className="w-[110px]">Fecha Final</TableHead>
                <TableHead className="w-[100px]">Ejecución</TableHead>
                <TableHead className="w-[180px]">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tareas.map((tarea, index) => (
                <TableRow key={tarea.id}>
                  <TableCell className="font-medium">{getConsecutivo(index)}</TableCell>
                  <TableCell className="text-sm">{tarea.descripcion}</TableCell>
                  <TableCell className="text-sm">
                    {formatDate(tarea.fecha_inicio)}
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatDate(tarea.fecha_fin)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="default" className="text-xs">
                      {tarea.ejecucion?.toFixed(1) || '0.0'}%
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenViewDialog(tarea)}
                        title="Visualizar"
                      >
                        <Eye className="h-3 w-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!canRegistrarAvance(tarea)}
                        onClick={() => {
                          setSelectedTarea(tarea);
                          setRegistroAvanceOpen(true);
                        }}
                        title="Registrar Avance"
                      >
                        <ClipboardCheck className="h-3 w-3" />
                      </Button>
                      {isRector && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleToggleBloqueo(tarea)}
                          title={tarea.bloqueada ? 'Desbloquear' : 'Bloquear'}
                        >
                          {tarea.bloqueada ? (
                            <Unlock className="h-3 w-3 text-green-600" />
                          ) : (
                            <Lock className="h-3 w-3 text-orange-600" />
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

      {/* Dialog de Registro de Avance */}
      {selectedTarea && (
        <RegistroAvanceDialog
          open={registroAvanceOpen}
          onOpenChange={(open) => {
            setRegistroAvanceOpen(open);
            if (!open) {
              setSelectedTarea(null);
              onReload(); // Recargar tareas para actualizar el porcentaje de ejecución
            }
          }}
          tareaId={selectedTarea.id}
          periodoId={periodoId}
        />
      )}
    </div>
  );
}
