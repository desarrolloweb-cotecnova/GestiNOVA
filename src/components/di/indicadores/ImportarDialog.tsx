// Carga de indicadores y mediciones desde Excel o CSV: primero se revisa el
// archivo completo y solo se guarda si no tiene errores.
import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { getActiveProfiles, getIndicadores, getProcesosCatalogo, importarIndicadores } from '@/db/api';
import { descargarPlantilla, leerArchivos, type Carga, type Mensaje } from '@/lib/indicadoresArchivo';
import type { CierreIndicadores } from '@/types/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const MAX_VISIBLES = 100;

function Lista({ mensajes }: { mensajes: Mensaje[] }) {
  return (
    <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm">
      {mensajes.slice(0, MAX_VISIBLES).map((m, k) => (
        <li key={k} className="px-3 py-2"><span className="font-medium">{m.hoja}, fila {m.fila}:</span> {m.texto}</li>
      ))}
      {mensajes.length > MAX_VISIBLES && <li className="px-3 py-2 text-muted-foreground">y {mensajes.length - MAX_VISIBLES} más…</li>}
    </ul>
  );
}

export function ImportarDialog({ cierres, onClose, onSaved }: {
  cierres: CierreIndicadores[]; onClose: () => void; onSaved: () => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [archivos, setArchivos] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const leer = async (lista: File[]) => {
    if (!lista.length) return;
    setOcupado(true);
    setCarga(null);
    setArchivos(lista.map(f => f.name).join(', '));
    try {
      const [existentes, procesos, personas] = await Promise.all([getIndicadores(), getProcesosCatalogo(false), getActiveProfiles()]);
      setCarga(await leerArchivos(lista, { existentes, procesos, personas, cierres }));
    } catch (e) {
      toast.error('No se pudo leer el archivo', { description: (e as Error).message });
    } finally {
      setOcupado(false);
      // Permite volver a elegir el mismo archivo después de corregirlo.
      if (entrada.current) entrada.current.value = '';
    }
  };

  const guardar = async () => {
    if (!carga) return;
    setOcupado(true);
    try {
      const r = await importarIndicadores(carga.indicadores, carga.mediciones);
      toast.success(`Carga completa: ${r.indicadores} indicadores y ${r.mediciones} mediciones`);
      onSaved();
    } catch (e) {
      toast.error('No se guardó nada', { description: (e as Error).message });
      setOcupado(false);
    }
  };

  const plantilla = () => getProcesosCatalogo().then(descargarPlantilla)
    .catch(e => toast.error('No se pudo descargar la plantilla', { description: (e as Error).message }));

  const total = carga ? carga.indicadores.length + carga.mediciones.length : 0;
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar indicadores</DialogTitle>
          <DialogDescription>
            Un libro de Excel con las hojas «Indicadores» y «Mediciones», o un CSV por cada una. Lo que ya existe se actualiza por su código.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={plantilla}><Download className="mr-2 h-4 w-4" /> Descargar plantilla</Button>
            <Button variant="outline" disabled={ocupado} onClick={() => entrada.current?.click()}>
              <FileUp className="mr-2 h-4 w-4" /> {ocupado && !carga ? 'Leyendo…' : 'Elegir archivo'}
            </Button>
            <input ref={entrada} type="file" multiple accept=".xlsx,.xls,.csv,.txt" className="hidden" aria-label="Archivo de indicadores"
              onChange={e => void leer(Array.from(e.target.files ?? []))} />
          </div>
          {archivos && <p className="break-words text-sm text-muted-foreground">{archivos}</p>}
          {carga && carga.errores.length > 0 && (
            <>
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>Hay {carga.errores.length} filas por corregir. No se guarda nada hasta que el archivo quede sin errores.</AlertDescription>
              </Alert>
              <Lista mensajes={carga.errores} />
            </>
          )}
          {carga && carga.errores.length === 0 && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>
                Listo para guardar: {carga.indicadores.length} indicadores ({carga.nuevos} nuevos) y {carga.mediciones.length} mediciones.
              </AlertDescription>
            </Alert>
          )}
          {carga && carga.avisos.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Avisos (no impiden guardar)</p>
              <Lista mensajes={carga.avisos} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={ocupado || !carga || carga.errores.length > 0 || total === 0}>
            {ocupado && carga ? 'Guardando…' : 'Guardar carga'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
