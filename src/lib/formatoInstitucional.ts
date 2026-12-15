/**
 * Formato institucional estandarizado para los PDF de GestiNOVA.
 *
 * Reproduce la plantilla oficial de COTECNOVA (la del "Acta de entrega de
 * inventario", versión 4 del 2026-10-30): encabezado en cada página con logo,
 * área, título del formato, Versión / Fecha / Página X de Y; y al final del
 * documento las firmas, la fecha de revisión, el cuadro "Elaboración y
 * aprobación" y el "Control de cambios".
 *
 * Todos los PDF (informes de Mis Tareas, plan de acción de Planeación y reporte
 * de ejecución de Reportes) pasan por aquí, para que cambiar el formato o sus
 * datos de control documental se haga en un solo lugar.
 *
 * Los datos de control documental de `FORMATOS` son PROVISIONALES (versión 1,
 * fecha de aprobación 2026-12-15): cuando Calidad asigne los oficiales basta con
 * cambiarlos aquí.
 */
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateLong, getTodayInColombia } from '@/lib/dateUtils';

/** Logo de COTECNOVA tomado de la plantilla oficial (recortado como en Word). */
export const LOGO_FORMATO_URL = '/images/logo/Logo_Cotecnova_Formato.png';

/** Colores de la plantilla (tablas de Word). */
const VERDE_CLARO: [number, number, number] = [215, 225, 215]; // #D7E1D7, celdas de rótulo
const VERDE_BORDE: [number, number, number] = [185, 203, 185]; // #B9CBB9, bordes del encabezado
const NEGRO: [number, number, number] = [0, 0, 0];

export interface CambioFormato {
  versionActual: string;
  detalle: string;
  nuevaVersion: string;
  fechaAprobacion: string;
}

/** Una firma del cierre: el rótulo del cargo y, si se conoce, quién firma. */
export interface Firma {
  rotulo: string;
  /** Nombre de quien firma (p. ej. el colaborador que genera el informe). */
  nombre?: string | null;
  /** Cargo de quien firma (`profiles.cargo`). */
  cargo?: string | null;
}

export interface DatosFormato {
  /** Área dueña del formato (primera fila del encabezado). */
  area: string;
  /** Nombre del formato (segunda fila del encabezado). */
  titulo: string;
  version: string;
  /** Fecha de aprobación de la versión vigente, AAAA-MM-DD. */
  fecha: string;
  /** Texto de "Fecha de Revisión" (pie, en cursiva). */
  fechaRevision: string;
  elaboradoPor: string;
  revisadoPor: string;
  aprobadoPor: string;
  /** Firmas al final del documento. */
  firmas: Firma[];
  controlCambios: CambioFormato[];
}

const BASE = {
  area: 'DESARROLLO INSTITUCIONAL',
  version: '1',
  fecha: '2026-12-15',
  fechaRevision: 'Diciembre, 15 de 2026',
  elaboradoPor: 'Desarrollo Institucional',
  revisadoPor: 'Rectoría',
  aprobadoPor: 'Rectoría',
  controlCambios: [
    {
      versionActual: '—',
      detalle: 'Creación del formato en GestiNOVA',
      nuevaVersion: '1',
      fechaAprobacion: '2026-12-15',
    },
  ],
};

/** Datos de control documental de cada formato que genera GestiNOVA. */
export const FORMATOS = {
  informeMensual: {
    ...BASE,
    titulo: 'INFORME DE GESTIÓN MENSUALIZADO',
    firmas: [{ rotulo: 'RESPONSABLE DE LAS TAREAS' }, { rotulo: 'LÍDER DEL PROCESO' }],
  },
  informeAcumulado: {
    ...BASE,
    titulo: 'INFORME DE GESTIÓN ACUMULADO',
    firmas: [{ rotulo: 'RESPONSABLE DE LAS TAREAS' }, { rotulo: 'LÍDER DEL PROCESO' }],
  },
  planAccion: {
    ...BASE,
    titulo: 'PLAN DE ACCIÓN POR PROCESO',
    firmas: [{ rotulo: 'LÍDER DEL PROCESO' }, { rotulo: 'DESARROLLO INSTITUCIONAL' }, { rotulo: 'RECTORÍA' }],
  },
  reporteEjecucion: {
    ...BASE,
    titulo: 'REPORTE DE EJECUCIÓN DE PROCESOS',
    firmas: [{ rotulo: 'DESARROLLO INSTITUCIONAL' }, { rotulo: 'RECTORÍA' }],
  },
} satisfies Record<string, DatosFormato>;

