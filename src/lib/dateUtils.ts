import { format as dateFnsFormat } from 'date-fns';
import { es } from 'date-fns/locale';

/**
 * Parsea una fecha en formato YYYY-MM-DD sin conversión de zona horaria
 * Útil para fechas de nacimiento, vinculación, etc.
 * @param dateString - Fecha en formato YYYY-MM-DD
 * @returns Date object en hora local (sin conversión UTC)
 */
export const parseDateOnly = (dateString: string): Date => {
  if (!dateString) return new Date();
  
  // Parsear la fecha como hora local, no UTC
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date;
};

/**
 * Convierte una fecha a formato YYYY-MM-DD para inputs de tipo date
 * @param date - Date object o string
 * @returns String en formato YYYY-MM-DD
 */
export const toDateInputValue = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    let dateObj: Date;
    
    if (typeof date === 'string') {
      // Si ya está en formato YYYY-MM-DD, retornarlo directamente
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return date;
      }
      dateObj = parseDateOnly(date);
    } else {
      dateObj = date;
    }
    
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    
    return `${year}-${month}-${day}`;
  } catch (error) {
    console.error('Error converting to date input value:', error);
    return '';
  }
};

/**
 * Formats a date to DD/MMM/YYYY format (e.g., 15/Ene/2026)
 * Maneja correctamente fechas sin zona horaria
 * @param date - Date string or Date object
 * @returns Formatted date string
 */
export const formatDate = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    let dateObj: Date;
    
    if (typeof date === 'string') {
      // Si es formato YYYY-MM-DD (fecha sin hora), parsear sin zona horaria
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        dateObj = parseDateOnly(date);
      } else {
        dateObj = new Date(date);
      }
    } else {
      dateObj = date;
    }
    
    return dateFnsFormat(dateObj, 'dd/MMM/yyyy', { locale: es });
  } catch (error) {
    console.error('Error formatting date:', error);
    return '';
  }
};

/**
 * Formats a date to DD/MMM/YYYY hh:mm a format (e.g., 15/Ene/2026 02:30 PM)
 * Muestra las fechas exactamente como están almacenadas SIN conversión de zona horaria
 * @param date - Date string or Date object
 * @returns Formatted date-time string
 */
export const formatDateTime = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    const dateObj = typeof date === 'string' ? new Date(date) : date;
    
    // Extraer valores UTC directamente SIN conversión de zona horaria
    const year = dateObj.getUTCFullYear();
    const month = dateObj.getUTCMonth();
    const day = dateObj.getUTCDate();
    const hours = dateObj.getUTCHours();
    const minutes = dateObj.getUTCMinutes();
    
    // Crear fecha local con los valores UTC para formatear
    const displayDate = new Date(year, month, day, hours, minutes);
    
    return dateFnsFormat(displayDate, 'dd/MMM/yyyy hh:mm a', { locale: es });
  } catch (error) {
    console.error('Error formatting date-time:', error);
    return '';
  }
};

/**
 * Formats a date to short format: DD/MMM (e.g., 15/Ene)
 * @param date - Date string or Date object
 * @returns Formatted short date string
 */
export const formatDateShort = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    let dateObj: Date;
    
    if (typeof date === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        dateObj = parseDateOnly(date);
      } else {
        dateObj = new Date(date);
      }
    } else {
      dateObj = date;
    }
    
    return dateFnsFormat(dateObj, 'dd/MMM', { locale: es });
  } catch (error) {
    console.error('Error formatting short date:', error);
    return '';
  }
};

/**
 * Formats a date range to DD/MMM/YYYY - DD/MMM/YYYY
 * @param startDate - Start date string or Date object
 * @param endDate - End date string or Date object
 * @returns Formatted date range string
 */
export const formatDateRange = (startDate: string | Date, endDate: string | Date): string => {
  try {
    const start = formatDate(startDate);
    const end = formatDate(endDate);
    return `${start} - ${end}`;
  } catch (error) {
    console.error('Error formatting date range:', error);
    return '';
  }
};

/**
 * Formats a time to hh:mm a format (e.g., 02:30 PM)
 * Muestra la hora exactamente como está almacenada SIN conversión de zona horaria
 * @param date - Date string or Date object
 * @returns Formatted time string
 */
export const formatTime = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    const dateObj = typeof date === 'string' ? new Date(date) : date;
    
    // Extraer valores UTC directamente SIN conversión de zona horaria
    const hours = dateObj.getUTCHours();
    const minutes = dateObj.getUTCMinutes();
    
    // Crear fecha local con los valores UTC para formatear
    const displayDate = new Date(2000, 0, 1, hours, minutes);
    
    return dateFnsFormat(displayDate, 'hh:mm a', { locale: es });
  } catch (error) {
    console.error('Error formatting time:', error);
    return '';
  }
};

