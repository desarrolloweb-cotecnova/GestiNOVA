// Acta en PDF (tamaño Carta). jsPDF se carga solo al descargar: pesa ~400 kB.
import type { RowInput } from 'jspdf-autotable';
import { ACCIONES, ETAPAS, NIVELES, fechaHora, firmasDeActa, nota, pesosDe } from '@/lib/desempeno';
import { formatDate } from '@/lib/dateUtils';
import type { CalculoDesempeno, EtapaDesempeno, EvaluacionCompleta, EventoDesempeno } from '@/types/types';

const VERDE: [number, number, number] = [0, 96, 47];
const GRIS: [number, number, number] = [82, 82, 82];
const MARGEN = 15;

const logo = () => new Promise<HTMLImageElement | null>(ok => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => ok(null); // sin logo el acta sigue siendo válida
  img.src = '/apple-touch-icon.png';
});

const num = (n: number | null) => (n == null ? '-' : Number(n).toLocaleString('es-CO'));
const texto = (t: string | null) => t?.trim() || 'Sin registrar';

export async function generarActaPdf(e: EvaluacionCompleta, etapa: EtapaDesempeno, calculo: CalculoDesempeno | null) {
  const [{ default: jsPDF }, { default: autoTable }, imagen] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), logo(),
  ]);
  const doc = new jsPDF({ format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  let y = 14;

  if (imagen) doc.addImage(imagen, 'PNG', MARGEN, 10, 16, 16);
  doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...GRIS);
  doc.text('Corporación de Estudios Tecnológicos del Norte del Valle - COTECNOVA', MARGEN + 20, y);
  doc.setFontSize(13).setTextColor(...VERDE);
  doc.text(ETAPAS[etapa - 1].acta, MARGEN + 20, y + 6);
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS);
  doc.text(`Evaluación de Desempeño · Periodo ${e.periodo.nombre}`, MARGEN + 20, y + 11);
  y = 32;

  const tabla = (head: string[] | null, body: RowInput[], anchos: Record<number, number> = {}) => {
    autoTable(doc, {
      startY: y, head: head ? [head] : undefined, body, theme: 'grid',
      margin: { left: MARGEN, right: MARGEN, bottom: 18 },
      styles: { fontSize: 8, cellPadding: 1.8, textColor: 30, overflow: 'linebreak' },
      headStyles: { fillColor: VERDE, textColor: 255 },
      columnStyles: Object.fromEntries(Object.entries(anchos).map(([i, w]) => [i, { cellWidth: w }])),
      rowPageBreak: 'avoid',
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  };
  const titulo = (t: string) => {
    if (y > alto - 40) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...VERDE).text(t, MARGEN, y);
    y += 3;
  };
  const negrita = (t: string) => ({ content: t, styles: { fontStyle: 'bold' as const } });

  const firmas = firmasDeActa(e, e.eventos, etapa);
  // El jefe pudo cambiar después: en el acta va quien la firmó.
  tabla(null, [
    [negrita('Colaborador'), e.evaluado_nombre, negrita('Cargo'), e.evaluado_cargo ?? '-'],
    [negrita('Jefe inmediato'), firmas.jefe?.nombre ?? e.jefe_nombre, negrita('Cargo'), (firmas.jefe ? firmas.jefe.cargo : e.jefe_cargo) ?? '-'],
    [negrita('Proceso'), e.proceso_nombre ?? '-', negrita('Vigencia'), `${formatDate(e.periodo.fecha_inicio)} - ${formatDate(e.periodo.fecha_fin)}`],
  ], { 0: 27, 2: 20 });

  const plazo = (f: string | null) => (f ? `\nPlazo: ${formatDate(f)}` : '');
  if (etapa === 1) {
    titulo('Plan Operativo de Desempeño');
    tabla(['N.°', 'Compromiso', 'Meta o resultado esperado', 'Evidencia esperada', 'Peso'],
      e.compromisos.map((c, i) => [i + 1, c.descripcion + plazo(c.fecha_limite), c.meta, c.evidencia_esperada, `${c.peso} %`]), { 0: 10, 4: 14 });
    if (e.aplica_kpi) {
      titulo('KPI del área o proceso');
      tabla(['Indicador', 'Fórmula', 'Meta', 'Peso'],
        e.kpis.map(k => [k.nombre, k.formula, `${k.sentido === 'mayor' ? 'Mínimo' : 'Máximo'} ${num(k.meta)} ${k.unidad}`, `${k.peso} %`]), { 2: 35, 3: 14 });
    }
    titulo('Potencialidades a desarrollar');
    tabla(['Categoría', 'Potencialidad', 'Compromiso de mejora'],
      e.potencialidades.map(p => [p.concepto.categoria, `${p.concepto.nombre}\n${p.concepto.definicion}`, p.accion_mejora]), { 0: 24, 1: 70 });
    const w = pesosDe(e.periodo, e.aplica_kpi);
    titulo('Cómo se calificará');
    tabla(null, [[`Plan Operativo de Desempeño ${w.compromisos} %${e.aplica_kpi ? `, KPI ${w.kpi} %` : ''}, potencialidades ${w.potencialidades} %. `
      + `Calificación del jefe inmediato ${100 - e.periodo.peso_coevaluacion} % y autoevaluación ${e.periodo.peso_coevaluacion} %. `
      + 'Niveles: destacado de 90 a 100, satisfactorio de 66 a 89,9 y no satisfactorio por debajo de 66.']]);
  }

  const evidencias = (id: string) => e.evidencias
    .filter(v => v.compromiso_id === id && v.etapa <= etapa)
    .map(v => `${v.descripcion}${v.enlace ? ` (${v.enlace})` : ''}`).join('\n') || 'Sin evidencias';

  if (etapa === 2) {
    titulo('Seguimiento del Plan Operativo de Desempeño');
    tabla(['Compromiso y meta', 'Peso', 'Avance', 'Evidencias', 'Observación'], [
      ...e.compromisos.map(c => [`${c.descripcion}\nMeta: ${c.meta}`, `${c.peso} %`, `${num(c.avance_intermedio)} %`, evidencias(c.id), c.observacion_intermedia ?? '']),
      [negrita('Avance ponderado'), '', negrita(`${nota(calculo?.compromisos_intermedio)} %`), '', ''],
    ], { 0: 55, 1: 14, 2: 16 });
    if (e.aplica_kpi) {
      titulo('KPI del área o proceso');
      tabla(['Indicador', 'Meta', 'Resultado', 'Cumplimiento', 'Observación'],
        e.kpis.map(k => [k.nombre, `${num(k.meta)} ${k.unidad}`, `${num(k.resultado_intermedio)} ${k.unidad}`, `${num(k.cumplimiento_intermedio)} %`, k.observacion_intermedia ?? '']));
    }
    titulo('Potencialidades a desarrollar');
    tabla(['Potencialidad', 'Compromiso de mejora', 'Progreso observado'],
      e.potencialidades.map(p => [p.concepto.nombre, p.accion_mejora, texto(p.observacion_intermedia)]), { 0: 45 });
    titulo('Conclusiones');
    tabla(null, [
      [negrita('Conclusiones del seguimiento'), texto(e.conclusiones_intermedia)],
      [negrita('Acuerdos y acciones'), texto(e.acuerdos_intermedia)],
    ], { 0: 45 });
  }

  if (etapa === 3) {
    titulo('Resultados del Plan Operativo de Desempeño');
    tabla(['Compromiso y meta', 'Peso', 'Jefe', 'Autoeval.', 'Evidencias', 'Observación'],
      e.compromisos.map(c => [`${c.descripcion}\nMeta: ${c.meta}`, `${c.peso} %`, `${num(c.cumplimiento_jefe)} %`,
        c.cumplimiento_auto == null ? '-' : `${num(c.cumplimiento_auto)} %`, evidencias(c.id), c.observacion_final ?? '']), { 0: 50, 1: 14, 2: 15, 3: 17 });
    if (e.aplica_kpi) {
      titulo('KPI del área o proceso');
      tabla(['Indicador', 'Meta', 'Resultado', 'Cumplimiento', 'Observación'],
        e.kpis.map(k => [k.nombre, `${num(k.meta)} ${k.unidad}`, `${num(k.resultado_final)} ${k.unidad}`, `${num(k.cumplimiento_final)} %`, k.observacion_final ?? '']));
    }
    titulo('Potencialidades desarrolladas (de 1 a 5)');
    tabla(['Potencialidad', 'Compromiso de mejora', 'Jefe', 'Autoeval.', 'Observación'],
      e.potencialidades.map(p => [p.concepto.nombre, p.accion_mejora, num(p.valor_jefe), num(p.valor_auto), p.observacion_final ?? '']), { 0: 40, 2: 14, 3: 17 });
    if (calculo) {
      const w = pesosDe(e.periodo, e.aplica_kpi);
      titulo('Calificación');
      tabla(['Componente', 'Peso', 'Jefe (90°)', 'Autoevaluación (180°)'], [
        ['Plan Operativo de Desempeño', `${w.compromisos} %`, nota(calculo.compromisos_jefe), nota(calculo.compromisos_auto)],
        ...(e.aplica_kpi ? [['KPI', `${w.kpi} %`, nota(calculo.kpi_final), nota(calculo.kpi_final)]] : []),
        ['Potencialidades', `${w.potencialidades} %`, nota(calculo.potencialidades_jefe), nota(calculo.potencialidades_auto)],
        [negrita('Total'), negrita('100 %'), negrita(nota(calculo.nota_jefe)), negrita(nota(calculo.nota_auto))],
        [negrita(`Calificación definitiva: ${nota(e.resultado)}   Nivel: ${e.nivel ? NIVELES[e.nivel].etiqueta : '-'}`), '', '',
          e.coevaluacion_omitida ? 'Sin autoevaluación' : `Jefe ${100 - e.periodo.peso_coevaluacion} % + autoevaluación ${e.periodo.peso_coevaluacion} %`],
      ], { 0: 90 });
    }
    titulo('Conclusiones');
    tabla(null, [
      [negrita('Síntesis de resultados'), texto(e.sintesis_resultados)],
      [negrita('Fortalezas'), texto(e.fortalezas)],
      [negrita('Aspectos a mejorar'), texto(e.aspectos_mejorar)],
      [negrita('Necesidades de formación'), texto(e.necesidades_formacion)],
      [negrita('Observaciones generales'), texto(e.observaciones_finales)],
    ], { 0: 45 });
  }

  titulo('Firmas electrónicas');
  const firma = (papel: string, nombre: string, v: EventoDesempeno | null) => {
    if (!v) return [papel, nombre, 'Pendiente', '', ''];
    const sinFirma = v.accion === 'cierre_sin_firma';
    return [papel, sinFirma ? nombre : v.nombre, sinFirma ? `No firmó. Cerrada por ${v.nombre}` : ACCIONES[v.accion], fechaHora(v.created_at), v.comentario ?? ''];
  };
  tabla(['Papel', 'Nombre', 'Firma', 'Fecha y hora', 'Comentario'], [
    firma('Jefe inmediato', e.jefe_nombre, firmas.jefe), firma('Colaborador', e.evaluado_nombre, firmas.colaborador),
    // Revisión del resultado, si la hubo
    ...(etapa === 3 ? e.eventos.filter(v => v.accion === 'solicita_revision' || v.accion === 'confirma_resultado')
      .map(v => ['Revisión', v.nombre, ACCIONES[v.accion], fechaHora(v.created_at), v.comentario ?? '']) : []),
  ], { 0: 25, 3: 32 });

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(7).setTextColor(...GRIS);
    doc.text('Firmada en GestiNOVA con cuenta institucional y verificación en dos pasos. Información personal: uso restringido.', MARGEN, alto - 9);
    doc.text(`Página ${i} de ${paginas}`, ancho - MARGEN, alto - 9, { align: 'right' });
  }
  doc.save(`Evaluacion_${e.periodo.nombre}_acta${etapa}_${e.evaluado_nombre}.pdf`.replace(/[^\p{L}\p{N}_.-]+/gu, '_'));
}
