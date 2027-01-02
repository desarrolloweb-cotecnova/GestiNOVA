# HANDOFF — GestiNOVA

Documento de traspaso. Estado al **12 de diciembre de 2026**, preparado para
continuar el desarrollo desde la nueva cuenta de Claude
(`desarrolloweb@cotecnova.edu.co`), separada de las actividades de Rectoría.
**Actualización 22 de diciembre de 2026:** se añadieron las migraciones `00011`
(planes operativos), `00012` (proyectado por meses programados) y `00013` (actividades
medidas con un plan operativo); ver §1, §2, §3 y §5.4. Se añadió también el módulo
**Evaluación de Desempeño** (`00014`), ya aplicado en el proyecto `GestiNOVA` de Supabase.
**Actualización 26 de diciembre de 2026:** módulo **Indicadores** (`00015`), que reemplaza a SIMEG; la
migración está aplicada en Supabase desde el 28 de diciembre. Ese día se rediseñó con las premisas de Rectoría: sin pestañas,
administrado por Gestión de Calidad, asignación en bloque y periodos «No aplica».
**Actualización 31 de diciembre de 2026:** botón de ayuda en el encabezado de todas las páginas (`src/lib/ayuda.ts`) y
versión 1 de los manuales de usuario de Desempeño e Indicadores (`docs/manuales/`).

Arquitectura, comandos, esquema, roles y RLS: ver **[CLAUDE.md](CLAUDE.md)**.
Guía de puesta en marcha paso a paso: **[docs/MIGRACION.md](docs/MIGRACION.md)**.
Hallazgos de la revisión del código de Medo.dev: **[docs/REVISION_CODIGO.md](docs/REVISION_CODIGO.md)**.

> Fuentes de este documento: el código, las migraciones, los docs y el
> historial de git del repositorio (un único commit, `97a1f49`, del
> 2026-11-27), más el estado de GitHub (ejecuciones de Actions, ramas). Lo que
> no se puede confirmar desde el repositorio está marcado **por verificar**.

---

## 1. Estado de la aplicación

**El código está completo para la primera versión, pero GestiNOVA todavía no
está en producción** (por verificar en Supabase/Vercel, pero todo indica que la
infraestructura no se ha montado: ver §5). La primera vigencia que se cargará
es **2027**, arrancando vacía.

Verificado el 2026-12-12 en este repositorio: `pnpm typecheck` y `pnpm build`
pasan, y las 6 migraciones + las pruebas de permisos (`supabase/tests`, casos
T1–T21) se ejecutan con el resultado esperado sobre PostgreSQL 16 local.

