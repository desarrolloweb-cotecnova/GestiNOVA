# Módulo Desempeño: cómo funciona

Recorrido por el módulo con pantallazos, para analizar su funcionamiento. Las imágenes salen de una copia
local de GestiNOVA con **personas y datos ficticios**; por eso las firmas tienen la fecha de la prueba.

El módulo está en el menú, después de **Seguimiento** (`/panel/desempeno`). Los detalles técnicos están en
[CLAUDE.md](../CLAUDE.md) §4 a §6.

![El Rector ve el módulo Desempeño después de Seguimiento](img/desempeno/01-menu-rector.png)

## 1. Resumen

Cada colaborador tiene una evaluación por periodo, con tres etapas. Cada etapa termina con un acta que firma
primero el jefe inmediato y después el colaborador. La siguiente etapa se abre cuando firman los dos.

| Etapa | Qué se hace | Quién escribe | Fecha límite propuesta |
|---|---|---|---|
| 1. Compromisos | Se pactan compromisos, KPI (solo jefes) y potencialidades | Colaborador y jefe | 28 de febrero |
| 2. Evaluación intermedia | Se registran avances, evidencias y conclusiones | Jefe; las evidencias, los dos | 15 de agosto |
| 3. Evaluación final | Calificación, autoevaluación, resultado y conclusiones | Jefe y colaborador, cada uno lo suyo | 15 de diciembre |

### Quién puede hacer qué

| Persona | Qué ve | Qué hace |
|---|---|---|
| Colaborador | Solo su evaluación | Pacta, aporta evidencias, se autoevalúa, firma o pide revisión |
| Jefe inmediato | Las de su equipo | Pacta, registra avances, califica, concluye y firma |
| Líder de proceso | Las de todo su proceso | Solo consulta, salvo que también sea el jefe inmediato |
| Talento Humano | Todas | Crea periodos y evaluaciones, reabre actas, cierra sin firma y omite autoevaluaciones; nunca en la suya |
| Rector | Todas | Lo mismo que Talento Humano, y es el único que resuelve revisiones |
| Admin General | Ninguna ajena | Solo participa si es colaborador evaluado o jefe inmediato |

## 2. Preparación del periodo

### 2.1 El Rector da el permiso de Talento Humano

En **Configuración → Usuarios**, al editar a la persona encargada. Solo el Rector ve este interruptor.

![Interruptor de Talento Humano al editar un usuario](img/desempeno/02-permiso-talento-humano.png)

### 2.2 Talento Humano crea el periodo

Se definen las fechas y los pesos. Las fechas límite marcan las actas vencidas, pero no bloquean el registro.
Los pesos dejan de poder cambiarse cuando se firma la primera acta.

![Formulario para crear el periodo 2027](img/desempeno/03-crear-periodo.png)

### 2.3 Talento Humano agrega a los colaboradores

El jefe inmediato aparece propuesto: el del periodo anterior o, si no hay, el líder del proceso. Se puede
cambiar. **KPI** se activa solo para jefes de área o de proceso. La evaluación de la persona de Talento Humano
la abre el Rector.

![Selección de colaboradores, jefe inmediato y KPI](img/desempeno/04-agregar-colaboradores.png)

El colaborador y su jefe reciben un aviso en la campana.

![Aviso que recibe el colaborador](img/desempeno/05-notificacion.png)

## 3. Etapa 1: compromisos

El colaborador y el jefe pueden agregar y editar mientras nadie haya firmado. Cada compromiso lleva meta,
evidencia esperada y peso.

![Formulario para agregar un compromiso](img/desempeno/06-agregar-compromiso.png)

Las potencialidades se eligen entre los 35 conceptos de la actividad del Colaborador Estrella, y se escribe
qué hará la persona para fortalecer cada una.

![Selección de una potencialidad](img/desempeno/07-agregar-potencialidad.png)

Para los jefes se agregan además los KPI. El sistema calcula el cumplimiento según si es mejor que el
resultado suba o baje.

![Formulario para agregar un KPI](img/desempeno/08-agregar-kpi.png)

Para firmar se exige:

- De 3 a 5 compromisos, con pesos que sumen 100 %.
- Al menos un KPI, con pesos que sumen 100 %, si la persona se evalúa con KPI.
- De 1 a 5 potencialidades.

![Compromisos y potencialidades pactados](img/desempeno/09-compromisos-pactados.png)

Cuando el jefe firma, el acta queda congelada. El colaborador puede aceptarla, devolverla para ajustes o
firmar en desacuerdo.

![Opciones de firma del colaborador](img/desempeno/10-firma-colaborador.png)

## 4. Etapa 2: evaluación intermedia

Los dos pueden agregar evidencias a cada compromiso, con un enlace opcional (por ejemplo, de Drive).

![El colaborador agrega una evidencia](img/desempeno/11-evidencia.png)

El jefe registra el avance de cada compromiso frente a la meta de todo el año. El sistema calcula el avance
ponderado.

![Avance registrado por el jefe](img/desempeno/12-avance-compromisos.png)

En los KPI, el jefe escribe el resultado a la fecha y el cumplimiento se calcula solo. En el ejemplo, una meta
de máximo 8 horas con un resultado de 10 da 80 %.

