import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/contexts/AuthContext';
import { LOGO_URL } from '@/lib/assets';
import { SESSION_EXPIRED_PARAM, SESSION_MAX_HOURS } from '@/lib/session-policy';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

export default function LoginPage() {
  const [googleLoading, setGoogleLoading] = useState(false);
  const { signInWithGoogle, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('error') === 'domain') {
      toast.error('Solo se permite el acceso con cuentas @cotecnova.edu.co.');
    }
    if (searchParams.get(SESSION_EXPIRED_PARAM) === '1') {
      toast.info(
        `Tu sesión caducó. Por seguridad dura como máximo ${SESSION_MAX_HOURS} horas; inicia sesión de nuevo.`,
        { duration: 10000 },
      );
    }
    // Supabase devuelve el error en la URL si el registro fue rechazado
    // (p. ej. el trigger de la base de datos bloqueó un dominio no permitido).
    const desc = searchParams.get('error_description');
    if (desc) toast.error('No fue posible iniciar sesión. Usa tu cuenta @cotecnova.edu.co.');
  }, [searchParams]);

  useEffect(() => {
    if (user && !authLoading) {
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith('/panel') ? from : '/panel', { replace: true });
    }
  }, [user, authLoading, navigate, location.state]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    const { error } = await signInWithGoogle();
    if (error) {
      toast.error('No se pudo iniciar sesión con Google. Intenta de nuevo.');
      setGoogleLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <img src={LOGO_URL} alt="GestiNOVA" className="mb-2 h-24 w-auto object-contain" />
          <CardDescription className="text-pretty">
            Planes de acción, tareas, seguimiento y reportes de Desarrollo Institucional de COTECNOVA.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Button type="button" className="w-full" onClick={handleGoogleSignIn} disabled={googleLoading || authLoading}>
            <span className="mr-2 flex h-5 w-5 items-center justify-center rounded-full bg-white">
              <GoogleIcon />
            </span>
            {googleLoading ? 'Redirigiendo a Google…' : 'Iniciar sesión con Google'}
          </Button>
          <p className="text-center text-xs text-muted-foreground text-pretty">
            El acceso está restringido a correos @cotecnova.edu.co y requiere verificación en dos pasos.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