| Módulo | Ruta | Estado |
|---|---|---|
| Login Google (@cotecnova.edu.co) + 2FA TOTP obligatorio | `/login`, `/auth/callback`, `/panel/seguridad` | ✅ Código listo — ⏳ falta configurar Google/MFA en Supabase |
| Caducidad de sesión a 8 h + aviso previo | (global) | ✅ En el cliente — ⚠️ falta el time-box en el servidor (§2) |
| Cuenta pendiente (cuentas nuevas inactivas) | (global) | ✅ Código listo |
| Inicio (mis tareas, vencimientos, ejecución por proceso) | `/panel` | ✅ Código listo |
| Mis Tareas (registro de avances, Gantt, informes PDF) | `/panel/tareas` | ✅ Código listo (pantalla heredada de Medo, corregida, no rediseñada) |
| Mapa de Procesos (personas y planes por eje/macroproceso/proceso) | `/panel/mapa-procesos` | ✅ Código listo |
| Planes de Acción (Periodo → Proyecto → Estrategia → Actividad → Tarea, bloqueo) | `/panel/planeacion` | ✅ Código listo (heredada, corregida) |
| Planes Operativos (formato único por fuente, avance mensual) | `/panel/planes-operativos` | ✅ Código listo — requiere `00011`–`00013` en la base de datos |
| Desempeño (evaluación de desempeño: compromisos, evaluación intermedia y final, actas PDF, Excel) | `/panel/desempeno` | ✅ Código listo y probado en local — `00014` aplicada (2026-12-22); guía con pantallazos en `docs/DESEMPENO.md` |
| Indicadores (fichas, mediciones con análisis, semáforo, cierres, carga desde Excel/CSV) | `/panel/indicadores` | ✅ Código listo y probado en local — `00015` aplicada (2026-12-28); ⏳ falta publicar el frontend y cargar los datos de SIMEG |
| Seguimiento (revisión de dirección, bloqueo de avances) | `/panel/seguimiento` | ✅ Código listo (heredada, corregida) |
| Reportes (ejecución vs. proyectado, PDF y Excel) | `/panel/reportes` | ✅ Código listo (heredada, corregida) |
| Configuración → Usuarios (activar, rol, proceso, reset 2FA, borrar) | `/panel/configuracion/usuarios` | ✅ Código listo — ⚠️ reset 2FA no cierra sesiones (§2) |
| Configuración → Estructura organizacional (procesos) | `/panel/configuracion/procesos` | ✅ Código listo (16 procesos sembrados) |
| Configuración → Monitoreo Supabase | `/panel/configuracion/monitoreo` | ✅ Código listo |
| Mi Perfil | `/panel/perfil` | ✅ Código listo |
| Notificaciones en la app (campana realtime + alerta diaria pg_cron) | (global) | ✅ Código listo — ⏳ pg_cron por activar |
| Ayuda de la página (según ruta y rol) | (global) | ✅ Código listo y probado en local |
| Keepalive (Vercel Cron + GitHub Actions) | `/api/keepalive` | ⚠️ Falla: faltan los secrets en GitHub (§5) |

**Ningún módulo se ha probado aún con el Supabase real** (Google + TOTP + RLS
con datos reales): es el siguiente hito.

---

## 2. Pendientes

### Configuración (fuera del código)
- [ ] **Toda la puesta en marcha de infraestructura** (Supabase, Google OAuth,
      Vercel, primer Rector, keepalive): ver §5 y `docs/MIGRACION.md`.
- [ ] **Secrets de GitHub Actions** `SUPABASE_URL` y `SUPABASE_ANON_KEY`: el
      workflow *Supabase keepalive* ha fallado en sus 7 ejecuciones
      (2026-12-04 a 2026-12-12) con "Faltan los secrets SUPABASE_URL y/o
      SUPABASE_ANON_KEY". Mientras no exista el proyecto de Supabase, se puede
      desactivar el workflow en GitHub → Actions para no acumular fallos.
- [ ] **Time-box de sesiones en el servidor**: Supabase → Authentication →
      Sessions → *Time-box user sessions* = `8 hours` (igual que el resto de la
      familia NOVA). Hoy el tope de 8 h solo lo aplica el navegador.
- [ ] Activar **pg_cron** (Database → Extensions) **antes** de aplicar `00005`,
      o volver a ejecutar su bloque final después; si no, no hay alertas de
      tareas por vencer.
- [x] Logo oficial a color e iconos (`public/Logo_GestiNOVA_Color.svg`,
      `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`).
- [ ] Logo oficial en versión clara: reemplazar `public/Logo_GestiNOVA_Verde.svg`
      (provisional; hoy ninguna pantalla lo usa).
- [x] Dominio oficial: `https://gestinova.cotecnova.edu.co`.
- [ ] Confirmar que Site URL y Redirect URLs de Supabase Auth usan ese dominio.

### Supabase: proyecto real
- [x] **El proyecto real es `GestiNOVA`, ref `grmxzkhwxxmnvdenyarl`** (verificado el 2026-12-22): es al que
      se conecta el sitio oficial, `https://gestinova.cotecnova.edu.co`, y tiene aplicadas `00001`–`00014`.
