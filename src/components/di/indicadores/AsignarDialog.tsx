// Asignar uno o varios indicadores a una persona.
import { useEffect, useState } from 'react';
import { Check, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { asignarIndicadores, getActiveProfiles } from '@/db/api';
import type { Indicador, Profile } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export function AsignarDialog({ elegidos, cargaPorPersona, onClose, onSaved }: {
  elegidos: Indicador[];
  /** Cuántos indicadores activos tiene hoy cada persona. */
  cargaPorPersona: Map<string, number>;
  onClose: () => void; onSaved: () => void;
}) {
  const [personas, setPersonas] = useState<Profile[] | null>(null);
  /** undefined = nada elegido; null = dejar sin responsable. */
  const [persona, setPersona] = useState<string | null | undefined>(undefined);
  const [guardando, setGuardando] = useState(false);
  const uno = elegidos.length === 1;
  const reemplaza = elegidos.filter(i => i.responsable_id && i.responsable_id !== persona).length;

  useEffect(() => {
    getActiveProfiles().then(setPersonas)
      .catch(e => { toast.error('No se pudieron cargar los usuarios', { description: (e as Error).message }); setPersonas([]); });
  }, []);

  const guardar = async () => {
    if (persona === undefined) return;
    setGuardando(true);
    try {
      await asignarIndicadores(elegidos.map(i => i.id), persona);
      const nombre = personas?.find(p => p.id === persona)?.nombre_completo;
      const cuantos = uno ? '1 indicador' : `${elegidos.length} indicadores`;
      toast.success(nombre ? `${cuantos} a cargo de ${nombre}` : `${cuantos} sin responsable`);
      onSaved();
    } catch (e) {
      toast.error('No se pudo asignar', { description: (e as Error).message });
      setGuardando(false);
    }
  };

  const marca = (activa: boolean) => <Check className={cn('mr-2 h-4 w-4 shrink-0 text-primary', !activa && 'invisible')} />;
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar {uno ? 'indicador' : `${elegidos.length} indicadores`}</DialogTitle>
          <DialogDescription>{uno ? elegidos[0].nombre : 'La persona elegida registrará los datos y el análisis de todos los seleccionados.'}</DialogDescription>
        </DialogHeader>
        <Command className="rounded-lg border">
          <CommandInput placeholder="Buscar por nombre, cargo o proceso…" />
          <CommandList>
            <CommandEmpty>{personas ? 'Ningún usuario activo coincide.' : 'Cargando…'}</CommandEmpty>
            <CommandGroup>
              {(personas ?? []).map(p => (
                <CommandItem key={p.id} value={p.id} keywords={[p.nombre_completo, p.cargo ?? '', p.proceso ?? '', p.email]} onSelect={() => setPersona(p.id)}>
                  {marca(persona === p.id)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.nombre_completo}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[p.cargo, p.proceso].filter(Boolean).join(' · ') || p.email}</span>
                  </span>
                  <span className="ml-3 whitespace-nowrap text-xs text-muted-foreground">{cargaPorPersona.get(p.id) ?? 0} a cargo</span>
                </CommandItem>
              ))}
              {elegidos.some(i => i.responsable_id) && (
                <CommandItem value="dejar sin responsable" onSelect={() => setPersona(null)}>
                  {marca(persona === null)}<UserX className="mr-2 h-4 w-4" /> Dejar sin responsable
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
        {persona !== undefined && reemplaza > 0 && (
          <p className="text-sm text-muted-foreground">
            {uno ? 'Se reemplaza a su responsable actual.' : `${reemplaza} ya ${reemplaza === 1 ? 'tiene' : 'tienen'} responsable y se ${reemplaza === 1 ? 'reemplazará' : 'reemplazarán'}.`}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || persona === undefined}>{guardando ? 'Guardando…' : 'Asignar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
