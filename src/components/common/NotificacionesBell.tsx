// Campana de notificaciones (solo dentro de la app). Se actualiza en tiempo
// real con Supabase Realtime cuando llega una notificación nueva.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import {
  eliminarNotificacion,
  getNotificaciones,
  marcarNotificacionLeida,
  marcarTodasLeidas,
} from '@/db/api';
import type { Notificacion } from '@/types/types';
import { cn } from '@/lib/utils';

function haceCuanto(fecha: string): string {
  const min = Math.round((Date.now() - new Date(fecha).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function NotificacionesBell() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<Notificacion[]>([]);
  const [open, setOpen] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setItems(await getNotificaciones());
    } catch (e) {
      console.error('No se pudieron cargar las notificaciones', e);
    }
  }, []);

  useEffect(() => {
    if (!profile?.id) return;
    void cargar();
    const canal = supabase
      .channel(`notificaciones-${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notificaciones', filter: `user_id=eq.${profile.id}` },
        () => { void cargar(); },
      )
      .subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [profile?.id, cargar]);

  const noLeidas = items.filter(n => !n.leida).length;

  const abrir = async (n: Notificacion) => {
    if (!n.leida) {
      await marcarNotificacionLeida(n.id).catch(() => undefined);
      setItems(prev => prev.map(i => (i.id === n.id ? { ...i, leida: true } : i)));
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notificaciones">
          <Bell className="h-5 w-5" />
          {noLeidas > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-semibold text-secondary-foreground">
              {noLeidas > 9 ? '9+' : noLeidas}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notificaciones</p>
          {noLeidas > 0 && profile && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={async () => {
                await marcarTodasLeidas(profile.id).catch(() => undefined);
                setItems(prev => prev.map(i => ({ ...i, leida: true })));
              }}
            >
              <CheckCheck className="mr-1 h-3.5 w-3.5" /> Marcar todas
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">No tienes notificaciones.</p>
        ) : (
          <ScrollArea className="max-h-96">
            <ul className="divide-y">
              {items.map(n => (
                <li key={n.id} className={cn('group flex gap-2 px-4 py-3', !n.leida && 'bg-primary/5')}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => abrir(n)}>
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {!n.leida && <span className="h-2 w-2 shrink-0 rounded-full bg-secondary" />}
                      {n.titulo}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground text-pretty">{n.mensaje}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground/80">{haceCuanto(n.created_at)}</p>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 opacity-60 hover:opacity-100"
                    aria-label="Eliminar notificación"
                    onClick={async () => {
                      await eliminarNotificacion(n.id).catch(() => undefined);
                      setItems(prev => prev.filter(i => i.id !== n.id));
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
