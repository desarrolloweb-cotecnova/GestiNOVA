// Gestión de usuarios — GestiNOVA (Rector y Admin General)
// Los usuarios se registran solos al iniciar sesión con Google y quedan
// pendientes; aquí se activan y se les asigna rol y proceso.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import {
  deleteUsuario, getAllProfiles, getProcesosCatalogo, resetMfaUsuario, updateUsuarioAdmin,
} from '@/db/api';
import { ROLE_LABELS, ROLES_ORDEN, type Proceso, type Profile, type UserRole } from '@/types/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { UserAvatar } from '@/components/layouts/AppLayout';

type Filtro = 'pendientes' | 'activos' | 'todos';
const SIN_PROCESO = '__ninguno__';

interface FormUsuario {
  nombre_completo: string;
  cargo: string;
  role: UserRole;
  proceso_id: string;
  activo: boolean;
  gestiona_desempeno: boolean;
}

export default function UsuariosPage() {
  const { profile: yo } = useAuth();
  const esRector = yo?.role === 'rector';
  const [usuarios, setUsuarios] = useState<Profile[]>([]);
  const [procesos, setProcesos] = useState<Proceso[]>([]);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [editando, setEditando] = useState<Profile | null>(null);
  const [form, setForm] = useState<FormUsuario | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<{ tipo: 'eliminar' | 'mfa'; usuario: Profile } | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      const [u, p] = await Promise.all([getAllProfiles(), getProcesosCatalogo(false)]);
      setUsuarios(u);
      setProcesos(p);
      if (u.some(x => !x.activo)) setFiltro(f => (f === 'todos' ? 'pendientes' : f));
    } catch (e) {
      toast.error('No se pudieron cargar los usuarios', { description: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const pendientes = usuarios.filter(u => !u.activo).length;

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return usuarios
      .filter(u => (filtro === 'todos' ? true : filtro === 'activos' ? u.activo : !u.activo))
      .filter(u => !q || [u.nombre_completo, u.email, u.cargo, u.proceso].some(v => v?.toLowerCase().includes(q)));
  }, [usuarios, filtro, busqueda]);

  const abrirEdicion = (u: Profile) => {
    setEditando(u);
    setForm({
      nombre_completo: u.nombre_completo,
      cargo: u.cargo ?? '',
      role: u.role,
      proceso_id: u.proceso_id ?? SIN_PROCESO,
      // Para un usuario inactivo el botón dice "Activar": se propone activarlo.
      activo: true,
      gestiona_desempeno: !!u.gestiona_desempeno,
    });
  };

  const guardar = async () => {
    if (!editando || !form) return;
    if (form.role === 'lider' && form.proceso_id === SIN_PROCESO) {
      toast.error('Un Líder de proceso debe tener un proceso asignado');
      return;
    }
    setGuardando(true);
    try {
      await updateUsuarioAdmin(editando.id, {
        nombre_completo: form.nombre_completo.trim(),
        cargo: form.cargo.trim() || null,
        role: form.role,
        proceso_id: form.proceso_id === SIN_PROCESO ? null : form.proceso_id,
        activo: form.activo,
        // Solo el Rector lo asigna (la base de datos también lo exige).
        ...(esRector && { gestiona_desempeno: form.gestiona_desempeno }),
      });
      toast.success('Usuario actualizado');
      setEditando(null);
      await cargar();
    } catch (e) {
      toast.error('No se pudo guardar', { description: (e as Error).message });
    } finally {
      setGuardando(false);
    }
  };

  const cambiarActivo = async (u: Profile, activo: boolean) => {
    try {
      await updateUsuarioAdmin(u.id, { activo });
      toast.success(activo ? 'Usuario activado' : 'Usuario desactivado');
      await cargar();
    } catch (e) {
      toast.error('No se pudo cambiar el estado', { description: (e as Error).message });
    }
  };

  const ejecutarConfirmacion = async () => {
    if (!confirmar) return;
    const { tipo, usuario } = confirmar;
    try {
      if (tipo === 'eliminar') {
        await deleteUsuario(usuario.id);
        toast.success('Usuario eliminado');
      } else {
        await resetMfaUsuario(usuario.id);
        toast.success('Verificación en dos pasos restablecida', {
          description: 'En su próximo inicio de sesión deberá escanear un código QR nuevo.',
        });
      }
      setConfirmar(null);
      await cargar();
    } catch (e) {
      toast.error('No se pudo completar la acción', { description: (e as Error).message });
    }
  };

  // Procesos agrupados por eje para el selector
  const procesosPorEje = useMemo(() => {
    const g: Record<string, Proceso[]> = {};
    procesos.forEach(p => { (g[p.eje] ??= []).push(p); });
    return g;
  }, [procesos]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={filtro} onValueChange={v => setFiltro(v as Filtro)}>
          <TabsList>
            <TabsTrigger value="pendientes">
              Pendientes {pendientes > 0 && <Badge className="ml-1.5 h-5 bg-secondary px-1.5">{pendientes}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="activos">Activos</TabsTrigger>
            <TabsTrigger value="todos">Todos</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar nombre, correo, proceso…" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : visibles.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {filtro === 'pendientes' ? 'No hay cuentas pendientes de activación.' : 'No se encontraron usuarios.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead className="hidden md:table-cell">Proceso</TableHead>
                    <TableHead>Activo</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map(u => {
                    const soyYo = u.id === yo?.id;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar url={u.avatar_url ?? ''} nombre={u.nombre_completo} />
                            <div className="min-w-0">
                              <p className="truncate font-medium">{u.nombre_completo}{soyYo && ' (tú)'}</p>
                              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="whitespace-nowrap">{ROLE_LABELS[u.role]}</Badge>
                          {u.gestiona_desempeno && <p className="mt-1 text-xs text-muted-foreground">Talento Humano</p>}
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                          {u.proceso ?? '—'}
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={u.activo}
                            disabled={soyYo}
                            onCheckedChange={v => cambiarActivo(u, v)}
                            aria-label={u.activo ? 'Desactivar' : 'Activar'}
                          />
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="sm" variant={u.activo ? 'ghost' : 'default'} onClick={() => abrirEdicion(u)}>
                            {u.activo ? <Pencil className="h-4 w-4" /> : <><UserCheck className="mr-1 h-4 w-4" />Activar</>}
                          </Button>
                          <Button size="icon" variant="ghost" title="Restablecer verificación en dos pasos" disabled={soyYo}
                            onClick={() => setConfirmar({ tipo: 'mfa', usuario: u })}>
                            <KeyRound className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" title="Eliminar usuario" disabled={soyYo}
                            className="text-destructive hover:text-destructive"
                            onClick={() => setConfirmar({ tipo: 'eliminar', usuario: u })}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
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

      <p className="text-xs text-muted-foreground text-pretty">
        Las personas aparecen aquí la primera vez que inician sesión con su cuenta @cotecnova.edu.co.
        Actívalas y asígnales rol y proceso para que puedan usar GestiNOVA.
      </p>

      {/* Edición / activación */}
      <Dialog open={!!editando} onOpenChange={o => { if (!o) setEditando(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editando?.activo ? 'Editar usuario' : 'Activar usuario'}</DialogTitle>
            <DialogDescription>{editando?.email}</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Nombre completo</Label>
                <Input value={form.nombre_completo} onChange={e => setForm({ ...form, nombre_completo: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Cargo</Label>
                <Input value={form.cargo} onChange={e => setForm({ ...form, cargo: e.target.value })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Rol</Label>
                  <Select
                    value={form.role}
                    disabled={editando?.id === yo?.id}
                    onValueChange={v => setForm({ ...form, role: v as UserRole })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ROLES_ORDEN.map(r => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-3 pb-2">
                  <Switch
                    id="activo"
                    checked={form.activo}
                    disabled={editando?.id === yo?.id}
                    onCheckedChange={v => setForm({ ...form, activo: v })}
                  />
                  <Label htmlFor="activo">{form.activo ? 'Cuenta activa' : 'Cuenta inactiva'}</Label>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Proceso</Label>
                <Select value={form.proceso_id} onValueChange={v => setForm({ ...form, proceso_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Seleccione el proceso" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN_PROCESO}>Sin proceso</SelectItem>
                    {Object.entries(procesosPorEje).map(([eje, lista]) => (
                      <div key={eje}>
                        <p className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{eje}</p>
                        {lista.map(p => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.nombre}{!p.activo && ' (inactivo)'}
                          </SelectItem>
                        ))}
                      </div>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  El Líder de proceso gestiona las tareas de los planes de su proceso y consulta las
                  evaluaciones de desempeño de su personal.
                </p>
              </div>
              {esRector && form.role !== 'rector' && (
                <div className="flex items-start gap-3 rounded-lg border p-3">
                  <Switch
                    id="gestiona-desempeno"
                    checked={form.gestiona_desempeno}
                    onCheckedChange={v => setForm({ ...form, gestiona_desempeno: v })}
                  />
                  <div className="space-y-1">
                    <Label htmlFor="gestiona-desempeno">Talento Humano</Label>
                    <p className="text-xs text-muted-foreground">
                      Administra la Evaluación de Desempeño y ve los resultados de todo el personal.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmaciones */}
      <AlertDialog open={!!confirmar} onOpenChange={o => { if (!o) setConfirmar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmar?.tipo === 'eliminar' ? 'Eliminar usuario' : 'Restablecer verificación en dos pasos'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-pretty">
              {confirmar?.tipo === 'eliminar'
                ? `Se eliminará la cuenta de ${confirmar?.usuario.nombre_completo}. Los avances que registró se conservan. Si solo quieres impedir el acceso, desactívala en su lugar.`
                : `${confirmar?.usuario.nombre_completo} tendrá que configurar de nuevo Google Authenticator en su próximo inicio de sesión. Se cerrarán sus sesiones abiertas.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={ejecutarConfirmacion}
              className={confirmar?.tipo === 'eliminar' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''}
            >
              {confirmar?.tipo === 'eliminar' ? <><UserX className="mr-1 h-4 w-4" />Eliminar</> : 'Restablecer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