- [ ] Hay un segundo proyecto, `gesti-nova` (ref `xjeqfuyzauibttoijalx`), que el sitio oficial **no** usa,
      aunque la Supabase CLI de un equipo quedó vinculada a él. Vincularla al real
      (`npx supabase link --project-ref grmxzkhwxxmnvdenyarl`) antes de otro `db push`, y no eliminar
      el segundo sin revisar antes sus datos.
- [ ] El repositorio se publica en dos cuentas de Vercel (`gestinova-9868` y `credinova-3371s-projects`):
      identificar cuál tiene el dominio oficial, y revisar o retirar la otra.
- Para otro entorno, en el SQL Editor: primero
      `supabase/sql_editor/1_verificar_migraciones.sql` (solo lectura, dice qué está aplicado) y luego
      `supabase/sql_editor/2_aplicar_00011_00012_00013.sql` (las tres en una transacción; idempotente).
      Si se aplican desde el SQL Editor, `supabase migration list` no las verá como aplicadas.

### Planes Operativos
- [x] Frontend, selector de meses en los planes de acción y pruebas de permisos (`supabase/tests/02` a `04`).
- [x] Fase 2: cada actividad de un plan de acción elige si se mide con sus tareas o
      con un plan operativo de su proceso y año (`00013`).
- [ ] Probar con una cuenta real (Google): crear un plan operativo, vincularlo y revisar Reportes.
- [ ] Valorar incluir las tareas operativas en Mis Tareas, Seguimiento y la alerta
      diaria de vencimientos.

### Evaluación de Desempeño (uso en 2027)
- [x] `00014` aplicada en `GestiNOVA` (ref `grmxzkhwxxmnvdenyarl`) el 2026-12-22 con el conector de Supabase y
      comparada con la base local de pruebas: idéntica. En `gesti-nova` no se aplicó.
- [x] Frontend unido a `main` el 2026-12-22 (PR 17).
- [ ] Rector: activar **Talento Humano** a quien corresponda en Configuración → Usuarios.
- [ ] Talento Humano: crear el periodo 2027 y agregar a los colaboradores con su jefe inmediato.
- [ ] Probar un ciclo con cuentas reales de Google.
- [x] El Admin General puede seguir asignando el rol Rector, aunque por esa vía llegaría a ver las
      evaluaciones: decisión de dejarlo como está (2026-12-22).
- [ ] Valorar recordatorios automáticos de las fechas límite (hoy solo se marcan como vencidas).

### Indicadores (reemplazo de SIMEG)
- [x] `00015` aplicada en `GestiNOVA` (ref `grmxzkhwxxmnvdenyarl`) el 2026-12-28.
- [x] Copia de SIMEG recibida y convertida al archivo de carga: 130 indicadores y 613 periodos (2022 a 2026). El archivo
      y el libro de revisión los tiene Rectoría; ni la copia ni los archivos van al repositorio.
- [ ] Crear la cuenta de quien lidera Gestión de Calidad (rol `lider` y ese proceso): con eso administra el módulo.
- [ ] Cargar el archivo (Indicadores → ⋯ → Importar desde archivo) y asignar responsables en bloque: la carga llega sin ellos.
- [ ] Resolver con Calidad las dudas del libro de revisión (metas, sentidos y datos por confirmar).
- [ ] Comparar los resultados cargados con SIMEG y luego cerrar los semestres históricos.
- [ ] Valorar un recordatorio automático de los periodos sin registrar.

### Manuales de usuario (`docs/manuales/`, versión 1)
- [ ] Talento Humano y Gestión de Calidad: completar en el Word lo resaltado en amarillo (canales de atención y
      procedimiento) y volver a exportar el PDF.
- [ ] Valorar un enlace al manual desde el botón de ayuda, cuando se decida dónde publicarlo.

### Código / deuda técnica
- [ ] `xlsx` 0.18.5 (la última en npm) tiene vulnerabilidades conocidas al **leer** archivos manipulados
      (CVE-2023-30533, CVE-2024-22363). Importar indicadores es lo primero que lee archivos; solo lo usa
      quien administra el módulo. La versión corregida se distribuye en `cdn.sheetjs.com`, no en npm.