![Avance de los KPI de un jefe](img/desempeno/13-avance-kpi.png)

El acta termina con las conclusiones y los acuerdos para el segundo semestre.

![Conclusiones y acuerdos del seguimiento](img/desempeno/14-acta-seguimiento.png)

Si el colaborador no está de acuerdo, puede firmar dejando el motivo. La evaluación continúa y la constancia
queda en el historial y en el acta.

![Firma en desacuerdo](img/desempeno/15-firma-desacuerdo.png)

## 5. Etapa 3: evaluación final

El colaborador se autoevalúa: porcentaje de cumplimiento en los compromisos y de 1 a 5 en las potencialidades.

![Autoevaluación del colaborador en los compromisos](img/desempeno/16-autoevaluacion.png)

El jefe califica los mismos puntos y ve la autoevaluación al lado.

![Calificación del jefe en los compromisos](img/desempeno/17-calificacion-jefe.png)

![Calificación del jefe en las potencialidades](img/desempeno/18-calificacion-potencialidades.png)

### Cómo se calcula el resultado

| Componente | Con KPI (jefes) | Sin KPI |
|---|---|---|
| Plan Operativo de Desempeño (compromisos) | 60 % | 80 % |
| KPI | 20 % | No aplica |
| Potencialidades (cada punto vale 20) | 20 % | 20 % |

La calificación definitiva es 80 % del jefe inmediato y 20 % de la autoevaluación. Niveles: **destacado** desde
90, **satisfactorio** desde 66 y **no satisfactorio** por debajo de 66.

En el ejemplo, sin KPI:

| | Compromisos | Potencialidades | Total |
|---|---|---|---|
| Jefe | 95 × 50 % + 100 × 30 % + 75 × 20 % = **92,5** | (4 + 4) ÷ 2 × 20 = **80** | 92,5 × 80 % + 80 × 20 % = **90** |
| Autoevaluación | 100 × 50 % + 100 × 30 % + 75 × 20 % = **95** | (5 + 4) ÷ 2 × 20 = **90** | 95 × 80 % + 90 × 20 % = **94** |

Definitiva: 90 × 80 % + 94 × 20 % = **90,8, destacado**.

![Tabla de resultado](img/desempeno/19-resultado.png)

El jefe escribe las conclusiones. Todas son obligatorias, menos las observaciones generales.

![Conclusiones de la evaluación final](img/desempeno/20-conclusiones.png)

### Revisión del resultado

Con la evaluación cerrada, el colaborador puede pedir una revisión y explicar el motivo.

![Solicitud de revisión](img/desempeno/21-pedir-revision.png)

El Rector confirma el resultado o reabre el acta para corregirla. Si lo confirma, ya no se puede pedir otra
revisión de ese resultado.

![El Rector confirma el resultado](img/desempeno/22-confirmar-resultado.png)

Todas las firmas y cambios quedan en un historial que nadie puede modificar.

![Historial de la evaluación](img/desempeno/23-historial.png)

## 6. Actas y consultas

Cada acta se descarga en PDF, tamaño carta, desde que la firma el jefe.

![Acta final en PDF](img/desempeno/24-acta-pdf.png)

El jefe inmediato ve a su equipo. Si además es líder, tiene la pestaña de su proceso.

![Lista del jefe inmediato](img/desempeno/25-lista-jefe.png)

Talento Humano y el Rector ven a toda la institución y pueden descargar el consolidado en Excel, con
calificación, nivel, fortalezas, aspectos a mejorar y necesidades de formación.

![Lista de Talento Humano](img/desempeno/26-lista-talento-humano.png)

El Admin General entra al módulo, pero no ve evaluaciones ajenas.

![Vista del Admin General](img/desempeno/27-admin-general.png)

## 7. Situaciones especiales

| Situación | Qué se hace | Quién |
|---|---|---|
| El colaborador no quiere o no puede firmar | **Cerrar sin la firma**, con motivo | Talento Humano o Rector |
| El colaborador no se autoevalúa | **Omitir autoevaluación**: cuenta solo la nota del jefe | Talento Humano o Rector |
| Hay que corregir un acta firmada | **Reabrir acta**: esa y las siguientes se firman de nuevo; lo registrado se conserva | Talento Humano o Rector |
| Cambia el jefe inmediato | Se cambia desde la lista, mientras la evaluación no esté cerrada | Talento Humano o Rector |
| Se creó una evaluación por error | Se elimina, solo si no tiene ninguna firma | Talento Humano o Rector |

## 8. Puntos para analizar

Son comportamientos actuales que conviene confirmar con el uso:

1. El jefe y el colaborador ven la calificación del otro antes de firmar.
2. El líder de proceso ve todas las evaluaciones de su proceso, incluidas las de sus pares o superiores.
3. El resultado de los KPI es el mismo para el jefe y para la autoevaluación.
4. No hay recordatorios automáticos de las fechas límite; las actas solo se marcan como vencidas.
5. Las evidencias son enlaces: el archivo se guarda en Drive y sus permisos se manejan allí.
6. Los 35 conceptos de potencialidades no se editan desde la aplicación.
7. En la evaluación final se puede calificar aunque un compromiso no tenga evidencias.
