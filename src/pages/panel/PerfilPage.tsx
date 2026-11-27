// Mi Perfil — GestiNOVA
// Acceso con Google + doble factor: la foto viene de Google. Aquí el usuario
// edita su nombre y cargo; el rol y el proceso los asigna el administrador.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { updateMiPerfil } from '@/db/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { UserAvatar } from '@/components/layouts/AppLayout';
import { ROLE_LABELS } from '@/types/types';

export default function PerfilPage() {
  const { profile, user, refreshProfile } = useAuth();
  const [nombre, setNombre] = useState('');
  const [cargo, setCargo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNombre(profile?.nombre_completo ?? '');
    setCargo(profile?.cargo ?? '');
  }, [profile?.nombre_completo, profile?.cargo]);

  if (!profile) return null;

  const avatarUrl =
    profile.avatar_url ||
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined) ||
    '';

  const guardar = async () => {
    if (!nombre.trim()) {
      toast.error('El nombre no puede quedar vacío');
      return;
    }
    setSaving(true);
    try {
      await updateMiPerfil(profile.id, { nombre_completo: nombre.trim(), cargo: cargo.trim() || null });
      await refreshProfile();
      toast.success('Perfil actualizado');
    } catch (e) {
      toast.error('No se pudo guardar', { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const Dato = ({ label, valor }: { label: string; valor?: string | null }) => (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium truncate">{valor || '—'}</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardContent className="flex items-center gap-4 pt-6">
          <UserAvatar url={avatarUrl} nombre={profile.nombre_completo} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{profile.nombre_completo}</p>
            <p className="truncate text-sm text-muted-foreground">{profile.email}</p>
            <span className="mt-1 inline-block rounded-full bg-secondary/15 px-2.5 py-0.5 text-xs font-medium text-secondary">
              {ROLE_LABELS[profile.role]}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ubicación en el mapa de procesos</CardTitle>
          <CardDescription>La asigna el Rector o el Admin General desde Configuración → Usuarios.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Dato label="Eje" valor={profile.eje} />
          <Dato label="Macroproceso" valor={profile.macroproceso} />
          <Dato label="Proceso" valor={profile.proceso} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos personales</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nombre">Nombre completo</Label>
            <Input id="nombre" value={nombre} onChange={e => setNombre(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cargo">Cargo</Label>
            <Input id="cargo" value={cargo} onChange={e => setCargo(e.target.value)} placeholder="Ej.: Coordinador de TIC" />
          </div>
          <div className="flex justify-end">
            <Button onClick={guardar} disabled={saving}>
              <Save className="mr-2 h-4 w-4" /> {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
          <Separator />
          <Link to="/panel/seguridad" className="flex items-center gap-2 text-sm text-primary hover:underline">
            <ShieldCheck className="h-4 w-4" /> Verificación en dos pasos
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