- [x] *(Corregido en `00009`.)* **`reset-user-mfa` llama a la RPC `admin_revoke_user_sessions`, que no
      existe en las migraciones de GestiNOVA** (el comentario del código cita
      "la migración 00033", que es de otro proyecto NOVA). Hoy el error se
      registra como advertencia y el 2FA se borra, pero **las sesiones AAL2
      abiertas del usuario siguen vivas**. Crear una migración `00007` con esa
      función (borrar de `auth.sessions`/`auth.refresh_tokens` del usuario,
      SECURITY DEFINER, EXECUTE solo para `service_role`), tomando como
      referencia la de CampusNOVA.
- [x] *(Corregido; falta volver a desplegar la función.)* **`supabase-monitor` no comprueba AAL2** (`delete-user` y
      `reset-user-mfa` sí): un Rector/Admin con sesión sin segundo factor
      podría ver las métricas. Añadir la misma comprobación del claim `aal`.
- [x] *(Corregido en `00009`.)* Al borrar un usuario, su `uuid` queda en `tareas_planeacion.responsables_ids`
      (los arrays no tienen FK). El trigger `validar_responsables` rechazará la
      siguiente edición de responsables de esa tarea mientras siga incluido.
      Valorar limpiarlo en `delete-user` o con un trigger.
- [ ] Los PDF de Mis Tareas y Planes de Acción usan `new jsPDF()` (tamaño
      **A4** por defecto); el resto de la familia NOVA usa **Carta**. Confirmar
      el formato institucional deseado.
- [ ] Las pantallas heredadas (Planes, Tareas, Seguimiento, Reportes)
      conservan el diseño interno de Medo y son archivos grandes; solo se
      corrigieron permisos, fechas y errores.
- [ ] `biome.json` existe pero Biome no está en `devDependencies`; no hay CI
      de build/typecheck ni pruebas del frontend.
- [ ] `supabase/config.toml` es mínimo (sin `project_id`); completarlo cuando
      se haga `supabase link` si se quiere trabajar con `supabase start`.
- [ ] Las migraciones 00001–00006 no son idempotentes (aplicar una sola vez
      sobre base vacía); las nuevas sí deben serlo.
- [ ] La rama por defecto es `claude/zealous-noether-vqgutj` (no hay `main`).
      Opcional: renombrarla a `main` en GitHub → Settings → Branches antes de
      conectar Vercel, para que la rama de producción tenga un nombre estable.

### Migración a la nueva cuenta de Claude
- [ ] Conectar GitHub de la nueva cuenta y dar acceso a la app de Claude al
      repositorio `desarrolloweb-cotecnova/GestiNOVA`.
- [ ] Crear en la nueva cuenta un **entorno de Claude Code** para GestiNOVA
      con, si se quiere que Claude consulte Supabase/Vercel directamente: las
      variables `SUPABASE_ACCESS_TOKEN` y `VERCEL_TOKEN` (tokens nuevos a nombre
      de la nueva cuenta) y red permitida a `api.supabase.com` y `api.vercel.com`.
      GestiNOVA **no** tiene `.mcp.json` ni `docs/INTEGRACION_CLAUDE.md`;
      copiarlos de CampusNOVA si se quiere el MCP de Supabase.
- [ ] Si la cuenta de Rectoría creó tokens o accesos para GestiNOVA,
      revocarlos cuando la nueva cuenta funcione (por verificar: no hay rastro
      de ellos en el repositorio).
- [ ] Decidir con qué cuenta se crea el proyecto de Supabase.
      `docs/MIGRACION.md` propone `gestinova@cotecnova.edu.co` para Supabase y
      Vercel; confirmar que esa cuenta existe y quién la administra.
- [ ] Primer Rector: `docs/MIGRACION.md` §6 usa `rector@cotecnova.edu.co`;
      añadir también a la persona de Desarrollo Web/Desarrollo Institucional
      que administrará la plataforma (rol `admin` o `admin_di`).

---

## 3. Decisiones tomadas

