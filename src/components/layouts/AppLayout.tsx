import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  Award, BarChart3, CalendarCheck, ClipboardList, Gauge, LayoutDashboard, ListChecks, LogOut, Menu,
  Network, Settings, ShieldCheck, Target, User,
} from 'lucide-react';
import { SessionExpiryNotice } from '@/components/common/SessionExpiryNotice';
import { AyudaPagina } from '@/components/common/AyudaPagina';
import { NotificacionesBell } from '@/components/common/NotificacionesBell';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { MfaGuard } from '@/components/auth/MfaGuard';
import CuentaPendientePage from '@/pages/CuentaPendientePage';
import { LOGO_URL } from '@/lib/assets';
import { ROLE_LABELS, type UserRole } from '@/types/types';

interface NavItem {
  label: string;
  path: string;
  icon: React.ElementType;
  roles?: UserRole[];
  children?: { label: string; path: string; roles?: UserRole[] }[];
}

const navItems: NavItem[] = [
  { label: 'Inicio', path: '/panel', icon: LayoutDashboard },
  { label: 'Mapa de Procesos', path: '/panel/mapa-procesos', icon: Network },
  {
    label: 'Planes de Acción', path: '/panel/planeacion', icon: Target,
    roles: ['rector', 'admin', 'admin_di', 'lider'],
  },
  // Visible para todos: los colaboradores registran allí los avances de sus tareas.
  { label: 'Planes Operativos', path: '/panel/planes-operativos', icon: CalendarCheck },
  { label: 'Mis Tareas', path: '/panel/tareas', icon: ClipboardList },
  {
    label: 'Seguimiento', path: '/panel/seguimiento', icon: ListChecks,
    roles: ['rector', 'admin'],
  },
  // Visible para todos: cada quien ve solo lo que RLS le permite (00014).
  { label: 'Desempeño', path: '/panel/desempeno', icon: Award },
  // Visible para todos: consulta general; registra el responsable de cada indicador.
  { label: 'Indicadores', path: '/panel/indicadores', icon: Gauge },
  {
    label: 'Reportes', path: '/panel/reportes', icon: BarChart3,
    roles: ['rector', 'admin', 'admin_di', 'lider'],
  },
  {
    label: 'Configuración', path: '/panel/configuracion', icon: Settings,
    roles: ['rector', 'admin'],
    children: [
      { label: 'Usuarios', path: '/panel/configuracion/usuarios' },
      { label: 'Estructura organizacional', path: '/panel/configuracion/procesos' },
      { label: 'Monitoreo Supabase', path: '/panel/configuracion/monitoreo' },
    ],
  },
];

const PAGE_TITLES: [string, string][] = [
  ['/panel/tareas', 'Mis Tareas'],
  ['/panel/mapa-procesos', 'Mapa de Procesos'],
  ['/panel/planeacion', 'Planes de Acción'],
  ['/panel/planes-operativos', 'Planes Operativos'],
  ['/panel/desempeno', 'Desempeño'],
  ['/panel/indicadores', 'Indicadores'],
  ['/panel/seguimiento', 'Seguimiento'],
  ['/panel/reportes', 'Reportes de Desarrollo Institucional'],
  ['/panel/configuracion/usuarios', 'Gestión de Usuarios'],
  ['/panel/configuracion/procesos', 'Estructura Organizacional'],
  ['/panel/configuracion/monitoreo', 'Monitoreo Supabase'],
  ['/panel/perfil', 'Mi Perfil'],
  ['/panel/seguridad', 'Verificación en dos pasos'],
];

function getPageTitle(path: string) {
  if (path === '/panel') return 'Panel de Desarrollo Institucional';
  return PAGE_TITLES.find(([p]) => path.startsWith(p))?.[1] ?? 'GestiNOVA';
}