/** Márgenes en mm. `superior` deja espacio al encabezado que se pinta en cada página. */
export const MARGENES = { izquierdo: 12, derecho: 12, superior: 40, inferior: 14 };

let logoCache: Promise<string | null> | null = null;

/** Descarga el logo una vez y lo devuelve como data URL (o null si falla). */
const cargarLogo = (): Promise<string | null> => {
  if (!logoCache) {
    logoCache = fetch(LOGO_FORMATO_URL)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const lector = new FileReader();
            lector.onload = () => resolve(lector.result as string);
            lector.onerror = () => reject(lector.error);
            lector.readAsDataURL(blob);
          }),
      )
      .catch((err) => {
        // Sin logo el documento sigue siendo válido; no bloqueamos la descarga.
        console.warn('No se pudo cargar el logo del formato:', err);
        logoCache = null;
        return null;
      });
  }
  return logoCache;
};

/** Crea un documento A4 en mm; el contenido empieza en `MARGENES.superior`. */
export const crearDocumento = (orientacion: 'portrait' | 'landscape' = 'portrait'): jsPDF =>
  new jsPDF({ orientation: orientacion, unit: 'mm', format: 'a4' });

/** Ancho útil entre márgenes. */
export const anchoUtil = (doc: jsPDF): number =>
  doc.internal.pageSize.getWidth() - MARGENES.izquierdo - MARGENES.derecho;

/** Límite inferior para el contenido antes de saltar de página. */
export const limiteInferior = (doc: jsPDF): number =>
  doc.internal.pageSize.getHeight() - MARGENES.inferior;

/** Opciones comunes de autoTable para respetar el encabezado en los saltos de página. */
export const margenTablas = {
  top: MARGENES.superior,
  bottom: MARGENES.inferior,
  left: MARGENES.izquierdo,
  right: MARGENES.derecho,
};

/** Estilo de tabla de la plantilla: rótulos en negrita sobre verde claro, bordes negros finos. */
export const estiloTabla = {
  theme: 'grid' as const,
  styles: {
    font: 'helvetica',
    fontSize: 8,
    textColor: NEGRO,
    lineColor: NEGRO,
    lineWidth: 0.2,
    cellPadding: 1.5,
    valign: 'middle' as const,
  },
  headStyles: {
    fillColor: VERDE_CLARO,
    textColor: NEGRO,
    fontStyle: 'bold' as const,
    halign: 'center' as const,
  },
};

/** Pinta en la posición indicada un rótulo en negrita seguido de su valor (como "FECHA: …"). */
export const campo = (doc: jsPDF, rotulo: string, valor: string, x: number, y: number): number => {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NEGRO);
  doc.text(`${rotulo}:`, x, y);
  const ancho = doc.getTextWidth(`${rotulo}: `);
  doc.setFont('helvetica', 'normal');
  const lineas = doc.splitTextToSize(valor, anchoUtil(doc) - (x - MARGENES.izquierdo) - ancho);
  doc.text(lineas, x + ancho, y);
  return y + lineas.length * 5;
};

/** Salta de página si no caben `alto` mm desde `y`; devuelve la nueva `y`. */
export const asegurarEspacio = (doc: jsPDF, y: number, alto: number): number => {
  if (y + alto > limiteInferior(doc)) {
    doc.addPage();
    return MARGENES.superior;
  }
  return y;
};

export interface DatosGenerales {
  /** Proceso dueño de la información (la "dependencia" de la plantilla). */
  dependencia: string;
  /** Colaborador responsable: nombre y cargo. */
  responsable?: { nombre?: string | null; cargo?: string | null } | null;
  /** Periodo que cubre el informe (p. ej. "Marzo 2027"). */
  periodo?: string;
}