| Decisión | Motivo |
|---|---|
| Sacar GestiNOVA de Medo.dev a Supabase propio + Vercel | Control de datos, costos y despliegue; igual que CampusNOVA y CrediNOVA. |
| Solo el módulo de **Desarrollo Institucional** | Talento Humano, Financiera y Aprobaciones quedan fuera de esta plataforma. |
| **Arrancar vacío para 2027**: no se migran datos de Medo.dev | Empezar la vigencia 2027 limpia; los datos de Medo tenían correcciones manuales y tablas huérfanas. |
| 62 migraciones de Medo → **6 migraciones consolidadas** y probadas | Las originales no eran reproducibles (números duplicados, `execute_sql`, arreglos de datos de personas concretas). |
| Autorización solo por RLS; frontend sin backend propio | Simplicidad; la regla vive junto a los datos. |
| **AAL2 exigido en la base de datos** (`usuario_activo()`) | En Medo el 2FA solo se exigía en el navegador. |
| Solo Google `@cotecnova.edu.co` (sin email/contraseña) | Elimina el `reset_user_password` inseguro de Medo y la gestión de contraseñas. |
| Cuentas nuevas `colaborador` e **inactivas**; activación manual | Nadie del dominio obtiene acceso solo por iniciar sesión con Google. |
| Roles como `text` + `CHECK` (no enum) | Más simple de ampliar con una migración. |
| Rector y Admin General con el mismo acceso total; Admin DI como "planeador" | Rectoría opera el sistema; Desarrollo Institucional construye los planes sin poder bloquear ni revisar. |
| Líder de proceso gestiona las tareas de **su** proceso (`profiles.proceso_id`) | Descentralizar la carga de tareas sin dar acceso a la estructura del plan. |
| Lectura de planes, avances y reportes para **todos** los usuarios activos | Transparencia institucional; el Mapa de Procesos lo ve todo el mundo. |
| Bloqueo y revisión de dirección solo Rector/Admin General, vía trigger | En Medo cualquiera podía ponerse la revisión de dirección o editar lo no bloqueado. |
| Estructura organizacional en tabla `procesos` editable | En Medo estaba escrita a mano en dos pantallas y se deducía de los perfiles. |
| Un plan por proceso y año (`UNIQUE (proceso_id, año)`); el diálogo pide el proceso | En Medo el periodo se creaba siempre con el proceso del usuario. |
| `mes`/`año` del avance derivados de `fecha_avance` en el servidor | `new Date('AAAA-MM-DD')` en UTC-5 movía el día 1 al mes anterior. |
| Funciones de cálculo y reportes SECURITY INVOKER | En Medo eran SECURITY DEFINER ejecutables por `anon`. |
| Planes operativos con un único formato; meses programados en lugar de fechas y columnas "X" | Los tres Excel (grupos de interés, SGC, riesgos) calculan lo mismo; el % esperado y el estado se deducen solos. |
| % proyectado de los planes de acción por meses programados, no por días entre fechas | Pedido de Rectoría (2026-12): misma base que los planes operativos y comparable con la ejecución (mismas ponderaciones). |
| Bloquear/eliminar planes operativos solo el rol `rector` (Admin General no) | Pedido expreso de Rectoría (2026-12). |
| Soporte del avance = enlace externo (sin Storage) | El bucket `documentos` de Medo no existía; evita costos de almacenamiento. |
| Notificaciones solo dentro de la app (sin correo) | No requiere Resend ni secretos adicionales; triggers + pg_cron. |
| Sesión con tope absoluto de 8 h (no por inactividad) | Mismo valor que CampusNOVA, DocuNOVA, CrediNOVA y ParkiNOVA. |
| Keepalive doble: Vercel Cron diario + GitHub Actions cada 2 días | Supabase Free pausa tras ~7 días sin actividad externa; pg_cron no cuenta. |
| Carga por ruta (`lazy()`) y chunks separados de react/supabase | El paquete único de Medo pesaba 2,3 MB. |
| Planes operativos en **un solo formato** (`00011`); el tipo de plan define los títulos de origen, detalle y clasificación | Cada fuente tenía su Excel de hasta 45 columnas para lo mismo; una fuente nueva es una fila, no otra pantalla. |
| Meses programados en vez de fechas + 12 columnas con "X"; % esperado, cumplimiento y estado calculados | Nadie digita lo que se puede calcular; es la fórmula de los Excel. |
| Eliminar y bloquear planes operativos: **solo el Rector** (no el Admin General) | Decisión de Rectoría; plan bloqueado = congelado para todos. |
| Proyectado de los planes de acción por meses programados (`00012`), ponderado hacia arriba | El cálculo por días hacía "avanzar" meses sin actividad y perdía las ponderaciones; ahora es comparable con la ejecución. |
| Una actividad se mide con **una** fuente: sus tareas o un plan operativo (`00013`) | Evita registrar dos veces lo mismo; las tareas propias se conservan y vuelven a contar al desvincular. |
| Evaluación de desempeño: 60/20/20 con KPI, 80/20 sin KPI; jefe 80 % y autoevaluación 20 % (`00014`) | Decisión de Rectoría (2026-12). Los KPI solo aplican a jefes de área o de proceso y se pactan en cada evaluación. |
| Evaluaciones visibles solo para el colaborador, su jefe inmediato, el líder del proceso, Talento Humano y el Rector | Decisión de Rectoría: son datos personales; el Admin General no las ve. |
| Actas firmadas en la aplicación (con desacuerdo y solicitud de revisión) y PDF | Decisión de Rectoría; reemplaza el formato en papel del instructivo de 2023. |
| Indicadores: una fila por periodo con datos, meta y análisis; sin fechas ni etiquetas digitadas (`00015`) | SIMEG repartía un registro en cuatro pestañas; el periodo sale de la frecuencia. |
| Indicadores los administran Rector, Admin General y el líder de Gestión de Calidad; datos y análisis: además, el responsable y el líder del proceso | Decisión de Rectoría (2026-12-28). Se reconoce por una marca en `procesos`, porque los nombres se editan. |
| Sin contenedores ni paneles; registro y asignación en bloque desde el listado, sin pestañas | Decisión de Rectoría (2026-12-28): SIMEG complicaba el cargue. |
| Semáforo único 90 % / 70 %, con indicadores en los que menos es mejor; cumplimiento con tope de 100 % | Rangos y sentido, decisión de Rectoría (2026-12). El tope evita que superar una meta tape el atraso de otra en el promedio. |
| Cierre por semestre, solo quien administra los indicadores | Proteger la historia; el semestre sirve para todas las frecuencias. |

