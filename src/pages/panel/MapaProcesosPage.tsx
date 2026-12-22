import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';
import { textoMeses } from '@/lib/meses';
import { 
  getEjes, 
  getMacroprocesos, 
  getProcesos, 
  getUsersByProceso, 
  getPlanningByProceso,
  calcularEjecucionActividad,
  calcularEjecucionEstrategia,
  calcularEjecucionProyecto,
  calcularEjecucionProceso,
  calcularEjecucionTarea
} from '@/db/api';
import { Network, Building2, Users, ChevronRight, Info, ChevronDown, Target, Calendar, User, AlertCircle } from 'lucide-react';
import type { Profile } from '@/types/types';
import { ROLE_LABELS } from '@/types/types';

// Usuario mostrado en el mapa (vista perfiles_detalle)
type MapaProcesoUser = Profile;

export default function MapaProcesosPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  
  const [ejes, setEjes] = useState<string[]>([]);
  const [macroprocesos, setMacroprocesos] = useState<string[]>([]);
  const [procesos, setProcesos] = useState<string[]>([]);
  const [usuarios, setUsuarios] = useState<MapaProcesoUser[]>([]);
  const [planningData, setPlanningData] = useState<any[]>([]);

  const [selectedEje, setSelectedEje] = useState<string>('');
  const [selectedMacroproceso, setSelectedMacroproceso] = useState<string>('');
  const [selectedProceso, setSelectedProceso] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [loadingMacroprocesos, setLoadingMacroprocesos] = useState(false);
  const [loadingProcesos, setLoadingProcesos] = useState(false);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);
  const [loadingPlanning, setLoadingPlanning] = useState(false);
  
  const [openProyectos, setOpenProyectos] = useState<Record<string, boolean>>({});
  const [openEstrategias, setOpenEstrategias] = useState<Record<string, boolean>>({});
  const [openActividades, setOpenActividades] = useState<Record<string, boolean>>({});
  
  // Estados para ejecución en todos los niveles
  const [ejecucionesByPeriodo, setEjecucionesByPeriodo] = useState<Record<string, number>>({});
  const [ejecucionesByProyecto, setEjecucionesByProyecto] = useState<Record<string, number>>({});
  const [ejecucionesByEstrategia, setEjecucionesByEstrategia] = useState<Record<string, number>>({});
  const [ejecucionesByActividad, setEjecucionesByActividad] = useState<Record<string, number>>({});
  const [ejecucionesByTarea, setEjecucionesByTarea] = useState<Record<string, number>>({});

  // Cargar ejes iniciales
  useEffect(() => {
    const loadEjes = async () => {
      try {
        setLoading(true);
        const data = await getEjes();
        setEjes(data);
      } catch (error) {
        console.error('Error al cargar ejes:', error);
      } finally {
        setLoading(false);
      }
    };

    loadEjes();
  }, []);

  // Cargar macroprocesos cuando se selecciona un eje
  useEffect(() => {
    if (!selectedEje) {
      setMacroprocesos([]);
      setSelectedMacroproceso('');
      setProcesos([]);
      setSelectedProceso('');
      setUsuarios([]);
      return;
    }

    const loadMacroprocesos = async () => {
      try {
        setLoadingMacroprocesos(true);
        const data = await getMacroprocesos(selectedEje);
        setMacroprocesos(data);
        setSelectedMacroproceso('');
        setProcesos([]);
        setSelectedProceso('');
        setUsuarios([]);
      } catch (error) {
        console.error('Error al cargar macroprocesos:', error);
      } finally {
        setLoadingMacroprocesos(false);
      }
    };

    loadMacroprocesos();
  }, [selectedEje]);

  // Cargar procesos cuando se selecciona un macroproceso
  useEffect(() => {
    if (!selectedMacroproceso) {
      setProcesos([]);
      setSelectedProceso('');
      setUsuarios([]);
      return;
    }

    const loadProcesos = async () => {
      try {
        setLoadingProcesos(true);
        const data = await getProcesos(selectedEje, selectedMacroproceso);
        setProcesos(data);
        setSelectedProceso('');
        setUsuarios([]);
      } catch (error) {
        console.error('Error al cargar procesos:', error);
      } finally {
        setLoadingProcesos(false);
      }
    };

    loadProcesos();
  }, [selectedEje, selectedMacroproceso]);

  // Cargar usuarios cuando se selecciona un proceso
  useEffect(() => {
    if (!selectedProceso) {
      setUsuarios([]);
      return;
    }

    const loadUsuarios = async () => {
      try {
        setLoadingUsuarios(true);
        const data = await getUsersByProceso(selectedProceso);
        setUsuarios(data);
      } catch (error) {
        console.error('Error al cargar usuarios:', error);
      } finally {
        setLoadingUsuarios(false);
      }
    };

    const loadPlanning = async () => {
      try {
        setLoadingPlanning(true);
        const data = await getPlanningByProceso(selectedProceso);
        setPlanningData(data);
        
        // Cargar ejecuciones para todos los niveles
        for (const periodo of data) {
          // Ejecución del proceso (periodo)
          const ejecucionProceso = await calcularEjecucionProceso(periodo.id, periodo.año);
          setEjecucionesByPeriodo(prev => ({ ...prev, [periodo.id]: ejecucionProceso }));
          
          // Ejecución de proyectos
          for (const proyecto of periodo.proyectos || []) {
            const ejecucionProyecto = await calcularEjecucionProyecto(proyecto.id, periodo.año);
            setEjecucionesByProyecto(prev => ({ ...prev, [proyecto.id]: ejecucionProyecto }));
            
            // Ejecución de estrategias
            for (const estrategia of proyecto.estrategias || []) {
              const ejecucionEstrategia = await calcularEjecucionEstrategia(estrategia.id, periodo.año);
              setEjecucionesByEstrategia(prev => ({ ...prev, [estrategia.id]: ejecucionEstrategia }));
              
              // Ejecución de actividades
              for (const actividad of estrategia.actividades || []) {
                const ejecucionActividad = await calcularEjecucionActividad(actividad.id, periodo.año);
                setEjecucionesByActividad(prev => ({ ...prev, [actividad.id]: ejecucionActividad }));
                
                // Ejecución de tareas
                for (const tarea of actividad.tareas || []) {
                  const ejecucionTarea = await calcularEjecucionTarea(tarea.id, periodo.año);
                  setEjecucionesByTarea(prev => ({ ...prev, [tarea.id]: ejecucionTarea }));
                }
              }
            }
          }
        }
      } catch (error) {
        console.error('Error al cargar planeación:', error);
        setPlanningData([]);
      } finally {
        setLoadingPlanning(false);
      }
    };

    loadUsuarios();
    loadPlanning();
  }, [selectedProceso]);

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
          <Network className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground">Mapa de Procesos</h1>
          <p className="text-sm text-muted-foreground">
            Visualiza la estructura organizacional de COTECNOVA
          </p>
        </div>
      </div>

      {/* Información */}
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          Selecciona un eje, macroproceso y proceso para visualizar los colaboradores asociados.
        </AlertDescription>
      </Alert>

      {/* Cascada de Selección */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* Eje */}
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Network className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Eje</CardTitle>
            </div>
            <CardDescription>Selecciona un eje institucional</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-10 w-full bg-muted" />
            ) : (
              <Select value={selectedEje} onValueChange={setSelectedEje}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar eje" />
                </SelectTrigger>
                <SelectContent>
                  {ejes.map((eje) => (
                    <SelectItem key={eje} value={eje}>
                      {eje}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </CardContent>
        </Card>

        {/* Macroproceso */}
        <Card className={`border-secondary/20 ${!selectedEje ? 'opacity-50' : ''}`}>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-secondary" />
              <CardTitle className="text-lg">Macroproceso</CardTitle>
            </div>
            <CardDescription>Selecciona un macroproceso</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingMacroprocesos ? (
              <Skeleton className="h-10 w-full bg-muted" />
            ) : (
              <Select
                value={selectedMacroproceso}
                onValueChange={setSelectedMacroproceso}
                disabled={!selectedEje || macroprocesos.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar macroproceso" />
                </SelectTrigger>
                <SelectContent>
                  {macroprocesos.length === 0 && selectedEje ? (
                    <div className="p-2 text-sm text-muted-foreground text-center">
                      No hay macroprocesos disponibles
                    </div>
                  ) : (
                    macroprocesos.map((macroproceso) => (
                      <SelectItem key={macroproceso} value={macroproceso}>
                        {macroproceso}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            )}
          </CardContent>
        </Card>

        {/* Proceso */}
        <Card className={`border-accent/20 ${!selectedMacroproceso ? 'opacity-50' : ''}`}>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-accent" />
              <CardTitle className="text-lg">Proceso</CardTitle>
            </div>
            <CardDescription>Selecciona un proceso</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingProcesos ? (
              <Skeleton className="h-10 w-full bg-muted" />
            ) : (
              <Select
                value={selectedProceso}
                onValueChange={setSelectedProceso}
                disabled={!selectedMacroproceso || procesos.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar proceso" />
                </SelectTrigger>
                <SelectContent>
                  {procesos.length === 0 && selectedMacroproceso ? (
                    <div className="p-2 text-sm text-muted-foreground text-center">
                      No hay procesos disponibles
                    </div>
                  ) : (
                    procesos.map((proceso) => (
                      <SelectItem key={proceso} value={proceso}>
                        {proceso}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Breadcrumb de Selección */}
      {(selectedEje || selectedMacroproceso || selectedProceso) && (
        <Card className="bg-muted/50">
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Ruta seleccionada:</span>
              {selectedEje && (
                <>
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
                    {selectedEje}
                  </Badge>
                  {selectedMacroproceso && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                </>
              )}
              {selectedMacroproceso && (
                <>
                  <Badge variant="outline" className="bg-secondary/10 text-secondary border-secondary/20">
                    {selectedMacroproceso}
                  </Badge>
                  {selectedProceso && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                </>
              )}
              {selectedProceso && (
                <Badge variant="outline" className="bg-accent/10 text-accent border-accent/20">
                  {selectedProceso}
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Lista de Usuarios y Planes de Acción */}
      {selectedProceso && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              Información de {selectedProceso}
            </CardTitle>
            <CardDescription>
              Colaboradores vinculados y planes de acción del proceso
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="colaboradores" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="colaboradores">
                  <Users className="h-4 w-4 mr-2" />
                  Colaboradores
                </TabsTrigger>
                <TabsTrigger value="planeacion">
                  <Target className="h-4 w-4 mr-2" />
                  Planes de Acción
                </TabsTrigger>
              </TabsList>
              
              <TabsContent value="colaboradores" className="mt-4">
                {loadingUsuarios ? (
                  <div className="space-y-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="flex items-center gap-4">
                        <Skeleton className="h-12 w-12 rounded-full bg-muted" />
                        <div className="flex-1 space-y-2">
                          <Skeleton className="h-4 w-48 bg-muted" />
                          <Skeleton className="h-3 w-32 bg-muted" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : usuarios.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Users className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p className="font-semibold">No hay colaboradores registrados en este proceso</p>
                    <p className="text-sm mt-2">
                      Los colaboradores aparecerán aquí una vez sean asignados al proceso {selectedProceso}
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {usuarios.map((usuario) => (
                      <Card key={usuario.id} className="border-border/50 hover:border-primary/50 transition-colors">
                        <CardContent className="pt-6">
                          <div className="flex items-start gap-4">
                            <Avatar className="h-12 w-12">
                              <AvatarImage src={usuario.avatar_url ?? undefined} alt={usuario.nombre_completo} />
                              <AvatarFallback className="bg-primary/10 text-primary">
                                {usuario.nombre_completo
                                  .split(' ')
                                  .map((n) => n[0])
                                  .join('')
                                  .toUpperCase()
                                  .slice(0, 2)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <h3 className="font-semibold text-foreground truncate">{usuario.nombre_completo}</h3>
                              <p className="text-sm text-muted-foreground truncate">{usuario.cargo || 'Sin cargo'}</p>
                              <p className="text-xs text-muted-foreground truncate mt-1">{usuario.email}</p>
                              <div className="flex flex-wrap gap-1 mt-2">
                                <Badge variant="outline" className="text-xs border-secondary/40 bg-secondary/10 text-secondary">
                                  {ROLE_LABELS[usuario.role]}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>
              
              <TabsContent value="planeacion" className="mt-4">
                {loadingPlanning ? (
                  <div className="space-y-4">
                    {[1, 2].map((i) => (
                      <div key={i} className="space-y-2">
                        <Skeleton className="h-6 w-64 bg-muted" />
                        <Skeleton className="h-4 w-full bg-muted" />
                      </div>
                    ))}
                  </div>
                ) : planningData.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Target className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p className="font-semibold">No hay planeación registrada para este proceso</p>
                    <p className="text-sm mt-2">
                      La planeación institucional aparecerá aquí una vez sea formulada para el proceso {selectedProceso}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {planningData.map((periodo: any, periodoIdx: number) => (
                      <Card key={periodo.id} className="border-primary/20">
                        <CardHeader>
                          <div className="space-y-1">
                            <div className="flex items-center gap-3">
                              <CardTitle className="text-lg flex items-center gap-2">
                                <span className="text-muted-foreground font-normal text-sm">Periodo:</span>
                                {periodo.año}
                              </CardTitle>
                              <Badge variant="default" className="text-sm">
                                Ejecución Proceso: {(ejecucionesByPeriodo[periodo.id] || 0).toFixed(1)}%
                              </Badge>
                            </div>
                            <CardDescription>
                              Proceso: {selectedProceso} | {periodo.proyectos?.length || 0} proyecto(s)
                            </CardDescription>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          {(periodo.proyectos || []).map((proyecto: any, proyectoIdx: number) => (
                            <Collapsible
                              key={proyecto.id}
                              open={openProyectos[proyecto.id]}
                              onOpenChange={(open) =>
                                setOpenProyectos({ ...openProyectos, [proyecto.id]: open })
                              }
                            >
                              <Card className="bg-muted/30">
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
                                        <h4 className="font-semibold text-sm">
                                          {proyectoIdx + 1}. {proyecto.nombre}
                                        </h4>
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
                                  </div>
                                </CardHeader>
                                <CollapsibleContent>
                                  <CardContent className="space-y-3">
                                    {(proyecto.estrategias || []).map((estrategia: any, estrategiaIdx: number) => (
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
                                        <Card className="bg-background/50">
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
                                                      {proyectoIdx + 1}.{estrategiaIdx + 1}. {estrategia.nombre}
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
                                                </div>
                                              </div>
                                            </div>
                                          </CardHeader>
                                          <CollapsibleContent>
                                            <CardContent className="space-y-2">
                                              <div className="text-sm text-muted-foreground mb-3">
                                                <strong>Resultado Esperado:</strong> {estrategia.resultado_esperado}
                                              </div>
                                              
                                              {/* Actividades */}
                                              <div className="space-y-3">
                                                {(estrategia.actividades || []).map((actividad: any, actividadIdx: number) => (
                                                  <Collapsible
                                                    key={actividad.id}
                                                    open={openActividades[actividad.id]}
                                                    onOpenChange={(open) =>
                                                      setOpenActividades({
                                                        ...openActividades,
                                                        [actividad.id]: open,
                                                      })
                                                    }
                                                  >
                                                    <Card className="bg-background">
                                                      <CardContent className="p-4">
                                                        <div className="flex items-start justify-between">
                                                          <div className="flex items-start gap-2 flex-1">
                                                            <CollapsibleTrigger asChild>
                                                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                                                                {openActividades[actividad.id] ? (
                                                                  <ChevronDown className="h-4 w-4" />
                                                                ) : (
                                                                  <ChevronRight className="h-4 w-4" />
                                                                )}
                                                              </Button>
                                                            </CollapsibleTrigger>
                                                            <div className="flex-1 space-y-2">
                                                              <p className="font-medium text-sm">
                                                                {proyectoIdx + 1}.{estrategiaIdx + 1}.{actividadIdx + 1}. {actividad.descripcion}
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
                                                                      {(ejecucionesByActividad[actividad.id] || 0).toFixed(1)}%
                                                                    </Badge>
                                                                  </div>
                                                                </div>
                                                              </div>
                                                            </div>
                                                          </div>
                                                        </div>
                                                        
                                                        {/* Tareas (o el plan operativo que las reemplaza) */}
                                                        <CollapsibleContent>
                                                          {actividad.plan_operativo && (
                                                            <p className="mt-4 ml-8 text-xs">
                                                              <span className="font-semibold text-muted-foreground">Se ejecuta mediante el plan operativo:</span>{' '}
                                                              <Link to={`/panel/planes-operativos/${actividad.plan_operativo.id}`} className="font-medium text-primary hover:underline">
                                                                {actividad.plan_operativo.nombre}
                                                              </Link>
                                                            </p>
                                                          )}
                                                          {!actividad.plan_operativo && actividad.tareas && actividad.tareas.length > 0 && (
                                                            <div className="mt-4 ml-8 space-y-2">
                                                              <h5 className="text-xs font-semibold text-muted-foreground mb-2">Tareas:</h5>
                                                              {actividad.tareas.map((tarea: any, tareaIdx: number) => (
                                                                <Card key={tarea.id} className="bg-muted/30">
                                                                  <CardContent className="p-3">
                                                                    <div className="space-y-2">
                                                                      <div className="flex items-start gap-2">
                                                                        <Badge variant="outline" className="text-xs shrink-0">
                                                                          {proyectoIdx + 1}.{estrategiaIdx + 1}.{actividadIdx + 1}.{tareaIdx + 1}
                                                                        </Badge>
                                                                        <div className="flex-1">
                                                                          <p className="text-xs font-medium">{tarea.descripcion}</p>
                                                                        </div>
                                                                      </div>
                                                                      <div className="ml-6 space-y-1 text-xs">
                                                                        <p className="text-muted-foreground">
                                                                          <span className="font-medium">Objetivo:</span> {tarea.objetivo}
                                                                        </p>
                                                                        <p className="text-muted-foreground">
                                                                          <span className="font-medium">Meta:</span> {tarea.meta}
                                                                        </p>
                                                                        {tarea.responsables && tarea.responsables.length > 0 && (
                                                                          <p className="text-muted-foreground">
                                                                            <span className="font-medium">Responsables:</span>{' '}
                                                                            {tarea.responsables.map((r: any) => r.nombre_completo || 'Sin nombre').join(', ')}
                                                                          </p>
                                                                        )}
                                                                        <p className="text-muted-foreground">
                                                                          <span className="font-medium">Recursos:</span> {tarea.recursos}
                                                                        </p>
                                                                        <p className="text-muted-foreground">
                                                                          <span className="font-medium">Meses programados:</span>{' '}
                                                                          {textoMeses(tarea.meses)}
                                                                        </p>
                                                                        <div className="flex items-center gap-1">
                                                                          <span className="font-medium">Ejecución:</span>
                                                                          <Badge variant="default" className="text-xs">
                                                                            {(ejecucionesByTarea[tarea.id] || 0).toFixed(1)}%
                                                                          </Badge>
                                                                        </div>
                                                                      </div>
                                                                    </div>
                                                                  </CardContent>
                                                                </Card>
                                                              ))}
                                                            </div>
                                                          )}
                                                        </CollapsibleContent>
                                                      </CardContent>
                                                    </Card>
                                                  </Collapsible>
                                                ))}
                                              </div>
                                            </CardContent>
                                          </CollapsibleContent>
                                        </Card>
                                      </Collapsible>
                                    ))}
                                  </CardContent>
                                </CollapsibleContent>
                              </Card>
                            </Collapsible>
                          ))}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Estado Vacío */}
      {!selectedEje && !loading && (
        <Card className="border-dashed">
          <CardContent className="pt-6">
            <div className="text-center py-12">
              <Network className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
              <h3 className="text-lg font-semibold mb-2">Comienza seleccionando un eje</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Utiliza los selectores superiores para navegar por la estructura organizacional y visualizar los
                colaboradores de cada proceso.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