/**
 * Formats a time string (HH:mm) to 12-hour format (hh:mm a)
 * @param timeString - Time string in HH:mm format (e.g., "14:30")
 * @returns Formatted time string in 12-hour format (e.g., "02:30 PM")
 */
export const formatTimeString = (timeString: string): string => {
  try {
    const [hours, minutes] = timeString.split(':').map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return dateFnsFormat(date, 'hh:mm a', { locale: es });
  } catch (error) {
    console.error('Error formatting time string:', error);
    return timeString;
  }
};

/**
 * Obtiene la fecha actual del sistema en formato YYYY-MM-DD
 * SIN conversión de zona horaria - usa la fecha local del sistema
 * @returns Fecha actual en formato YYYY-MM-DD
 */
export const getTodayInColombia = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Convierte un valor de datetime-local a ISO string SIN conversión de zona horaria
 * El sistema almacena y muestra las fechas/horas exactamente como el usuario las ingresa
 * @param datetimeLocal - String en formato YYYY-MM-DDTHH:mm (del input datetime-local)
 * @returns ISO string para guardar en la base de datos (sin conversión de zona horaria)
 */
export const datetimeLocalToISO = (datetimeLocal: string): string => {
  if (!datetimeLocal) return '';
  
  try {
    // El valor datetime-local viene en formato "2026-02-10T19:00"
    // Lo convertimos a ISO agregando segundos y 'Z' para indicar que es un valor literal
    // NO hacemos ninguna conversión de zona horaria
    return `${datetimeLocal}:00.000Z`;
  } catch (error) {
    console.error('Error converting datetime-local to ISO:', error);
    return datetimeLocal;
  }
};

/**
 * Convierte un ISO string de la base de datos a formato datetime-local para inputs
 * SIN conversión de zona horaria - muestra exactamente lo que está almacenado
 * @param isoString - ISO string de la base de datos
 * @returns String en formato YYYY-MM-DDTHH:mm para input datetime-local
 */
export const isoToDatetimeLocal = (isoString: string | null | undefined): string => {
  if (!isoString) return '';
  
  try {
    const date = new Date(isoString);
    
    // Extraer los valores UTC directamente SIN conversión de zona horaria
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch (error) {
    console.error('Error converting ISO to datetime-local:', error);
    return '';
  }
};

/**
 * Formatea una fecha en formato largo: DD de MMMM de YYYY
 * @param date - Fecha en formato ISO (YYYY-MM-DD) o Date object
 * @returns Fecha formateada en formato largo
 */
export const formatDateLong = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  
  try {
    let dateObj: Date;
    
    if (typeof date === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        dateObj = parseDateOnly(date);
      } else {
        dateObj = new Date(date);
      }
    } else {
      dateObj = date;
    }
    
    return dateFnsFormat(dateObj, "dd 'de' MMMM 'de' yyyy", { locale: es });
  } catch (error) {
    console.error('Error formatting long date:', error);
    return '';
  }
};

/**
 * Convierte horas decimales a formato HH:MM
 * CORRECCIÓN CRÍTICA: Convierte correctamente la parte decimal a minutos
 * Ejemplo: 1.35 horas = 1 hora + (0.35 × 60) minutos = 1 hora 21 minutos = "1:21"
 * NO debe mostrar 1.35 como "1:35" (incorrecto)
 * @param decimalHours - Horas en formato decimal (ej: 1.35, 0.35, 2.5)
 * @returns String en formato HH:MM (ej: "1:21", "0:21", "2:30")
 */
export const formatDecimalHoursToHHMM = (decimalHours: number): string => {
  if (decimalHours === null || decimalHours === undefined || isNaN(decimalHours)) {
    return '0:00';
  }
  
  // Separar horas enteras y parte decimal
  const hours = Math.floor(decimalHours);
  const decimalPart = decimalHours - hours;
  
  // CRÍTICO: Convertir la parte decimal a minutos multiplicando por 60
  // Ejemplo: 0.35 × 60 = 21 minutos (NO 35 minutos)
  const minutes = Math.round(decimalPart * 60);
  
  // Formatear con dos dígitos para minutos
  const minutesStr = minutes.toString().padStart(2, '0');
  
  return `${hours}:${minutesStr}`;
};

/**
 * Formatea horas decimales mostrando tanto el formato decimal como HH:MM
 * Ejemplo: "1.35 hrs (1:21)"
 * @param decimalHours - Horas en formato decimal
 * @returns String formateado con ambos formatos
 */
export const formatHoursWithTime = (decimalHours: number): string => {
  if (decimalHours === null || decimalHours === undefined || isNaN(decimalHours)) {
    return '0.00 hrs (0:00)';
  }
  
  const decimalStr = decimalHours.toFixed(2);
  const timeStr = formatDecimalHoursToHHMM(decimalHours);
  
  return `${decimalStr} hrs (${timeStr})`;
};
