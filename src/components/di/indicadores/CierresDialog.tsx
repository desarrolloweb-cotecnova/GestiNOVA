// Cerrar o reabrir semestres (Rector y Admin General).
import { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { setCierreIndicadores } from '@/db/api';
import { getTodayInColombia } from '@/lib/dateUtils';
import { estaCerrado } from '@/lib/indicadores';
import type { CierreIndicadores } from '@/types/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Año desde el que se carga la historia de SIMEG. */
export const PRIMER_AÑO = 2023;

export function CierresDialog({ cierres, onClose, onChange }: {
  cierres: CierreIndicadores[]; onClose: () => void; onChange: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const hoy = getTodayInColombia();
  const semestres: { año: number; semestre: number }[] = [];
  for (let año = Number(hoy.slice(0, 4)); año >= PRIMER_AÑO; año--) {
    if (hoy > `${año}-12-31`) semestres.push({ año, semestre: 2 });
    if (hoy > `${año}-06-30`) semestres.push({ año, semestre: 1 });
  }

  const cambiar = async (año: number, semestre: number, cerrar: boolean) => {
    setOcupado(true);
    try {
      await setCierreIndicadores(año, semestre, cerrar);
      toast.success(`Semestre ${año}-${semestre} ${cerrar ? 'cerrado' : 'reabierto'}`);
      await onChange();
    } catch (e) {
      toast.error('No se pudo cambiar el cierre', { description: (e as Error).message });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cierre de semestres</DialogTitle>
          <DialogDescription>
            En un semestre cerrado nadie cambia datos ni análisis hasta que se reabra. Incluye los periodos que terminan en él;
            los indicadores anuales van en el segundo semestre.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-lg border">
          {semestres.map(({ año, semestre }) => {
            const cerrado = estaCerrado(cierres, año, semestre);
            return (
              <li key={`${año}-${semestre}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="font-medium tabular-nums">{año}-{semestre}</span>
                <span className="flex items-center gap-3">
                  <span className="text-muted-foreground">{cerrado ? 'Cerrado' : 'Abierto'}</span>
                  <Button size="sm" variant="outline" className="w-28" disabled={ocupado} onClick={() => cambiar(año, semestre, !cerrado)}>
                    {cerrado ? <><Unlock className="mr-1.5 h-3.5 w-3.5" /> Reabrir</> : <><Lock className="mr-1.5 h-3.5 w-3.5" /> Cerrar</>}
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
