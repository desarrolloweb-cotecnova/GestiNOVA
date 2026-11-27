// Compatibilidad: las pantallas de Desarrollo Institucional heredadas usan la
// API `toast({ title, description, variant })`. Se redirige a `sonner`, el
// mismo sistema de avisos de CampusNOVA y CrediNOVA.
import { toast as sonner } from 'sonner';

interface ToastOptions {
  title?: string;
  description?: string;
  variant?: 'default' | 'destructive';
  duration?: number;
}

export function toast({ title, description, variant, duration }: ToastOptions) {
  const message = title ?? description ?? '';
  const opts = { description: title ? description : undefined, duration };
  if (variant === 'destructive') sonner.error(message, opts);
  else sonner.success(message, opts);
}

export function useToast() {
  return { toast };
}