---

## 4. Variables de entorno (solo nombres)

### Frontend (Vercel → Environment Variables y `.env` local)
| Variable | Uso |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clave pública anon |

### Servidor — función de Vercel `api/keepalive.js` (Vercel → Environment Variables)
| Variable | Uso |
|---|---|
| `CRON_SECRET` | Opcional. Si existe, `/api/keepalive` exige `Authorization: Bearer …` (Vercel Cron lo envía solo) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Opcionales; si faltan usa `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` |

### Servidor — GitHub Actions (GitHub → Settings → Secrets and variables → Actions)
| Secret | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Keepalive de respaldo (`.github/workflows/supabase-keepalive.yml`). **Hoy no existen.** |

### Edge Functions (Supabase → Edge Functions → Secrets)
| Variable | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Inyectadas automáticamente por Supabase. **No se necesita ningún secret propio.** |

### Auth (Supabase → Authentication → Providers → Google)
| Variable | Uso |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cliente OAuth "Aplicación web" de Google Cloud Console (pantalla de consentimiento **Interna**). Se pegan en el panel de Supabase, no en el código. |

### Entorno de Claude Code (recomendado, no configurado en el repositorio)
| Variable | Uso |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Servidor MCP de Supabase / Supabase CLI (requiere añadir `.mcp.json`, ver CampusNOVA) |
| `VERCEL_TOKEN` | CLI de Vercel para revisar despliegues |

