// Carga y descarga de indicadores en archivo plano. Un solo formato para la
// plantilla, la exportación y la carga: lo que se exporta se puede volver a cargar.
// El libro trae dos hojas (Indicadores y Mediciones); en CSV, un archivo por hoja.
import { getTodayInColombia } from '@/lib/dateUtils';
import {
  FORMULAS, FRECUENCIAS, calcular, enVigencia, estaCerrado, etiquetaPeriodo, fechasPeriodo,
} from '@/lib/indicadores';
import { MESES } from '@/lib/meses';
import type { CierreIndicadores, FormulaIndicador, FrecuenciaIndicador, Indicador, Proceso, Profile } from '@/types/types';

const MAX_DATOS = 6;
const serie = (prefijo: string) => Array.from({ length: MAX_DATOS }, (_, k) => `${prefijo}_${k + 1}`);

const COL_INDICADORES = ['codigo', 'proceso', 'nombre', 'descripcion', 'proposito', 'formula', ...serie('variable'),
  'unidad', 'sentido', 'frecuencia', 'meta', 'responsable_correo', 'vigencia_inicio', 'vigencia_fin', 'activo'];
const COL_MEDICIONES = ['codigo', 'año', 'periodo', ...serie('valor'), 'no_aplica', 'meta', 'interpretacion', 'observaciones',
  'acciones', 'responsable_analisis', 'soporte'];

type Celda = string | number | boolean | null | undefined;
type Fila = Record<string, Celda>;
export interface Mensaje { hoja: 'Indicadores' | 'Mediciones'; fila: number; texto: string }
export interface Carga {
  indicadores: object[];
  mediciones: object[];
  nuevos: number;
  errores: Mensaje[];
  avisos: Mensaje[];
}

const normalizar = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const texto = (c: Celda) => String(c ?? '').trim() || null;

/**
 * Número en formato colombiano (4,48) o de base de datos (4.48). null = celda
 * vacía; NaN = no es un número o es ambiguo: 1.234 puede ser mil o uno, y
 * adivinar cambiaría un dato sin que nadie lo note.
 */
export function leerNumero(c: Celda): number | null {
  if (typeof c === 'number') return c;
  const s = String(c ?? '').replace(/[\s%]/g, '');
  if (!s) return null;
  if (!/^-?[\d.,]+$/.test(s)) return NaN;
  const punto = s.lastIndexOf('.');
  const coma = s.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) {
    // El último separador es el decimal; los miles deben ir de a tres.
    const [miles, decimal] = punto > coma ? [',', '.'] : ['.', ','];
    const [entero, resto, sobra] = s.split(decimal);
    const grupos = entero.replace('-', '').split(miles);
    if (sobra !== undefined || resto.includes(miles) || !/^\d{1,3}$/.test(grupos[0]) || grupos.slice(1).some(g => g.length !== 3)) return NaN;
    return Number(`${entero.split(miles).join('')}.${resto}`);
  }
  if (/^-?[1-9]\d{0,2}([.,])\d{3}$/.test(s)) return NaN;
  if (/^-?[1-9]\d{0,2}(\.\d{3}){2,}$|^-?[1-9]\d{0,2}(,\d{3}){2,}$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  return Number(s.replace(',', '.'));
}

const dos = (n: number) => String(n).padStart(2, '0');

/** AAAA-MM-DD, DD/MM/AAAA, fecha de Excel o solo el año. '' = no se entiende. */
export function leerFecha(c: Celda, fin = false): string | null {
  const s = String(c ?? '').trim();
  if (!s) return null;
  if (/^(19|20)\d{2}$/.test(s)) return fin ? `${s}-12-31` : `${s}-01-01`;
  let a = 0; let m = 0; let d = 0;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (iso) [a, m, d] = iso.slice(1).map(Number);
  else if (local) [d, m, a] = local.slice(1).map(Number);
  else if (typeof c === 'number' && c > 10000 && c < 80000) {
    // Excel guarda las fechas como días desde 1899-12-30.
    const f = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000);
    [a, m, d] = [f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate()];
  }
  const f = new Date(a, m - 1, d);
  return a && f.getMonth() === m - 1 && f.getDate() === d ? `${a}-${dos(m)}-${dos(d)}` : '';
}

const ROMANOS = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

