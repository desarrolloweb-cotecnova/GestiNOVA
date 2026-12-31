// Textos del botón de ayuda de cada página del panel (components/common/AyudaPagina.tsx).
// Toda ruta nueva de `panelRoutes` lleva aquí su entrada, con la misma ruta que en
// routes.tsx (incluidos los parámetros `:id`). Si cambia lo que hace una página, se
// actualiza también su ayuda y, si lo tiene, el manual del módulo (docs/manuales/).
import { matchPath } from 'react-router-dom';
import type { UserRole } from '@/types/types';

/** Datos de la persona con los que se decide qué líneas le sirven. */
export interface LectorAyuda {
  role: UserRole;
  gestionaDesempeno: boolean;
}

/** A quién le sirve una línea. Es solo para no mostrar de más; los permisos reales están en RLS. */
type Publico = (l: LectorAyuda) => boolean;
const accesoTotal: Publico = l => l.role === 'rector' || l.role === 'admin';
const planeador: Publico = l => accesoTotal(l) || l.role === 'admin_di';
const planeadorOLider: Publico = l => planeador(l) || l.role === 'lider';
const soloLider: Publico = l => l.role === 'lider';
const soloRector: Publico = l => l.role === 'rector';
const talentoHumano: Publico = l => l.gestionaDesempeno;

type Linea = string | { texto: string; para: Publico };

interface Ayuda {
  /** Solo si el título del encabezado no distingue la página (las de detalle). */
  titulo?: string;
  descripcion: string;
  acciones: Linea[];
  consejos?: Linea[];
}