---

## 5. Migración desde Medo.dev — en qué punto va

Origen: aplicativo de Medo.dev **`app-94fhyzwii2o1`** (Talento Humano +
Financiera + Desarrollo Institucional + Configuración). Destino: Supabase
propio + Vercel + GitHub `desarrolloweb-cotecnova/GestiNOVA`, solo con
Desarrollo Institucional.

### 5.1 Lo que ya está migrado (en el repositorio)
- [x] **Código del frontend** de Desarrollo Institucional, sin dependencias de
      Medo (`miaoda-*`), sin logos de su CDN y con el diseño NOVA (commit `97a1f49`).
- [x] **Esquema de base de datos** reescrito en 6 migraciones consolidadas con
      RLS por rol y AAL2 (`supabase/migrations/00001…00006`). Se descartaron 9
      tablas huérfanas de Medo (`planeacion_vigencia`, `planeacion_*`,
      `seguimiento_alertas/avances/mediciones/revisiones`).
- [x] **Datos de referencia**: los 16 procesos de COTECNOVA (3 ejes) sembrados
      en `00001`.
- [x] **Edge Functions** `delete-user`, `reset-user-mfa`, `supabase-monitor`
      adaptadas a GestiNOVA.
- [x] **Correcciones de seguridad y funcionales** de la revisión del código
      original (20 hallazgos, `docs/REVISION_CODIGO.md`).
- [x] **Configuración de Vercel** (`vercel.json`: SPA + cron) y **keepalive**
      (`api/keepalive.js` + workflow de GitHub).
- [x] **Pruebas de permisos** (`supabase/tests`) — pasan en local (2026-12-12).
- [x] **Guía de puesta en marcha** (`docs/MIGRACION.md`).

### 5.2 Lo que NO se migra (decisión)
- Datos de planes, tareas y avances de Medo.dev: GestiNOVA arranca **vacío para
  2027**. Si más adelante se necesita el histórico, habría que escribir scripts
  de importación (no existen; CampusNOVA tiene `supabase/migracion_datos/` como
  modelo).
- Usuarios: no se importan; cada persona entra con Google y un administrador
  la activa y le asigna rol y proceso.
- Módulos de Talento Humano, Financiera y Aprobaciones.

### 5.3 Lo que falta (infraestructura) — estado por verificar
Ningún archivo del repositorio contiene un Project Ref de Supabase ni una URL de
Vercel, el workflow de keepalive falla por falta de secrets y GitHub no
registra despliegues ni estados de Vercel para el commit. Todo apunta a que
**los pasos 2–9 de `docs/MIGRACION.md` no se han hecho**; confirmarlo al
iniciar sesión en Supabase y Vercel con la cuenta del proyecto.

| Paso (`docs/MIGRACION.md`) | Estado |
|---|---|
| 2. Crear proyecto Supabase `gestinova` | ❓ Por verificar (sin evidencia) |
| 3. Aplicar migraciones 00001–00006 | ❓ Por verificar |
| 4. Desplegar las 3 Edge Functions | ❓ Por verificar |
| 5. Google OAuth (Interno) + Email desactivado + TOTP + URLs | ❓ Por verificar |
| 6. Activar el primer Rector por SQL | ❓ Por verificar |
| 7. Proyecto en Vercel + variables de entorno | ❓ Por verificar (sin despliegues registrados en GitHub) |
| 8. Keepalive (Vercel Cron + secrets de GitHub) | ❌ Secrets de GitHub ausentes (7 fallos) |
| 9. Lista de comprobación + crear el periodo 2027 | ⏳ Pendiente |

