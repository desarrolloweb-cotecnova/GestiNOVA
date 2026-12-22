import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { supabase } from '@/db/supabase';
import type { Profile, UserRole } from '@/types/types';
import { CONFIG_ROLES, FULL_ACCESS_ROLES, PLANNER_ROLES } from '@/types/types';
import { useSessionExpiry } from '@/hooks/use-session-expiry';
import {
  SESSION_EXPIRED_PARAM,
  clearStoredStart,
  getSessionExpiry,
  isSessionExpired,
} from '@/lib/session-policy';

const DOMINIO = '@cotecnova.edu.co';

/**
 * Modo de desarrollo SIN login: solo en `pnpm dev` y con VITE_DISABLE_AUTH=true
 * en .env. Entra con un usuario ficticio de rol admin para revisar los módulos.
 * En producción (build) nunca se activa.
 */
export const AUTH_DISABLED =
  import.meta.env.DEV && import.meta.env.VITE_DISABLE_AUTH === 'true';

const DEV_USER = {
  id: '00000000-0000-0000-0000-000000000000',
  email: `desarrollo${DOMINIO}`,
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: new Date(0).toISOString(),
} as unknown as User;

const DEV_PROFILE: Profile = {
  id: DEV_USER.id,
  email: `desarrollo${DOMINIO}`,
  nombre_completo: 'Usuario de desarrollo',
  cargo: null,
  proceso_id: null,
  avatar_url: null,
  role: 'admin',
  activo: true,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
  proceso: null,
  macroproceso: null,
  eje: null,
};

/** Perfil con eje / macroproceso / proceso (vista `perfiles_detalle`). */
export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('perfiles_detalle')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('Error al obtener el perfil:', error);
    return null;
  }
  return data as Profile | null;
}

/** Verifica si el perfil tiene uno de los roles indicados. */
export function hasRole(profile: Profile | null, roles: UserRole[]): boolean {
  return !!profile && roles.includes(profile.role);
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** Rector o Admin General: acceso total (incluye bloquear/desbloquear y revisión). */
  isFullAccess: boolean;
  /** Rector, Admin General o Admin DI: crean y editan planes de acción. */
  isPlanner: boolean;
  /** Rector o Admin General: usuarios, estructura organizacional, monitoreo. */
  canConfigure: boolean;
  /** Rector o permiso de Talento Humano: administra la Evaluación de Desempeño. */
  gestionaDesempeno: boolean;
  /** Momento (epoch ms) en que caduca la sesión; null si no hay sesión. */
  sessionExpiresAt: number | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(AUTH_DISABLED ? DEV_USER : null);
  const [profile, setProfile] = useState<Profile | null>(AUTH_DISABLED ? DEV_PROFILE : null);
  const [loading, setLoading] = useState(!AUTH_DISABLED);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);

  // Evita recargas duplicadas cuando onAuthStateChange se dispara varias veces
  // para el mismo usuario (SIGNED_IN + TOKEN_REFRESHED + MFA_CHALLENGE_VERIFIED).
  const currentUserIdRef = useRef<string | null>(null);
  const expiringRef = useRef(false);

  /** Cierra la sesión caducada y devuelve a /login recargando la página. */
  const expireSession = useCallback(async () => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    currentUserIdRef.current = null;
    clearStoredStart();
    await supabase.auth.signOut();
    window.location.replace(`/login?${SESSION_EXPIRED_PARAM}=1`);
  }, []);

  useSessionExpiry(AUTH_DISABLED ? null : user, expireSession);

  const refreshProfile = useCallback(async () => {
    if (AUTH_DISABLED) return;
    if (!user) {
      setProfile(null);
      return;
    }
    setProfile(await getProfile(user.id));
  }, [user]);

  useEffect(() => {
    if (AUTH_DISABLED) return;
    // onAuthStateChange dispara INITIAL_SESSION de inmediato con la sesión actual.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const sessionUser: User | null = session?.user ?? null;
      const newId = sessionUser?.id ?? null;

      if (sessionUser && isSessionExpired(sessionUser)) {
        void expireSession();
        return;
      }

      if (newId === currentUserIdRef.current) {
        // Tras verificar el doble factor la sesión pasa a AAL2 y la base de
        // datos ya entrega los datos del proceso: se recarga el perfil.
        if (event === 'MFA_CHALLENGE_VERIFIED' && sessionUser) {
          setTimeout(() => { getProfile(sessionUser.id).then(setProfile); }, 0);
        }
        setLoading(false);
        return;
      }
      currentUserIdRef.current = newId;

      // Solo cuentas institucionales. (La base de datos también lo exige: el
      // trigger `handle_new_user` rechaza cualquier otro dominio.)
      if (sessionUser?.email && !sessionUser.email.toLowerCase().endsWith(DOMINIO)) {
        void supabase.auth.signOut();
        toast.error(`Acceso restringido. Solo se permiten correos ${DOMINIO}`);
        currentUserIdRef.current = null;
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setUser(sessionUser);
      setSessionExpiresAt(sessionUser ? getSessionExpiry(sessionUser) : null);

      if (sessionUser) {
        // El perfil lo crea el trigger de la base de datos al primer inicio de
        // sesión (queda inactivo hasta que un administrador lo active).
        // Se difiere para no llamar a Supabase dentro del callback de auth.
        setTimeout(() => {
          getProfile(sessionUser.id).then(p => {
            setProfile(p);
            setLoading(false);
          });
        }, 0);
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [expireSession]);

  const signInWithGoogle = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            hd: 'cotecnova.edu.co',
            prompt: 'select_account',
          },
        },
      });
      if (error) throw error;
      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signOut = async () => {
    currentUserIdRef.current = null;
    clearStoredStart();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setSessionExpiresAt(null);
  };

  const isFullAccess = hasRole(profile, FULL_ACCESS_ROLES);
  const isPlanner = hasRole(profile, PLANNER_ROLES);
  const canConfigure = hasRole(profile, CONFIG_ROLES);
  const gestionaDesempeno = profile?.role === 'rector' || !!profile?.gestiona_desempeno;

  return (
    <AuthContext.Provider value={{
      user, profile, loading,
      signInWithGoogle, signOut, refreshProfile,
      isFullAccess, isPlanner, canConfigure, gestionaDesempeno, sessionExpiresAt,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider');
  }
  return context;
}