const AYUDAS: Record<string, Ayuda> = {
  '/panel': {
    descripcion: 'Resume lo que tienes pendiente y lleva a las tareas que necesitan tu atención.',
    acciones: [
      'Ver cuántas tareas tienes, su ejecución promedio, las que vencen en los próximos 7 días y las vencidas.',
      'Abrir desde «Requieren atención» las tareas más urgentes.',
      { texto: 'Comparar la ejecución de los procesos con lo proyectado a la fecha.', para: planeadorOLider },
      { texto: 'Ver los avances que esperan la revisión de dirección.', para: accesoTotal },
    ],
    consejos: [
      'La campana avisa cuando te asignan una tarea, un indicador o hay novedades en tu evaluación.',
      { texto: 'Un proceso está al día si su diferencia con lo proyectado no pasa del 5 %. Hasta el 20 % es atraso leve; por encima, atraso.', para: planeadorOLider },
    ],
  },
  '/panel/mapa-procesos': {
    descripcion: 'Muestra los procesos de la institución, las personas de cada uno y sus planes de acción.',
    acciones: [
      'Elegir el eje, luego el macroproceso y después el proceso.',
      'Consultar los colaboradores del proceso seleccionado.',
      'Desplegar sus planes de acción para ver metas, tareas, responsables y ejecución.',
    ],
    consejos: [
      'Esta página es solo de consulta.',
      { texto: 'Los procesos se crean y editan en Configuración → Estructura organizacional.', para: accesoTotal },
    ],
  },
  '/panel/planeacion': {
    descripcion: 'Contiene el plan de acción anual de cada proceso, organizado en proyectos, estrategias, actividades y tareas.',
    acciones: [
      { texto: 'Crear el plan de un proceso con «Nuevo Periodo» y agregarle proyectos, estrategias y actividades.', para: planeador },
      { texto: 'Agregar y editar las tareas: responsables, recursos y meses en que se ejecutan.', para: planeador },
      { texto: 'Agregar y editar las tareas de los planes de tu proceso.', para: soloLider },
      'Elegir con qué se mide cada actividad: con sus tareas o con un plan operativo del mismo proceso y año.',
      'Cambiar el mes y el año de corte para ver lo ejecutado frente a lo proyectado.',
      'Descargar el plan en PDF.',
      { texto: 'Bloquear lo aprobado con el candado, para que nadie más lo modifique.', para: accesoTotal },
    ],
    consejos: [
      { texto: 'Las ponderaciones de cada nivel deben sumar 100 %.', para: planeador },
      'La ejecución sale de los avances registrados; no se escribe a mano.',
      'Pendiente es lo proyectado menos lo ejecutado. En rojo, el atraso pasa del 5 %.',
    ],
  },
  '/panel/planes-operativos': {
    descripcion: 'Reúne los planes que se siguen mes a mes, como relacionamiento, fortalecimiento del SGC y tratamiento de riesgos.',
    acciones: [
      'Filtrar por año y tipo de plan, y abrir uno con «Ejecutar».',
      { texto: 'Crear un plan: tipo, proceso, año y responsable.', para: planeador },
      { texto: 'Crear los planes de tu proceso.', para: soloLider },
      { texto: 'Definir los tipos de plan y los títulos de sus campos.', para: accesoTotal },
      { texto: 'Bloquear o eliminar un plan. Solo el Rector puede hacerlo.', para: soloRector },
    ],
    consejos: [
      'Una tarea aparece atrasada cuando lleva menos de la mitad de lo esperado al mes de corte.',
      'La ejecución del plan es el promedio de la ejecución de sus tareas.',
    ],
  },
  '/panel/planes-operativos/:planId': {
    titulo: 'Plan operativo',
    descripcion: 'Muestra las tareas del plan, los meses en que están programadas y lo reportado en cada uno.',
    acciones: [
      'Elegir el mes a reportar y registrar el avance de las tareas donde eres responsable.',
      'Desplegar una tarea para ver su meta, su indicador y los avances anteriores.',
      'Agregar el enlace de la evidencia de cada avance.',
      { texto: 'Agregar o editar tareas, si gestionas el plan.', para: planeadorOLider },
    ],
    consejos: [
      'Escribe solo lo ejecutado en ese mes, no el acumulado. La suma de la tarea no puede pasar de 100 %.',
      'Si en un mes no hubo avance, puedes registrar 0 % y explicar por qué.',
      'Un plan bloqueado solo se puede consultar.',
    ],
  },
  '/panel/tareas': {
    descripcion: 'Lista las tareas de los planes de acción donde eres responsable.',
    acciones: [
      'Registrar un avance: fecha, descripción, porcentaje, enlace de soporte y alertas.',
      'Ver los detalles de una tarea y los avances que ya tiene.',
      'Consultar tus tareas en el cronograma.',
      'Descargar tu informe de gestión en PDF, mensual o acumulado.',
    ],
    consejos: [
      'El porcentaje que registras se suma a los anteriores. El total no puede pasar de 100 %.',
      'Revisa el avance antes de guardarlo: desde esta página no se puede editar después.',
      'Las tareas de los planes operativos no aparecen aquí; están en Planes Operativos.',
    ],
  },
  '/panel/seguimiento': {
    descripcion: 'Permite revisar los avances registrados en cada tarea de los planes de acción.',
    acciones: [
      'Llegar a una tarea eligiendo periodo, proceso, proyecto, estrategia y actividad.',
      'Agregar, editar o eliminar avances.',
      'Escribir la revisión de dirección. Quien registró el avance recibe una notificación.',
      'Bloquear un avance revisado para que no se modifique.',
      'Exportar a Excel todos los avances del año.',
    ],
    consejos: ['Si no has elegido un periodo, el Excel sale con los avances del año en curso.'],
  },
  '/panel/reportes': {
    descripcion: 'Compara la ejecución de los planes de acción con lo proyectado, por proceso.',
    acciones: [
      'Filtrar por año, mes de corte y eje.',
      'Hacer clic en un proceso para ver sus proyectos, y en un proyecto para ver sus estrategias.',
      'Exportar el reporte a Excel o a PDF.',
    ],
    consejos: [
      'En rojo, atraso de más del 5 %; en amarillo, dentro del ±5 %; en verde, adelantado.',
      'Para el PDF se abre la ventana de impresión: elige «Guardar como PDF».',
    ],
  },
  '/panel/desempeno': {
    descripcion: 'Reúne las evaluaciones de desempeño del periodo que puedes consultar: la tuya, las de tu equipo y las que administras.',
    acciones: [
      'Abrir tu evaluación en «Mi evaluación» y ver en qué etapa va.',
      'Abrir las evaluaciones de las personas a tu cargo en «Mi equipo».',
      { texto: 'Consultar las evaluaciones de tu proceso en «Mi proceso».', para: soloLider },
      { texto: 'Crear el periodo: nombre, fechas límite y pesos de la calificación.', para: talentoHumano },
      { texto: 'Agregar colaboradores y definir su jefe inmediato y si se evalúan con KPI.', para: talentoHumano },
      { texto: 'Hacer seguimiento a las firmas y exportar los resultados a Excel.', para: talentoHumano },
    ],
    consejos: [
      'El ciclo tiene tres actas: compromisos, evaluación intermedia y evaluación final.',
      'Cada evaluación solo la ven el colaborador, su jefe inmediato, el líder del proceso, Talento Humano y el Rector.',
      { texto: 'Las fechas límite solo marcan las actas como vencidas; no impiden firmarlas.', para: talentoHumano },
      { texto: 'Los pesos no se pueden cambiar cuando ya hay actas firmadas.', para: talentoHumano },
    ],
  },
  '/panel/desempeno/:evaluacionId': {
    titulo: 'Evaluación de desempeño',
    descripcion: 'Es la evaluación de una persona. Cada etapa se diligencia, la firma el jefe inmediato y después el colaborador.',
    acciones: [
      'Etapa 1: acordar de 3 a 5 compromisos, de 1 a 5 potencialidades y los KPI, si aplican.',
      'Etapa 2: registrar el avance de los compromisos y las conclusiones del seguimiento.',
      'Etapa 3: calificar y hacer la autoevaluación. El resultado se calcula solo.',
      'Agregar evidencias a los compromisos, con descripción y enlace.',
      'Como jefe inmediato: firmar el acta y enviarla al colaborador.',
      'Como colaborador: aceptar y firmar, devolver para ajustes o firmar en desacuerdo.',
      'Descargar el acta en PDF cuando el jefe la haya firmado.',
      { texto: 'Cerrar un acta sin la firma del colaborador, omitir la autoevaluación o reabrir un acta, con el motivo.', para: talentoHumano },
      { texto: 'Resolver la revisión que pida un colaborador: confirmar el resultado o reabrir el acta.', para: soloRector },
    ],
    consejos: [
      'Guarda los cambios antes de firmar. La barra inferior avisa si hay cambios sin guardar.',
      'Los pesos de los compromisos deben sumar 100 %, y los de los KPI también.',
      'Si no estás de acuerdo con el resultado final, puedes pedir la revisión del Rector una sola vez.',
      'Todas las firmas y los cambios quedan en el historial.',
    ],
  },
  '/panel/indicadores': {
    descripcion: 'Lista los indicadores de los procesos con el resultado de cada periodo del año.',
    acciones: [
      'Registrar un periodo pendiente: haz clic en él o en «Registrar» del aviso superior.',
      'Buscar y filtrar por año, proceso o responsable. Con «A mi cargo» ves solo los tuyos.',
      'Hacer clic en Por registrar, Cumplen, En alerta o No cumplen para ver esos indicadores.',
      'Abrir un indicador para ver su ficha, su gráfica y el análisis de cada periodo.',
      'Exportar los indicadores a Excel desde el menú ⋯.',
      { texto: 'Si administras el módulo (Rector, Admin General o líder de Gestión de Calidad): crear indicadores, asignar responsables, importar desde un archivo y cerrar semestres.', para: l => accesoTotal(l) || soloLider(l) },
    ],
    consejos: [
      'Verde: cumple el 90 % o más de la meta. Amarillo: del 70 % al 89,9 %. Rojo: menos del 70 %.',
      'Registran los datos el responsable del indicador y el líder de su proceso. Los demás solo consultan.',
      'Cuando un semestre está cerrado, sus datos no se pueden cambiar.',
    ],
  },
  '/panel/indicadores/:indicadorId': {
    titulo: 'Detalle del indicador',
    descripcion: 'Muestra la ficha del indicador, su evolución y los datos y el análisis de cada periodo.',
    acciones: [
      'Consultar cómo se calcula, su meta, su frecuencia y quién responde por él.',
      'Comparar en la gráfica el resultado con la meta.',
      'Registrar o editar un periodo, si es tu indicador o lideras su proceso.',
      'Completar la interpretación y las acciones de un periodo que solo tiene datos.',
      { texto: 'Editar la ficha, si administras el módulo.', para: l => accesoTotal(l) || soloLider(l) },
    ],
    consejos: [
      'El resultado y el cumplimiento se calculan solos con los datos que escribes.',
      'Marca «No aplica» si en el periodo no hubo nada que medir y explica por qué. No afecta el cumplimiento.',
      'El soporte es un enlace, por ejemplo a un archivo de Drive.',
      { texto: 'Al cambiar la meta de la ficha, los periodos ya registrados conservan la suya.', para: l => accesoTotal(l) || soloLider(l) },
    ],
  },
  '/panel/configuracion/usuarios': {
    descripcion: 'Administra quién puede entrar a GestiNOVA y qué puede hacer.',
    acciones: [
      'Activar las cuentas pendientes y asignarles rol, proceso y cargo.',
      'Editar los datos de una persona con el lápiz.',
      'Restablecer la verificación en dos pasos de quien cambió o perdió el celular.',
      'Desactivar o eliminar una cuenta.',
      { texto: 'Dar el permiso de Talento Humano para administrar el módulo Desempeño.', para: soloRector },
    ],
    consejos: [
      'Las personas aparecen aquí después de iniciar sesión por primera vez con su cuenta @cotecnova.edu.co.',
      'Si alguien se retira, es mejor desactivar la cuenta que eliminarla.',
    ],
  },
  '/panel/configuracion/procesos': {
    descripcion: 'Administra los procesos de la institución, agrupados por eje y macroproceso.',
    acciones: [
      'Crear un proceso con «Nuevo proceso».',
      'Editar su nombre, eje, macroproceso y orden.',
      'Desactivar un proceso que ya no se usa.',
      'Eliminar un proceso que no tenga planes.',
    ],
    consejos: ['Si un proceso tiene planes de acción no se puede eliminar; desactívalo.'],
  },
  '/panel/configuracion/monitoreo': {
    descripcion: 'Muestra el consumo de la base de datos frente a los límites del plan contratado.',
    acciones: [
      'Ver el espacio usado, los usuarios registrados y las conexiones activas.',
      'Consultar qué tablas ocupan más espacio.',
      'Actualizar las cifras con «Refrescar datos».',
    ],
    consejos: ['Es información técnica de consulta. Si aparece una alerta, avisa a Gestión de TIC.'],
  },
  '/panel/perfil': {
    descripcion: 'Contiene tus datos en GestiNOVA.',
    acciones: [
      'Corregir tu nombre completo y tu cargo.',
      'Consultar el rol y el proceso que tienes asignados.',
      'Ir a la configuración de la verificación en dos pasos.',
    ],
    consejos: ['El rol y el proceso los cambia el Rector o el Admin General.'],
  },
  '/panel/seguridad': {
    descripcion: 'Administra la verificación en dos pasos que protege tu cuenta.',
    acciones: [
      'Comprobar que la verificación está activa.',
      'Configurarla en un celular nuevo con «Reconfigurar (nuevo dispositivo)».',
    ],
    consejos: [
      'Al reconfigurar, el código del celular anterior deja de funcionar.',
      'Si ya no tienes el celular anterior y no puedes entrar, pide al Rector o al Admin General que restablezca tu verificación.',
    ],
  },
};

export interface AyudaLista {
  titulo?: string;
  descripcion: string;
  acciones: string[];
  consejos: string[];
}

/** Ayuda de la página actual, solo con las líneas que le sirven a esa persona. */
export function getAyuda(pathname: string, lector: LectorAyuda): AyudaLista | null {
  const ruta = Object.keys(AYUDAS).find(r => matchPath(r, pathname));
  if (!ruta) return null;
  const { titulo, descripcion, acciones, consejos = [] } = AYUDAS[ruta];
  const visibles = (lineas: Linea[]) => lineas
    .filter(l => typeof l === 'string' || l.para(lector))
    .map(l => (typeof l === 'string' ? l : l.texto));
  return { titulo, descripcion, acciones: visibles(acciones), consejos: visibles(consejos) };
}
