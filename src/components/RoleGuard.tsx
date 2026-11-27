// Protección de secciones por rol — GestiNOVA
import type { ReactNode } from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserRole } from '@/types/types';

interface RoleGuardProps {
  /** Roles que tienen acceso. */
  allowedRoles: UserRole[];
  children: ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { profile, loading } = useAuth();

  if (loading) return null;

  if (!profile || !allowedRoles.includes(profile.role)) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center">
          <Shield className="h-7 w-7 text-destructive" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold">Acceso restringido</p>
          <p className="text-sm text-muted-foreground mt-1 text-pretty">
            No tienes permisos para acceder a esta sección.<br />
            Contacta al administrador si crees que esto es un error.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
