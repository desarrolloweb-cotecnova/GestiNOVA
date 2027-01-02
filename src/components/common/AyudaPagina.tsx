// Botón de ayuda del encabezado: explica la página en la que está la persona.
// Los textos están en lib/ayuda.ts; complementan los manuales de docs/manuales/.
import { CircleHelp, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/contexts/AuthContext';
import { getAyuda } from '@/lib/ayuda';

export function AyudaPagina({ pathname, titulo: tituloPagina }: { pathname: string; titulo: string }) {
  const { profile, gestionaDesempeno } = useAuth();
  const ayuda = profile && getAyuda(pathname, { role: profile.role, gestionaDesempeno });
  if (!ayuda) return null;

  const titulo = ayuda.titulo ?? tituloPagina;

  return (
    // La key cierra la ayuda al cambiar de página: así nunca queda abierta la de otra.
    <Popover key={pathname}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Ayuda de esta página" title="Ayuda de esta página">
          <CircleHelp className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-label={`Ayuda: ${titulo}`}
        className="w-[26rem] max-w-[calc(100vw-1rem)] max-h-[min(38rem,var(--radix-popover-content-available-height))] overflow-y-auto p-0"
      >
        <div className="border-b px-4 py-3">
          <p className="text-xs text-muted-foreground">Ayuda de esta página</p>
          <h2 className="text-base font-semibold">{titulo}</h2>
        </div>
        <div className="space-y-4 p-4 text-sm">
          <p className="text-pretty">{ayuda.descripcion}</p>
          <div>
            <h3 className="mb-2 font-semibold">¿Qué puedes hacer aquí?</h3>
            <ul className="list-disc space-y-1.5 pl-5 marker:text-primary">
              {ayuda.acciones.map(a => <li key={a}>{a}</li>)}
            </ul>
          </div>
          {ayuda.consejos.length > 0 && (
            <div className="rounded-md bg-muted p-3">
              <h3 className="mb-2 flex items-center gap-2 font-semibold">
                <Lightbulb className="h-4 w-4 text-primary" /> Ten en cuenta
              </h3>
              <ul className="space-y-1.5">
                {ayuda.consejos.map(c => <li key={c}>{c}</li>)}
              </ul>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