function NavItemComponent({ item }: { item: NavItem }) {
  const location = useLocation();
  const { profile } = useAuth();
  const role = profile?.role;

  if (item.roles && (!role || !item.roles.includes(role))) return null;

  const isActive = location.pathname === item.path ||
    (item.path !== '/panel' && location.pathname.startsWith(`${item.path}/`)) ||
    item.children?.some(c => location.pathname.startsWith(c.path));

  if (item.children) {
    return (
      <div>
        <div
          className={cn(
            'w-full flex items-center px-3 py-2.5 rounded-lg text-sm font-medium',
            isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground',
          )}
        >
          <span className="flex items-center gap-2.5">
            <item.icon className="h-4 w-4 shrink-0" />
            {item.label}
          </span>
        </div>
        <div className="ml-7 mt-1 space-y-0.5">
          {item.children
            .filter(child => !child.roles || (role && child.roles.includes(role)))
            .map(child => (
              <Link
                key={child.path}
                to={child.path}
                className={cn(
                  'block px-3 py-2 rounded-lg text-sm transition-colors',
                  location.pathname === child.path
                    ? 'bg-secondary text-secondary-foreground font-medium'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                )}
              >
                {child.label}
              </Link>
            ))}
        </div>
      </div>
    );
  }

  return (
    <Link
      to={item.path}
      className={cn(
        'flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
        isActive
          ? 'bg-secondary text-secondary-foreground'
          : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  return (
    <div className="flex flex-col h-full bg-sidebar border-r border-sidebar-border">
      <div className="flex items-center px-4 py-4 bg-white">
        <img src={LOGO_URL} alt="GestiNOVA" className="h-14 w-auto object-contain shrink-0" />
      </div>
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
        {navItems.map(item => (
          <div key={item.path} onClick={onClose}>
            <NavItemComponent item={item} />
          </div>
        ))}
      </nav>
      <p className="px-4 py-3 text-[11px] text-muted-foreground">
        COTECNOVA · Desarrollo Institucional
      </p>
    </div>
  );
}

/** Layout del panel interno (rutas anidadas bajo /panel). */
export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { profile, user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (loading) return;
    if (!user) navigate('/login', { replace: true, state: { from: location.pathname } });
  }, [user, loading, navigate, location.pathname]);

  if (loading || (user && !profile)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          <p className="text-sm text-muted-foreground">Cargando…</p>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  // Cuenta registrada pero aún no activada por un administrador.
  if (!profile.activo) return <CuentaPendientePage />;

  const avatarUrl =
    profile.avatar_url ||
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined) ||
    '';
  const displayName = profile.nombre_completo || profile.email.split('@')[0];

  return (
    <MfaGuard>
      <div className="flex min-h-screen w-full bg-background">
        <aside className="hidden lg:flex flex-col w-64 shrink-0">
          <div className="fixed top-0 left-0 w-64 h-screen">
            <SidebarContent />
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border">
            <div className="flex items-center gap-3 px-4 h-14">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="lg:hidden shrink-0">
                    <Menu className="h-5 w-5" />
                    <span className="sr-only">Menú</span>
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="p-0 w-72 bg-sidebar border-sidebar-border">
                  <SidebarContent onClose={() => setMobileOpen(false)} />
                </SheetContent>
              </Sheet>

              <div className="flex-1 min-w-0">
                <h1 className="text-base font-semibold text-foreground truncate">
                  {getPageTitle(location.pathname)}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <AyudaPagina pathname={location.pathname} titulo={getPageTitle(location.pathname)} />
                <NotificacionesBell />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="h-9 px-1 pr-2 flex items-center gap-2 rounded-full hover:bg-accent">
                      <UserAvatar url={avatarUrl} nombre={displayName} />
                      <span className="text-sm font-medium hidden sm:block text-foreground">{displayName}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72 p-0">
                    <div className="flex items-start gap-3 p-4">
                      <UserAvatar url={avatarUrl} nombre={displayName} size="lg" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{displayName}</p>
                        <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
                        {profile.proceso && (
                          <p className="truncate text-xs text-muted-foreground mt-0.5">{profile.proceso}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
                      <span className="rounded-full bg-secondary/15 text-secondary px-2.5 py-0.5 text-xs font-medium">
                        {ROLE_LABELS[profile.role]}
                      </span>
                    </div>
                    <SessionExpiryNotice className="px-4 pb-3" />
                    <DropdownMenuSeparator className="my-0" />
                    <DropdownMenuItem onClick={() => navigate('/panel/perfil')} className="px-4 py-2.5">
                      <User className="h-4 w-4 mr-2 text-muted-foreground" /> Mi perfil
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => navigate('/panel/seguridad')} className="px-4 py-2.5">
                      <ShieldCheck className="h-4 w-4 mr-2 text-muted-foreground" /> Verificación en dos pasos
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="my-0" />
                    <DropdownMenuItem
                      onClick={async () => { await signOut(); navigate('/login'); }}
                      className="px-4 py-2.5 text-destructive focus:text-destructive"
                    >
                      <LogOut className="h-4 w-4 mr-2" /> Cerrar sesión
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </header>

          <main className="flex-1 min-w-0 p-4 md:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </MfaGuard>
  );
}

/** Avatar circular: imagen de Google/perfil o iniciales de respaldo. */
export function UserAvatar({ url, nombre, size = 'md' }: { url: string; nombre: string; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'h-11 w-11' : 'h-8 w-8';
  const iniciales = nombre.split(' ').map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  if (url) {
    return (
      <img src={url} alt={nombre} referrerPolicy="no-referrer" className={cn(cls, 'shrink-0 rounded-full object-cover')} />
    );
  }
  return (
    <div className={cn(cls, 'flex shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground')}>
      {iniciales}
    </div>
  );
}