/** "Nombre — Cargo", omitiendo lo que falte. */
export const nombreYCargo = (nombre?: string | null, cargo?: string | null): string =>
  [nombre, cargo].filter(Boolean).join(' — ') || 'N/A';

/**
 * Bloque inicial de la plantilla (equivale a "FECHA" y "DEPENDENCIA DESTINO"):
 * fecha de generación, proceso, responsable (nombre y cargo) y periodo.
 * Devuelve la `y` donde sigue el contenido.
 */
export const datosGenerales = (doc: jsPDF, datos: DatosGenerales): number => {
  const x = MARGENES.izquierdo;
  let y = MARGENES.superior;
  y = campo(doc, 'FECHA', formatDateLong(getTodayInColombia()).toUpperCase(), x, y);
  y = campo(doc, 'DEPENDENCIA', datos.dependencia.toUpperCase(), x, y + 1);
  if (datos.responsable) {
    y = campo(doc, 'RESPONSABLE', nombreYCargo(datos.responsable.nombre, datos.responsable.cargo), x, y + 1);
  }
  if (datos.periodo) y = campo(doc, 'PERIODO', datos.periodo, x, y + 1);
  return y + 4;
};

/**
 * Cierre del documento: firmas, fecha de revisión, "Elaboración y aprobación" y
 * "Control de cambios", en ese orden (igual que la plantilla).
 */
export const agregarCierre = (doc: jsPDF, y: number, datos: DatosFormato): void => {
  const ancho = anchoUtil(doc);
  const x0 = MARGENES.izquierdo;

  // Firmas: línea + "FIRMA" + cargo, repartidas a lo ancho.
  if (datos.firmas.length > 0) {
    y = asegurarEspacio(doc, y + 6, 40);
    const columna = ancho / datos.firmas.length;
    const yLinea = y + 18;
    doc.setDrawColor(...NEGRO);
    doc.setLineWidth(0.2);
    doc.setTextColor(...NEGRO);
    let yFin = yLinea;
    datos.firmas.forEach((firma, i) => {
      const centro = x0 + columna * i + columna / 2;
      const medio = Math.min(columna - 10, 70) / 2;
      doc.line(centro - medio, yLinea, centro + medio, yLinea);
      // Como en la plantilla: "FIRMA" y el rótulo en negrita bajo la línea...
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('FIRMA', centro, yLinea + 4, { align: 'center' });
      const rotulo = doc.splitTextToSize(firma.rotulo, columna - 6);
      doc.text(rotulo, centro, yLinea + 7.6, { align: 'center' });
      let yTexto = yLinea + 7.6 + rotulo.length * 3.6;
      // ...y debajo el nombre y el cargo de quien firma, cuando se conocen.
      doc.setFont('helvetica', 'normal');
      for (const linea of [firma.nombre, firma.cargo]) {
        if (!linea) continue;
        const partes = doc.splitTextToSize(linea, columna - 6);
        doc.text(partes, centro, yTexto, { align: 'center' });
        yTexto += partes.length * 3.6;
      }
      yFin = Math.max(yFin, yTexto);
    });
    y = yFin + 8;
  }

  // Fecha de revisión (cursiva) + título "ELABORACIÓN Y APROBACIÓN".
  y = asegurarEspacio(doc, y, 30);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.text(`Fecha de Revisión: ${datos.fechaRevision}`, x0, y);
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.text('ELABORACIÓN Y APROBACIÓN', x0 + ancho / 2, y, { align: 'center' });

  autoTable(doc, {
    ...estiloTabla,
    startY: y + 2,
    margin: margenTablas,
    head: [['ELABORADO POR', 'REVISADO POR', 'APROBADO POR']],
    body: [[datos.elaboradoPor, datos.revisadoPor, datos.aprobadoPor]],
    bodyStyles: { halign: 'center' },
    headStyles: { ...estiloTabla.headStyles, fillColor: [255, 255, 255] },
  });

  y = asegurarEspacio(doc, (doc as any).lastAutoTable.finalY + 6, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NEGRO);
  doc.text('CONTROL DE CAMBIOS', x0 + ancho / 2, y, { align: 'center' });

  autoTable(doc, {
    ...estiloTabla,
    startY: y + 2,
    margin: margenTablas,
    head: [['VERSIÓN ACTUAL', 'DETALLE DEL CAMBIO', 'NUEVA VERSIÓN', 'FECHA DE APROBACIÓN']],
    body: datos.controlCambios.map((c) => [c.versionActual, c.detalle, c.nuevaVersion, c.fechaAprobacion]),
    bodyStyles: { halign: 'center' },
    headStyles: { ...estiloTabla.headStyles, fillColor: [255, 255, 255] },
  });
};