/** Acepta 1, T1, II, enero y las etiquetas de SIMEG: 2023-1, 2024-II. null = no se entiende. */
export function leerPeriodo(c: Celda, año: number | null, frecuencia: FrecuenciaIndicador): number | null {
  let s = normalizar(c);
  if (año && s.startsWith(String(año))) s = s.slice(4).replace(/^[\s\-/.]+/, '');
  if (!s) return frecuencia === 'anual' ? 1 : null;
  if (frecuencia === 'mensual') {
    const mes = MESES.findIndex(m => s === normalizar(m) || s === normalizar(m).slice(0, 3));
    if (mes >= 0) return mes + 1;
  }
  const romano = ROMANOS.indexOf(s);
  if (romano >= 0) return romano + 1;
  const n = /^[a-z]?0*(\d{1,2})$/.exec(s);
  return n ? Number(n[1]) : null;
}

function leerFormula(c: Celda): FormulaIndicador | null {
  const s = normalizar(c).replace(/\s|[()]/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/op1/g, 'a').replace(/op2/g, 'b');
  if (s in FORMULAS) return s as FormulaIndicador;
  // Sin paréntesis, a-b/b*100 solo puede venir de la variación.
  const escritas: Record<string, FormulaIndicador> = {
    a: 'valor', 'a/b*100': 'porcentaje', 'a*100/b': 'porcentaje', 'a/b': 'razon', 'a-b/b*100': 'variacion', 'a-b': 'diferencia',
  };
  return escritas[s] ?? null;
}

/** Nombre completo, código (A-GT) si es de un solo proceso, o nombre sin el código. */
function buscarProceso(c: Celda, procesos: Proceso[]): Proceso | null {
  const s = normalizar(c);
  if (!s) return null;
  const exacto = procesos.find(p => normalizar(p.nombre) === s);
  if (exacto) return exacto;
  const partes = procesos.filter(p => {
    const [codigo, ...nombre] = normalizar(p.nombre).split(' - ');
    return codigo === s || nombre.join(' - ') === s;
  });
  return partes.length === 1 ? partes[0] : null;
}

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

async function leerHojas(archivos: File[]): Promise<Fila[][]> {
  const XLSX = await import('xlsx');
  const hojas: Fila[][] = [];
  for (const archivo of archivos) {
    const datos = await archivo.arrayBuffer();
    let libro;
    if (/\.(csv|txt)$/i.test(archivo.name)) {
      // Excel en español guarda CSV en Windows-1252; si no es UTF-8 válido, es eso.
      let contenido: string;
      try { contenido = new TextDecoder('utf-8', { fatal: true }).decode(datos); }
      catch { contenido = new TextDecoder('windows-1252').decode(datos); }
      // raw: no interpretar números ni fechas; lo hacen leerNumero y leerFecha.
      libro = XLSX.read(contenido, { type: 'string', raw: true });
    } else {
      libro = XLSX.read(datos, { cellNF: true });
    }
    for (const nombre of libro.SheetNames) {
      const hoja = libro.Sheets[nombre];
      for (const [ref, celda] of Object.entries(hoja) as [string, { t?: string; v: number; z?: unknown }][]) {
        // 85 % en una celda con formato de porcentaje está guardado como 0,85.
        if (ref[0] !== '!' && celda.t === 'n' && String(celda.z ?? '').includes('%')) {
          celda.v = Math.round(celda.v * 1e8) / 1e6;
        }
      }
      const matriz = XLSX.utils.sheet_to_json<Celda[]>(hoja, { header: 1, raw: true, defval: null, blankrows: true });
      const encabezado = (matriz[0] ?? []).map(h => normalizar(h).replace(/ /g, '_'));
      if (!encabezado.includes('codigo')) continue;
      hojas.push(matriz.slice(1).map((celdas, k) => ({
        ...Object.fromEntries(encabezado.map((h, j) => [h, celdas[j]] as [string, Celda]).filter(([h]) => h)),
        __fila: k + 2,
      })));
    }
  }
  return hojas.map(h => h.filter(f => Object.entries(f).some(([k, v]) => k !== '__fila' && texto(v))));
}

