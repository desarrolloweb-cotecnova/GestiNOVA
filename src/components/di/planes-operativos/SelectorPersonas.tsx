// Lista de personas con búsqueda y selección múltiple. El MultiSelect de `ui/`
// no permite buscar, y aquí la lista es toda la institución.
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Profile } from '@/types/types';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function SelectorPersonas({ personas, value, onChange }: {
  personas: Profile[]; value: string[]; onChange: (ids: string[]) => void;
}) {
  const [busqueda, setBusqueda] = useState('');
  const visibles = useMemo(
    () => personas.filter(p => normalizar(`${p.nombre_completo} ${p.cargo ?? ''}`).includes(normalizar(busqueda.trim()))),
    [personas, busqueda],
  );
  const nombre = (id: string) => personas.find(p => p.id === id)?.nombre_completo ?? 'Cuenta no disponible';
  const alternar = (id: string) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map(id => (
            <span key={id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {nombre(id)}
              <button type="button" aria-label={`Quitar a ${nombre(id)}`} onClick={() => alternar(id)}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre o cargo"
        aria-label="Buscar responsables" />
      <ul className="max-h-36 overflow-y-auto rounded-md border">
        {visibles.map(p => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-accent">
              <Checkbox checked={value.includes(p.id)} onCheckedChange={() => alternar(p.id)} />
              <span className="min-w-0 truncate">
                {p.nombre_completo}
                {p.cargo && <span className="text-muted-foreground"> · {p.cargo}</span>}
              </span>
            </label>
          </li>
        ))}
        {visibles.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</li>}
      </ul>
    </div>
  );
}