/**
 * Pinta el encabezado institucional en todas las páginas. Se llama al final,
 * cuando ya se conoce el total de páginas ("Página X de Y").
 */
const pintarEncabezados = (doc: jsPDF, datos: DatosFormato, logo: string | null): void => {
  const total = doc.getNumberOfPages();
  const x0 = MARGENES.izquierdo;
  const ancho = anchoUtil(doc);
  const y0 = 10;
  const altoFila = 6.5;
  const anchoLogo = ancho * 0.25;

  for (let pagina = 1; pagina <= total; pagina++) {
    doc.setPage(pagina);
    doc.setLineWidth(0.25);
    doc.setDrawColor(...VERDE_BORDE);
    doc.setTextColor(...NEGRO);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);

    // Filas 1 y 2: logo (dos filas) | área (fondo verde) / título.
    doc.rect(x0, y0, anchoLogo, altoFila * 2);
    if (logo) {
      const altoImg = altoFila * 2 - 2;
      const anchoImg = Math.min(altoImg * (640 / 240), anchoLogo - 2);
      doc.addImage(logo, 'PNG', x0 + (anchoLogo - anchoImg) / 2, y0 + 1, anchoImg, anchoImg * (240 / 640));
    } else {
      doc.text('COTECNOVA', x0 + anchoLogo / 2, y0 + altoFila + 1.5, { align: 'center' });
    }
    const xTitulo = x0 + anchoLogo;
    const anchoTitulo = ancho - anchoLogo;
    doc.setFillColor(...VERDE_CLARO);
    doc.rect(xTitulo, y0, anchoTitulo, altoFila, 'FD');
    doc.text(datos.area, xTitulo + anchoTitulo / 2, y0 + altoFila / 2 + 1.2, { align: 'center' });
    doc.rect(xTitulo, y0 + altoFila, anchoTitulo, altoFila);
    doc.text(datos.titulo, xTitulo + anchoTitulo / 2, y0 + altoFila * 1.5 + 1.2, { align: 'center' });

    // Fila 3: Versión | v | Fecha | f | Página | X de Y (rótulos sobre verde).
    const yFila3 = y0 + altoFila * 2;
    const celda = ancho / 6;
    const celdas = ['Versión:', datos.version, 'Fecha:', datos.fecha, 'Página', `${pagina} de ${total}`];
    celdas.forEach((texto, i) => {
      const x = x0 + celda * i;
      const esRotulo = i % 2 === 0;
      if (esRotulo) doc.setFillColor(...VERDE_CLARO);
      doc.rect(x, yFila3, celda, altoFila, esRotulo ? 'FD' : 'S');
      doc.text(texto, x + celda / 2, yFila3 + altoFila / 2 + 1.2, { align: 'center' });
    });
  }
};

/**
 * Termina el documento con el formato institucional (cierre + encabezados) y lo descarga.
 * `y` es la posición donde terminó el contenido.
 */
export const finalizarYGuardar = async (
  doc: jsPDF,
  y: number,
  datos: DatosFormato,
  nombreArchivo: string,
): Promise<void> => {
  agregarCierre(doc, y, datos);
  pintarEncabezados(doc, datos, await cargarLogo());
  doc.save(nombreArchivo);
};