### 5.4 Scripts y archivos usados en la migración
| Archivo | Para qué |
|---|---|
| `supabase/migrations/00001_perfiles_y_estructura_organizacional.sql` | Perfiles, roles, procesos, funciones de autorización, alta con Google |
| `supabase/migrations/00002_planeacion.sql` | Jerarquía de planeación, bloqueo, permisos del líder |
| `supabase/migrations/00003_seguimiento.sql` | Avances mensuales y revisión de dirección |
| `supabase/migrations/00004_calculos_y_reportes.sql` | Ejecución, proyectado y RPC de reportes |
| `supabase/migrations/00005_notificaciones.sql` | Notificaciones y job pg_cron |
| `supabase/migrations/00006_monitoreo_keepalive_realtime.sql` | Monitoreo, `keepalive()`, realtime |
| `supabase/migrations/00011_planes_operativos.sql` | Planes operativos: tipos, planes, tareas, avances, permisos y resumen |
| `supabase/migrations/00012_proyectado_por_meses.sql` | `meses` en `tareas_planeacion` y proyectado por meses programados |
| `supabase/migrations/00013_actividades_plan_operativo.sql` | Actividad medida con un plan operativo (`plan_operativo_id`, `vincular_plan_operativo`) |
| `supabase/migrations/00014_evaluacion_desempeno.sql` | Evaluación de desempeño: periodos, compromisos, KPI, potencialidades, evidencias, firmas y permisos |
| `supabase/migrations/00015_indicadores.sql` | Indicadores: fichas, mediciones, cierres, cálculo, carga desde archivo y permisos |
| `supabase/sql_editor/1_verificar_migraciones.sql` | Solo lectura: qué migraciones (00001–00015) y si `pg_cron` están en Supabase |
| `supabase/sql_editor/2_aplicar_00011_00012_00013.sql` | Las tres migraciones en una sola transacción, para el SQL Editor |
| `supabase/tests/00_stub_supabase.sql` + `01_permisos.sql` | Simulación de Supabase y casos de permisos en PostgreSQL local |
| `api/keepalive.js`, `.github/workflows/supabase-keepalive.yml` | Keepalive |
| `docs/MIGRACION.md` | Comandos (`supabase link`, `supabase db push`, `supabase functions deploy`) y SQL del primer Rector |

No hay scripts de exportación/importación de datos (no se migran datos).

### 5.5 Próximos pasos (en orden)
1. Confirmar la cuenta dueña de Supabase y Vercel (`gestinova@cotecnova.edu.co`
   según la guía) y crear el proyecto de Supabase; anotar el Project Ref aquí y
   en `CLAUDE.md` §1.
2. Activar `pg_cron` y aplicar `00001`–`00006` (`supabase db push`).
3. Añadir la migración `00007` con `admin_revoke_user_sessions` y la
   comprobación de AAL2 en `supabase-monitor` (§2) **antes** de desplegar las
   funciones.
4. Desplegar las 3 Edge Functions.
5. Configurar Google OAuth, desactivar Email, activar TOTP y el time-box de 8 h.
6. Crear el proyecto en Vercel con `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   y `CRON_SECRET`; actualizar Site URL / Redirect URLs con el dominio real.
7. Crear los secrets de GitHub `SUPABASE_URL` y `SUPABASE_ANON_KEY` y ejecutar
   el workflow de keepalive a mano.
8. Entrar, configurar 2FA y activar el primer Rector por SQL.
9. Prueba completa con usuarios reales de cada rol (rector, admin_di, líder,
   colaborador): crear el periodo 2027, un plan, tareas, avances, revisión,
   bloqueo y reportes.
10. Reemplazar logos provisionales y actualizar este documento (§1 y §5) con
    el estado real.

---

## 6. Ecosistema NOVA

GestiNOVA comparte políticas (Google @cotecnova.edu.co, 2FA TOTP, sesión de
8 h, cuentas pendientes, keepalive) con CampusNOVA, CrediNOVA, DocuNOVA y
ParkiNOVA. Cada uno vive en su propio repositorio y tiene su propio
`HANDOFF.md`. Para piezas que aquí faltan (función `admin_revoke_user_sessions`,
`.mcp.json`, `docs/INTEGRACION_CLAUDE.md`, scripts de importación de datos),
CampusNOVA es la referencia más completa.