export async function leerArchivos(archivos: File[], datos: {
  existentes: Indicador[]; procesos: Proceso[]; personas: Profile[]; cierres: CierreIndicadores[];
}): Promise<Carga> {
  const hojas = await leerHojas(archivos);
  const deMediciones = (h: Fila[]) => h.length > 0 && 'periodo' in h[0] && 'valor_1' in h[0];
  const deIndicadores = (h: Fila[]) => h.length > 0 && 'nombre' in h[0] && 'formula' in h[0];
  const filasMed = hojas.filter(deMediciones).flat();
  const filasInd = hojas.filter(deIndicadores).flat();
  if (!filasInd.length && !filasMed.length) {
    throw new Error('No se encontraron filas de indicadores ni de mediciones. Usa los encabezados de la plantilla.');
  }

  const carga: Carga = { indicadores: [], mediciones: [], nuevos: 0, errores: [], avisos: [] };
  const correos = new Map(datos.personas.map(p => [p.email.toLowerCase(), p.id]));
  type FichaCarga = Pick<Indicador, 'frecuencia' | 'formula' | 'variables' | 'vigencia_inicio' | 'vigencia_fin'>;
  const fichas = new Map<string, FichaCarga>(datos.existentes.map(i => [i.codigo, i]));
  const vistos = new Set<string>();
  /** Con la ficha rechazada, sus mediciones repetirían el mismo error. */
  const rechazados = new Set<string>();

  for (const f of filasInd) {
    const fila = Number(f.__fila);
    const problemas: string[] = [];
    const codigo = (texto(f.codigo) ?? '').toUpperCase();
    if (!codigo) problemas.push('falta el código');
    else if (vistos.has(codigo)) problemas.push(`el código ${codigo} está repetido`);
    vistos.add(codigo);
    if (!texto(f.nombre)) problemas.push('falta el nombre');
    const proceso = buscarProceso(f.proceso, datos.procesos);
    if (!proceso) problemas.push(`el proceso «${f.proceso ?? ''}» no existe o no es único en la estructura organizacional`);
    const formula = leerFormula(f.formula);
    if (!formula) problemas.push(`la fórmula «${f.formula ?? ''}» no es válida (${Object.keys(FORMULAS).join(', ')})`);
    const variables = serie('variable').map(c => texto(f[c]));
    const usadas = variables.filter((v): v is string => !!v);
    if (variables.slice(0, usadas.length).some(v => !v)) problemas.push('hay una variable vacía antes de otra con nombre');
    if (formula && (usadas.length < FORMULAS[formula].min || usadas.length > FORMULAS[formula].max)) {
      problemas.push(`la fórmula ${formula} no admite ${usadas.length} variables`);
    }
    const frecuencia = normalizar(f.frecuencia) as FrecuenciaIndicador;
    if (!(frecuencia in FRECUENCIAS)) problemas.push(`la frecuencia «${f.frecuencia ?? ''}» no es válida (${Object.keys(FRECUENCIAS).join(', ')})`);
    const sentido = normalizar(f.sentido) || 'mayor';
    if (sentido !== 'mayor' && sentido !== 'menor') problemas.push('el sentido debe ser mayor o menor');
    const meta = leerNumero(f.meta);
    if (meta === null) problemas.push('falta la meta');
    else if (Number.isNaN(meta)) problemas.push(`la meta «${f.meta}» no es un número claro`);
    const inicio = leerFecha(f.vigencia_inicio);
    const fin = leerFecha(f.vigencia_fin, true);
    if (!inicio) problemas.push('falta la fecha de inicio de la vigencia o no es válida');
    if (fin === '') problemas.push('la fecha final de la vigencia no es válida');
    if (inicio && fin && fin < inicio) problemas.push('la vigencia termina antes de empezar');
    const activo = normalizar(f.activo);
    if (!['', 'si', 'no', 'true', 'false', '1', '0', 'activo', 'inactivo'].includes(activo)) problemas.push('activo debe ser sí o no');
    const correo = texto(f.responsable_correo)?.toLowerCase();

    if (problemas.length || !proceso || !formula || !inicio) {
      carga.errores.push({ hoja: 'Indicadores', fila, texto: problemas.join('; ') });
      rechazados.add(codigo);
      continue;
    }
    if (correo && !correos.has(correo)) {
      carga.avisos.push({ hoja: 'Indicadores', fila, texto: `${correo} no tiene cuenta en GestiNOVA; el indicador queda sin asignarle responsable` });
    }
    if (!fichas.has(codigo)) carga.nuevos += 1;
    fichas.set(codigo, { frecuencia, formula, variables: usadas, vigencia_inicio: inicio, vigencia_fin: fin });
    carga.indicadores.push({
      fila, codigo, proceso_id: proceso.id, nombre: texto(f.nombre), descripcion: texto(f.descripcion),
      proposito: texto(f.proposito), formula, variables: usadas,
      // En blanco solo se supone «%» donde la fórmula da un porcentaje.
      unidad: texto(f.unidad) ?? (formula === 'porcentaje' || formula === 'variacion' ? '%' : ''),
      sentido, frecuencia, meta, responsable_id: (correo && correos.get(correo)) || null,
      vigencia_inicio: inicio, vigencia_fin: fin, activo: !['no', 'false', '0', 'inactivo'].includes(activo),
    });
  }

  const periodosVistos = new Set<string>();
  const hoy = getTodayInColombia();
  for (const f of filasMed) {
    const fila = Number(f.__fila);
    const problemas: string[] = [];
    const codigo = (texto(f.codigo) ?? '').toUpperCase();
    if (rechazados.has(codigo)) continue;
    const ficha = fichas.get(codigo);
    if (!ficha) {
      carga.errores.push({ hoja: 'Mediciones', fila, texto: codigo ? `no existe un indicador con código ${codigo}` : 'falta el código' });
      continue;
    }
    const añoTexto = texto(f.ano) ?? /^(\d{4})\b/.exec(String(f.periodo ?? '').trim())?.[1] ?? '';
    const año = /^20\d{2}$/.test(añoTexto) ? Number(añoTexto) : null;
    if (!año) problemas.push('falta el año o no es válido');
    const { n } = FRECUENCIAS[ficha.frecuencia];
    const periodo = leerPeriodo(f.periodo, año, ficha.frecuencia);
    if (!periodo || periodo > n) {
      problemas.push(`el periodo «${f.periodo ?? ''}» no es válido: un indicador ${ficha.frecuencia} va de 1 a ${n}`);
    } else if (año) {
      const etiqueta = etiquetaPeriodo(ficha.frecuencia, año, periodo);
      const clave = `${codigo}|${año}|${periodo}`;
      if (periodosVistos.has(clave)) problemas.push(`${etiqueta} está repetido para ${codigo}`);
      periodosVistos.add(clave);
      const p = fechasPeriodo(ficha.frecuencia, año, periodo);
      if (p.inicio > hoy) problemas.push(`${etiqueta} aún no ha comenzado`);
      if (!enVigencia(ficha, p.inicio, p.fin)) problemas.push(`${etiqueta} está fuera de la vigencia del indicador`);
      if (estaCerrado(datos.cierres, año, p.semestre)) problemas.push(`el semestre ${año}-${p.semestre} está cerrado`);
    }
    const marca = normalizar(f.no_aplica);
    if (!['', 'si', 'no', 'true', 'false', '1', '0', 'x'].includes(marca)) problemas.push('no_aplica debe ser sí o no');
    const noAplica = ['si', 'true', '1', 'x'].includes(marca);
    const celdas = serie('valor').map(c => leerNumero(f[c]));
    const valores = celdas.slice(0, ficha.variables.length);
    if (noAplica) {
      if (celdas.some(v => v !== null)) problemas.push('un periodo que no aplica no lleva datos');
    } else if (valores.some(v => v === null)) problemas.push(`faltan datos: el indicador usa ${ficha.variables.length}`);
    else if (valores.some(v => Number.isNaN(v))) problemas.push('un dato no es un número claro (escribe 1234 o 4,48, sin punto de miles)');
    else if (calcular(ficha.formula, valores as number[]) === null) problemas.push('el segundo dato es 0 y es el divisor de la fórmula (si no hubo qué medir, escribe sí en no_aplica)');
    if (!noAplica && celdas.slice(ficha.variables.length).some(v => v !== null)) problemas.push(`sobran datos: el indicador usa ${ficha.variables.length}`);
    const meta = leerNumero(f.meta);
    if (Number.isNaN(meta)) problemas.push(`la meta «${f.meta}» no es un número claro`);
    const soporte = texto(f.soporte);
    if (soporte && !/^https?:\/\//i.test(soporte)) problemas.push('el soporte debe ser un enlace https://');

    if (problemas.length) {
      carga.errores.push({ hoja: 'Mediciones', fila, texto: problemas.join('; ') });
      continue;
    }
    carga.mediciones.push({
      fila, codigo, año, periodo, valores: noAplica ? [] : valores, no_aplica: noAplica, meta, interpretacion: texto(f.interpretacion),
      observaciones: texto(f.observaciones), acciones: texto(f.acciones), analista: texto(f.responsable_analisis), soporte,
    });
  }
  return carga;
}

// ---------------------------------------------------------------------------
// Plantilla y exportación
// ---------------------------------------------------------------------------

async function descargar(nombre: string, hojas: [string, Celda[][]][]) {
  const XLSX = await import('xlsx');
  const libro = XLSX.utils.book_new();
  for (const [titulo, filas] of hojas) {
    const hoja = XLSX.utils.aoa_to_sheet(filas);
    hoja['!cols'] = filas[0].map(c => ({ wch: /nombre|variable|descripcion|proposito|interpret|observ|acciones|Qué|proceso/.test(String(c)) ? 36 : 16 }));
    XLSX.utils.book_append_sheet(libro, hoja, titulo);
  }
  XLSX.writeFile(libro, nombre);
}

export const descargarPlantilla = (procesos: Proceso[]) => descargar('Plantilla_indicadores.xlsx', [
  ['Indicadores', [COL_INDICADORES]],
  ['Mediciones', [COL_MEDICIONES]],
  ['Instrucciones', [
    ['Columna', 'Qué escribir'],
    ['codigo', 'Obligatorio. Identifica el indicador y lo une con sus mediciones (p. ej. IND-001 o el número de SIMEG). Si ya existe, se actualiza.'],
    ['proceso', 'Obligatorio. Igual que en la lista de abajo.'],
    ['formula', `Obligatorio. ${Object.entries(FORMULAS).map(([k, v]) => `${k} = ${v.etiqueta}`).join(' | ')}`],
    ['variable_1 … variable_6', 'Nombre de cada dato, en el orden de la fórmula. En A ÷ B, variable_1 es A y variable_2 es B.'],
    ['sentido', 'mayor (es mejor si sube) o menor (es mejor si baja). Vacío = mayor.'],
    ['frecuencia', Object.keys(FRECUENCIAS).join(', ')],
    ['meta', 'Obligatorio en Indicadores. En Mediciones es la meta de ese periodo; vacío = la del indicador.'],
    ['responsable_correo', 'Correo institucional. Debe tener cuenta en GestiNOVA; si no, queda por asignar.'],
    ['vigencia_inicio, vigencia_fin', 'AAAA-MM-DD o DD/MM/AAAA. El final es opcional.'],
    ['activo', 'sí o no. Vacío = sí.'],
    ['periodo', 'Número dentro del año: 1 o 2 en los semestrales, 1 a 4 en los trimestrales… También se acepta 2023-1 o 2024-II.'],
    ['valor_1 … valor_6', 'Los datos, no el resultado: GestiNOVA lo calcula. Decimales con coma o punto, sin separador de miles.'],
    ['no_aplica', 'sí cuando en el periodo no hubo qué medir (total 0): deja los valores vacíos y explica por qué en interpretacion.'],
    ['CSV', 'También se aceptan dos archivos CSV, uno por hoja, con estos mismos encabezados.'],
    [], ['Procesos disponibles'], ...procesos.map(p => [p.nombre]),
  ]],
]);

export const exportarIndicadores = (lista: Indicador[]) => descargar(`Indicadores_${getTodayInColombia()}.xlsx`, [
  ['Indicadores', [COL_INDICADORES, ...lista.map(i => [i.codigo, i.proceso.nombre, i.nombre, i.descripcion, i.proposito,
    i.formula, ...serie('').map((_, k) => i.variables[k] ?? null), i.unidad, i.sentido, i.frecuencia, Number(i.meta),
    i.responsable?.email, i.vigencia_inicio, i.vigencia_fin, i.activo ? 'sí' : 'no'])]],
  // Las tres últimas son informativas: la carga las ignora.
  ['Mediciones', [[...COL_MEDICIONES, 'indicador', 'resultado', 'cumplimiento'], ...lista.flatMap(i => i.mediciones.map(m => [
    i.codigo, m.año, m.periodo, ...serie('').map((_, k) => (m.valores[k] === undefined ? null : Number(m.valores[k]))),
    m.no_aplica ? 'sí' : null, Number(m.meta), m.interpretacion, m.observaciones, m.acciones, m.analista, m.soporte,
    i.nombre, m.resultado, m.cumplimiento]))]],
]);
