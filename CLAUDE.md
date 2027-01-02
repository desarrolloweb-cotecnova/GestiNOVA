# CLAUDE.md — GestiNOVA

Guía para Claude Code (y para cualquier desarrollador) que trabaje en este
repositorio. Léela antes de tocar código o base de datos. El estado del
proyecto (qué está hecho, qué falta, decisiones y avance de la migración) está
en **[HANDOFF.md](HANDOFF.md)**.

GestiNOVA es la plataforma de **Desarrollo Institucional** de **COTECNOVA**
(Corporación de Estudios Tecnológicos del Norte del Valle, Cartago): planes de
acción por proceso (Periodo → Proyecto → Estrategia → Actividad → Tarea),
seguimiento mensual de avances, revisión de dirección y reportes de ejecución
frente a lo proyectado.

Se extrajo del aplicativo de Medo.dev `app-94fhyzwii2o1` conservando **solo**
Desarrollo Institucional (sin Talento Humano, Financiera ni Aprobaciones).
Forma parte de la familia NOVA (CampusNOVA, CrediNOVA, DocuNOVA, ParkiNOVA) y
comparte su diseño, el acceso con Google + doble factor y la sesión de 8 h.

Idioma: **todo en español** — interfaz, comentarios, mensajes de commit,
migraciones y documentación.

---

## 1. Arquitectura

```
Navegador (SPA React)
   │  supabase-js (anon key + JWT del usuario, flujo PKCE)
   ▼
Supabase (proyecto `GestiNOVA`, ref `grmxzkhwxxmnvdenyarl`; no confundir con `gesti-nova`, ver HANDOFF.md)
   ├─ Postgres + RLS  ← toda la autorización real vive aquí (exige AAL2)
   ├─ Auth (solo Google OAuth @cotecnova.edu.co + MFA TOTP obligatorio)
   ├─ Realtime (solo la tabla `notificaciones`, para la campana)
   ├─ pg_cron (alerta diaria de tareas por vencer, si la extensión está activa)
   └─ Edge Functions (Deno) — operaciones que requieren service_role
Vercel — hosting del frontend + Vercel Cron → /api/keepalive (api/keepalive.js)
GitHub Actions — keepalive de respaldo (.github/workflows/supabase-keepalive.yml)
```

- **No hay backend propio.** El frontend habla directo con Supabase; la
  seguridad depende de **RLS**. Las comprobaciones de rol del frontend
  (`RoleGuard`, menú de `AppLayout`) son solo de UX, nunca la barrera real.
- **El doble factor se exige en la base de datos**: todas las políticas pasan
  por `usuario_activo()` / `mi_rol()`, que comprueban `auth.jwt() ->> 'aal' = 'aal2'`.
  Una sesión sin 2FA (AAL1) no lee ni escribe nada, salvo su propio perfil.
- Lo que necesita la `service_role` (borrar usuarios, resetear 2FA, métricas)
  va en **Edge Functions**, que validan el rol del llamador antes de actuar.
- **Sin servicios externos adicionales**: no hay correo (las notificaciones son
  solo dentro de la app), ni Cloudinary, ni Supabase Storage (el soporte de un
  avance es un enlace externo, `seguimiento_tareas.soporte_avance`).

### Stack

| Capa | Tecnología |
|---|---|
| UI | React 18, TypeScript 5.9, Vite 7, TailwindCSS 3, shadcn/ui (Radix) |
| Ruteo | react-router-dom 7 (rutas con `lazy()` en `src/routes.tsx`) |
| Formularios | react-hook-form + zod |
| Gráficas | recharts 2.15.4 (fijada) + Gantt propio (`components/di/GanttChart.tsx`) |
| PDF / Excel | jspdf + jspdf-autotable, xlsx |
| Fechas | date-fns + utilidades propias en `lib/dateUtils.ts` (zona America/Bogota) |
| Notificaciones UI | sonner (`toast`) |
| Backend | Supabase (`@supabase/supabase-js` **2.103.1 fijada**) |
| Hosting | Vercel (`vercel.json`: framework vite, rewrites SPA, cron diario) |

### Estructura de carpetas

```
src/
├── App.tsx, main.tsx, routes.tsx   # Router + AuthProvider; rutas públicas y del panel en routes.tsx
├── contexts/AuthContext.tsx        # Sesión Google, perfil (vista perfiles_detalle), isFullAccess/isPlanner/canConfigure
├── db/supabase.ts                  # Cliente único de Supabase (falla si faltan las env vars)
├── db/api.ts                       # TODAS las consultas de DI (tablas, RPC, Edge Functions)
├── components/
│   ├── ui/                         # shadcn/ui (no editar salvo necesidad; excluido del typecheck)
│   ├── layouts/AppLayout.tsx       # Layout del panel: menú por rol, MfaGuard, cuenta pendiente
│   ├── auth/                       # MfaGuard, MfaEnrollCard, MfaVerifyCard, AuthenticatorApps
│   ├── di/                         # TareasTable, RegistroAvanceDialog, GanttChart, SelectorMeses; planes-operativos/, desempeno/ e indicadores/ (componentes de cada módulo)
│   ├── common/                     # AyudaPagina (botón de ayuda del encabezado), NotificacionesBell (realtime), SessionExpiryNotice, PageMeta
│   └── RoleGuard.tsx               # Protección de secciones por rol (UX)
├── hooks/                          # use-session-expiry, use-debounce, use-mobile, use-toast
├── lib/                            # ayuda (textos de ayuda por ruta y rol), desempeno y desempenoPdf (evaluación de desempeño), indicadores (fórmulas, periodos, semáforo) e indicadoresArchivo (Excel/CSV), mfa, session-policy (8 h), dateUtils, assets (logos), utils
├── pages/                          # LoginPage, AuthCallbackPage, CuentaPendientePage, NotFound
├── pages/panel/                    # Dashboard, Tareas, MapaProcesos, Planeacion, PlanesOperativos, PlanOperativo, Desempeno, EvaluacionDesempeno, Indicadores, Indicador, Seguimiento,
│                                   # Reportes, Perfil, Seguridad
├── pages/panel/configuracion/      # Usuarios, Procesos (estructura organizacional), Monitoreo
└── types/types.ts                  # UserRole, Profile y constantes de roles
supabase/
├── migrations/   # 00001…00015 — fuente de verdad del esquema (00001–00006 consolidadas; 00007+ incrementales e idempotentes)
├── sql_editor/   # Scripts para pegar en el SQL Editor: verificar qué migraciones están aplicadas (solo lectura) y aplicar 00011–00013 en una transacción
├── functions/    # delete-user, reset-user-mfa, supabase-monitor (Deno)
├── tests/        # Pruebas de permisos sobre PostgreSQL local (stub de Supabase + casos T1–T21)
└── config.toml   # Mínimo: confirmaciones de email/teléfono desactivadas (sin project_id)
api/keepalive.js  # Función de Vercel (Vercel Cron) que llama a rpc/keepalive
.github/workflows/supabase-keepalive.yml  # Respaldo del keepalive cada 2 días
docs/
├── DESEMPENO.md         # Recorrido del módulo Desempeño con pantallazos (img/desempeno/, datos ficticios)
├── manuales/            # Manuales de usuario por módulo (Word y PDF): Desempeño (Talento Humano) e Indicadores (Calidad)
├── MIGRACION.md         # Puesta en marcha paso a paso (Supabase, Google, Vercel, keepalive)
└── REVISION_CODIGO.md   # Hallazgos de la revisión del código de Medo.dev y cómo se corrigieron
public/           # Logo oficial (Logo_GestiNOVA_Color.svg), logosímbolo (Logosimbolo_GestiNOVA_Color.svg), iconos (favicon.svg/.ico, apple-touch-icon.png), _Verde.svg PROVISIONAL e imágenes
```

---

## 2. Comandos (desarrollo local)

Requisitos: **Node.js ≥ 20**, **pnpm** y, para Edge Functions/migraciones, la
**Supabase CLI**. Para las pruebas de permisos, **PostgreSQL 16+** local.

```bash
pnpm install
```

```bash
cp .env.example .env   # luego rellenar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver HANDOFF.md §4)
```

```bash
pnpm dev               # servidor de desarrollo de Vite (http://localhost:5173)
```

```bash
pnpm typecheck         # tsc -p tsconfig.check.json --noEmit
```

```bash
pnpm build             # build de producción en dist/ (lo mismo que ejecuta Vercel)
```

```bash
pnpm preview           # sirve dist/ localmente
```

- Sin `.env`, la app falla al arrancar con un mensaje claro (`src/db/supabase.ts`).
- El login con Google en local exige que `http://localhost:5173/auth/callback`
  esté en *Redirect URLs* de Supabase Auth.
- `biome.json` existe, pero `@biomejs/biome` **no** está en `devDependencies`;
  si se quiere usar: `npx @biomejs/biome lint` (formatter desactivado).
- No hay CI de build. Antes de subir cambios, como mínimo: `pnpm typecheck` y
  `pnpm build` sin errores (verificado el 2026-12-12: ambos pasan).

### Pruebas de permisos de la base de datos

Sobre un PostgreSQL local (nunca en el proyecto real). Detalle en
`supabase/tests/README.md`; cada bloque `--- Tn` del archivo indica el resultado
esperado (ERROR, UPDATE 0…). Verificado el 2026-12-12 con PostgreSQL 16: todas
las migraciones aplican y los 21 casos dan el resultado esperado.

```bash
createdb gestinova_test
```

```bash
psql -d gestinova_test -f supabase/tests/00_stub_supabase.sql
```

```bash
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d gestinova_test -f "$f"; done
```

```bash
psql -d gestinova_test -f supabase/tests/01_permisos.sql
```

```bash
psql -d gestinova_test -f supabase/tests/02_planes_operativos.sql   # usa los datos que deja 01
```

```bash
psql -d gestinova_test -f supabase/tests/03_proyectado_por_meses.sql
```

```bash
psql -d gestinova_test -f supabase/tests/04_actividades_por_plan_operativo.sql   # usa los datos de 03
```

```bash
psql -d gestinova_test -f supabase/tests/05_evaluacion_desempeno.sql   # usa los datos de 01
```

```bash
psql -d gestinova_test -f supabase/tests/06_indicadores.sql   # usa los datos de 01
```

```bash
dropdb gestinova_test
```

### Supabase (migraciones y Edge Functions)

```bash
supabase login
```

```bash
supabase link --project-ref TU_PROJECT_REF
```

```bash
supabase db push
```

```bash
supabase functions deploy delete-user reset-user-mfa supabase-monitor
```

Alternativa a `db push`: pegar las migraciones en orden en Supabase → SQL Editor.
**Ojo:** las migraciones 00001–00006 **no son idempotentes** (`CREATE TABLE`,
`CREATE POLICY`, `CREATE TRIGGER` sin `IF NOT EXISTS`); están pensadas para
aplicarse una sola vez sobre una base vacía.

---

## 3. Convenciones

### Código
- TypeScript + componentes funcionales con hooks. Alias `@/` → `src/`.
- **Todas las consultas a Supabase van en `src/db/api.ts`**, no sueltas en las
  páginas (excepción: `MonitoreoPage` invoca `supabase-monitor` directamente y
  `NotificacionesBell` abre el canal realtime).
- UI con componentes de `@/components/ui` (shadcn). Notificaciones con `toast`
  de `sonner`. Iconos de `lucide-react`.
- Colores institucionales vía tokens de Tailwind (`src/index.css`): verde
  `#00602F` (`--primary`), naranja `#EE7117`, gris `#525252`. No usar colores sueltos.
- Logos: siempre desde `src/lib/assets.ts` (`LOGO_URL`, `LOGOSIMBOLO_URL`, `LOGO_FONDO_URL`).
- Nuevas páginas: crear en `src/pages/panel/`, registrar en `src/routes.tsx`
  con `lazy()`, añadir al arreglo `navItems` de `AppLayout.tsx` con sus `roles` y,
  si aplica, envolver en `RoleGuard` (como las de Configuración).
- **Ayuda**: cada página del panel tiene su texto en `src/lib/ayuda.ts` (botón del encabezado). Al crear una página o
  cambiar lo que se puede hacer en ella, actualizarlo; si es de Desempeño o Indicadores, también su manual.
- Roles en el frontend: usar las constantes de `src/types/types.ts`
  (`FULL_ACCESS_ROLES`, `PLANNER_ROLES`, `CONFIG_ROLES`) y los booleanos del
  `AuthContext` (`isFullAccess`, `isPlanner`, `canConfigure`).
- **Fechas**: nunca `new Date('AAAA-MM-DD')` ni `toISOString()` para "hoy"
  (desfase UTC-5). Usar `periodoDeFecha()` (`db/api.ts`) y `getTodayInColombia()` /
  `parseDateOnly()` (`lib/dateUtils.ts`). El mes/año de un avance lo calcula la base de datos.
- **Hooks de React**: todos antes de cualquier `return` temprano (error
  "Rendered more hooks…" heredado de Medo, ya corregido).
- Comentarios en español explicando el **porqué** (ver los encabezados de las
  migraciones como modelo).

### Base de datos
- Cada cambio de esquema = **nuevo archivo** `supabase/migrations/000NN_descripcion.sql`
  (siguiente número libre; el último es `00015`). Nunca editar una migración ya aplicada.
- Encabezado de comentario que explique problema, decisión y cómo ejecutarla.
- Las **nuevas** migraciones deben ser idempotentes (`IF NOT EXISTS`,
  `DROP POLICY IF EXISTS` + `CREATE POLICY`, `CREATE OR REPLACE FUNCTION`).
- Toda tabla nueva: `ENABLE ROW LEVEL SECURITY` + políticas explícitas
  `TO authenticated` que pasen por `usuario_activo()` / `tiene_rol()` /
  `es_acceso_total()` / `es_planeador()` (así se hereda la exigencia de AAL2).
- Toda tabla o vista nueva lleva su `GRANT` explícito a `authenticated` y
  `service_role` (ver `00010`): los proyectos nuevos de Supabase no dan permisos por
  defecto y sin él todo falla con `42501 permission denied`. Nunca a `anon`.
- Roles como `text` con `CHECK`, **no** como enum de Postgres. Si se añade un
  rol: `CHECK` de `profiles.role`, `UserRole` en `types.ts` y funciones de autorización.
- Funciones SECURITY DEFINER: `SET search_path = public` y `REVOKE … FROM
  PUBLIC, anon` + `GRANT` explícito (Postgres concede EXECUTE a PUBLIC por defecto).
- Funciones de cálculo/reportes: **SECURITY INVOKER** (respetan RLS).
- Añadir pruebas a `supabase/tests/01_permisos.sql` para cada regla nueva de permisos.

### Git
- Commits en español; estilo Conventional Commits recomendado:
  `feat(modulo): …`, `fix(modulo): …`, `docs: …` (el único commit hasta ahora
  usa un título libre).
- Ramas `tipo/descripcion-corta` con el mismo tipo del commit (`feat/`, `fix/`,
  `chore/`, `docs/`, `refactor/`), creadas desde `developer` → Pull Request a
  `developer` → Pull Request a `main` (rama por defecto y estable).
- **Nunca** subir `.env` ni secretos (`.env` y `.env.*` están en `.gitignore`,
  salvo `.env.example`).

---

## 4. Estructura de la base de datos

Esquema `public` (Postgres de Supabase). Fuente de verdad: `supabase/migrations/`.
Columnas con `ñ`: `año` en `periodos_planeacion` y `seguimiento_tareas`, y el
parámetro `p_año` de las RPC (hay que escribirlos tal cual).

### Usuarios y estructura organizacional (00001)
| Tabla / vista | Propósito |
|---|---|
| `procesos` | Mapa de procesos: `eje` (CHECK `Estratégico`/`Misional`/`Apoyo`), `macroproceso`, `nombre` (UNIQUE), `orden`, `activo`. Sembrada con los **16 procesos** de COTECNOVA; editable en Configuración → Estructura organizacional. |
| `profiles` | 1:1 con `auth.users` (ON DELETE CASCADE): `id`, `email` (UNIQUE), `nombre_completo`, `cargo`, `proceso_id → procesos` (SET NULL), `avatar_url`, `role` (text con CHECK), `activo` (default `false`), `created_at`, `updated_at`. |
| `perfiles_detalle` (vista, `security_invoker`) | `profiles.*` + `proceso`, `macroproceso`, `eje` del proceso. La usa `AuthContext.getProfile()`. |

### Planeación (00002)
Jerarquía: **Periodo (proceso + año) → Proyecto → Estrategia → Actividad → Tarea**
(borrado en cascada hacia abajo).

| Tabla | Columnas clave |
|---|---|
| `periodos_planeacion` | `proceso_id → procesos` (RESTRICT), `proceso` (nombre copiado por trigger; no editar), `año` (2020–2100), `created_by`. **UNIQUE (`proceso_id`, `año`)**: un plan por proceso y año. |
| `proyectos_planeacion` | `periodo_id`, `nombre`, `ponderacion` (0–100), `bloqueada`. |
| `estrategias_planeacion` | `proyecto_id`, `nombre`, `ponderacion`, `resultado_esperado`, `bloqueada`. |
| `actividades_planeacion` | `estrategia_id`, `descripcion`, `meta`, `ponderacion`, `bloqueada`, `plan_operativo_id → planes_operativos` (00013, RESTRICT; NULL = se mide con sus tareas). |
| `tareas_planeacion` | `actividad_id`, `descripcion`, `objetivo`, `meta`, `responsables_ids uuid[]` (≥ 1, índice GIN), `recursos`, `fecha_inicio`, `fecha_fin` (≥ inicio), `meses integer[]` (00012), `bloqueada`. |

**Meses programados (00012).** `tareas_planeacion.meses` (1–12, NOT NULL, ≥ 1) son los meses del año
del plan en que se ejecuta la tarea; de ahí sale el % proyectado. Las fechas se conservan (vencimientos,
notificaciones, orden) pero se **derivan** de los meses: primer día del primer mes y último día del
último (trigger `tareas_sincronizar_meses`). Si un cliente solo envía fechas, los meses se deducen de
ellas (`meses_de_fechas`), así que el frontend anterior sigue funcionando.

### Planes operativos (00011)
Formato único para los planes que se siguen mes a mes (relacionamiento con grupos de interés,
fortalecimiento del SGC, tratamiento de riesgos…). Lo que cambia entre fuentes son tres datos de la
tarea (origen, detalle, clasificación) cuyos **títulos los define el tipo de plan**: una fuente nueva es
una fila en `tipos_plan_operativo`, no otra tabla ni otra pantalla. Un plan
operativo puede medir actividades de los planes de acción (00013, abajo).

| Tabla | Columnas clave |
|---|---|
| `tipos_plan_operativo` | `nombre` (UNIQUE), `etiqueta_origen`, `etiqueta_detalle`, `clasificaciones text[]` (vacío = el campo no se muestra), `activo`. Sembrada con 3 tipos: Relacionamiento Grupos de Interés, Fortalecimiento SGC y Gestión y Tratamiento de Riesgos. |
| `planes_operativos` | `tipo_id` (RESTRICT), `proceso_id` (RESTRICT), `nombre`, `objetivo`, `año` (2020–2100), `responsable_id → profiles` (obligatorio al crear; SET NULL si se borra la cuenta), `bloqueado`, `created_by`. Sin UNIQUE por proceso y año: un proceso puede tener varios. |
| `tareas_operativas` | `plan_id` (CASCADE), `origen`, `clasificacion`, `detalle`, `descripcion`, `meta`, `indicador`, `recursos`, `responsables_ids uuid[]` (≥ 1, GIN), `meses integer[]` (1–12, sin repetir y ordenados por trigger). |
| `avances_operativos` | `tarea_id` (CASCADE), `mes`, `porcentaje` (0–100, lo ejecutado **en** el mes, no el acumulado; 0 deja constancia de un mes sin avance), `descripcion`, `evidencia` (solo `http(s)://`), `observaciones`, `created_by`. **UNIQUE (`tarea_id`, `mes`)**; la suma de los avances de una tarea no puede pasar de 100 (trigger con bloqueo de fila). |

Cálculos (nadie los digita): % esperado de la tarea = meses programados hasta el corte ÷ meses
programados; ejecución de la tarea = suma de sus avances (tope 100); del plan = promedio simple de sus
tareas. Tarea **atrasada** = esperado > 0 y ejecutado < 50 % del esperado (umbral de los Excel).
Las fórmulas se repiten en `src/lib/meses.ts`, `src/lib/planesOperativos.ts` y `calcularProyectado`
(`PlaneacionPage`): **si cambia una, cambiar la otra**.

**Bloquear y eliminar planes operativos es exclusivo del rol `rector`** (`es_rector()`): aquí Admin
General **no** equivale a Rector, a diferencia del resto de la aplicación.

**Actividades medidas con un plan operativo (00013).** Cada actividad elige UNA fuente:
`plan_operativo_id` NULL → sus tareas; con valor → ejecución y proyectado son los del plan, que debe ser
del mismo proceso y año. La elige quien gestiona las tareas (planeador o líder del proceso) con
`vincular_plan_operativo`; si la actividad está bloqueada, solo Rector/Admin General. Las tareas propias se
conservan pero no cuentan, y no aparecen en Inicio, Mis Tareas ni en las alertas mientras haya un plan. Un
plan vinculado no se puede eliminar ni cambiar de proceso o año. Las tareas operativas aún no aparecen en
Mis Tareas, Seguimiento ni en las alertas.

### Evaluación de desempeño (00014)
En la interfaz el módulo se llama **Desempeño**. Recorrido con pantallazos: [docs/DESEMPENO.md](docs/DESEMPENO.md).

Ciclo anual por colaborador en tres etapas, cada una con un acta que se firma en la aplicación:
**1** compromisos → **2** evaluación intermedia → **3** evaluación final. Estados del acta: `borrador` →
`por_aceptar` (firmó el jefe) → `cerrada` (firmó el colaborador); la final admite además `en_revision`.
No tiene relación con los planes de acción ni con `planes_operativos`: el "Plan Operativo de Desempeño"
son los compromisos de la evaluación.

| Tabla | Propósito |
|---|---|
| `periodos_desempeno` | Vigencia, fechas límite (solo avisan) y pesos. Los pesos no cambian cuando hay actas firmadas. |
| `conceptos_desempeno` | 35 potencialidades sembradas (Valores, Principios, Saberes, Habilidades, Aptitudes). |
| `evaluaciones_desempeno` | Una por colaborador y periodo: evaluado, jefe inmediato, proceso, `aplica_kpi`, etapa, estado, conclusiones y resultado. |
| `compromisos_desempeno` | De 3 a 5, pesos que suman 100; avance intermedio y calificación del jefe y propia. |
| `kpi_desempeno` | Solo si `aplica_kpi` (jefes); pesos que suman 100; cumplimiento calculado. |
| `potencialidades_desempeno` | De 1 a 5, con compromiso de mejora; se califican de 1 a 5 (×20). |
| `evidencias_desempeno` | Enlaces de soporte por compromiso, desde que se firman los compromisos y mientras el acta esté abierta. |
| `eventos_desempeno` | Historial de firmas y cambios; no se puede modificar. |

- **Calificación:** jefes 60 % compromisos + 20 % KPI + 20 % potencialidades; sin KPI, 80 % + 20 %. Resultado =
  80 % jefe inmediato + 20 % autoevaluación. Destacado ≥ 90, satisfactorio ≥ 66. La calcula `calcular_desempeno`.
- **Las firmas y los cambios de etapa solo pasan por `accion_acta_desempeno`** (firmar, aceptar, desacuerdo,
  devolver, cerrar sin firma, reabrir, omitir autoevaluación, pedir revisión, confirmar resultado). El cliente
  no puede escribir etapa, estado ni resultado (GRANT por columna + triggers).
- **Quién ve una evaluación** (`ve_evaluacion_de`): el colaborador, su jefe inmediato, el líder de su proceso,
  Talento Humano y el Rector. **El Admin General no**, a diferencia del resto de la aplicación.
- **Talento Humano** no es un rol: es `profiles.gestiona_desempeno`, que solo cambia el Rector. Administra
  periodos y evaluaciones, salvo la suya propia. Las revisiones del resultado solo las resuelve el Rector.

### Indicadores (00015)
Reemplaza a SIMEG. La ficha y **una fila por periodo** con datos, meta, resultado y análisis.

| Tabla | Columnas clave |
|---|---|
| `indicadores` | `codigo` (UNIQUE, mayúsculas; vacío = `IND-001`…), `proceso_id` (RESTRICT), `nombre`, `proposito`, `formula` (`valor`, `porcentaje`, `razon`, `variacion`, `diferencia`, `suma`, `promedio`), `variables text[]` (el divisor es la segunda), `unidad`, `sentido` (`mayor`/`menor`), `frecuencia` (mensual a anual), `meta`, `responsable_id` (NULL si no tiene cuenta), `vigencia_inicio`/`fin`, `activo`. |
| `mediciones_indicador` | `indicador_id` (CASCADE), `año`, `periodo` (1…n según la frecuencia), `semestre` (trigger), `valores numeric[]`, `meta` (propia de cada periodo), `resultado` y `cumplimiento` (**los calcula el trigger**), `interpretacion`, `observaciones`, `acciones`, `analista` (texto), `soporte` (`http(s)://`). **UNIQUE (`indicador_id`, `año`, `periodo`)**. |
| `cierres_indicadores` | PK (`año`, `semestre`). La fila existe = semestre cerrado: nadie cambia sus mediciones, ni el Rector, hasta reabrirlo (borrar la fila). Un periodo pertenece al semestre en que termina. |

- **Administran el módulo** (fichas, metas, asignar, importar, cierres) el Rector, el Admin General y el **líder de Gestión de
  Calidad** (`es_admin_indicadores`), reconocido por la marca `procesos.administra_indicadores` y no por el nombre. El Admin DI y
  los demás líderes no; el líder de un proceso sí registra datos y análisis de sus indicadores, igual que el responsable.
- **No aplica** (`mediciones_indicador.no_aplica`): periodo sin nada que medir (total 0). Lleva análisis, no resultado, y no cuenta.
- La pantalla no usa pestañas: se registra desde el listado (clic en el periodo) o desde «Te faltan N periodos».
- **Cumplimiento** (tope 100): `mayor` = resultado ÷ meta; `menor` = meta ÷ resultado. Semáforo único: verde ≥ 90,
  amarillo ≥ 70, rojo < 70 (solo en `lib/indicadores.ts`). Las fórmulas se repiten en SQL y en `lib/indicadores.ts`:
  **si cambia una, cambiar la otra**.
- Con mediciones no se cambian la frecuencia ni el número de datos; la fórmula y el sentido sí (recalcula), salvo que
  haya semestres cerrados. Cambiar la meta de la ficha no altera los periodos ya registrados.
- **Carga desde archivo**: `lib/indicadoresArchivo.ts` lee el Excel (hojas Indicadores y Mediciones) o los CSV, valida
  todo y llama a `importar_indicadores`, que guarda todo o nada y actualiza por código. Exportar usa el mismo formato.

### Seguimiento (00003)
| Tabla | Columnas clave |
|---|---|
| `seguimiento_tareas` | `tarea_id` (CASCADE), `mes`, `año` (**derivados de `fecha_avance` por trigger**), `fecha_avance`, `descripcion_avance`, `medicion_avance` (0–100), `soporte_avance` (URL externa), `alertas` (default `'Ninguna'`), `revision_direccion` (default `'Pendiente revisión'`), `bloqueado`, `created_by`, `created_at`, `updated_at`. |

### Notificaciones (00005)
| Tabla | Columnas clave |
|---|---|
| `notificaciones` | `user_id → profiles` (CASCADE), `tipo` (`tarea_asignada`, `revision_direccion`, `cuenta_activada`, `tarea_por_vencer`, `evaluacion_desempeno`, `indicador_asignado`), `titulo`, `mensaje`, `link`, `leida`, `created_at`. En la publicación `supabase_realtime`. |

### Enums
**No hay tipos enum de Postgres.** Los dominios cerrados se validan con `CHECK`:
- `profiles.role`: `rector`, `admin`, `admin_di`, `lider`, `colaborador`.
- `procesos.eje`: `Estratégico`, `Misional`, `Apoyo`.
- `notificaciones.tipo`: texto libre; los valores usados son los seis de arriba.

### Funciones
| Función | Tipo | Uso |
|---|---|---|
| `sesion_aal2()` | INVOKER | `true` si el JWT trae `aal = aal2`. |
| `usuario_activo()` | DEFINER | AAL2 **y** perfil activo. Base de las políticas de lectura. |
| `mi_rol()`, `tiene_rol(text[])` | DEFINER | Rol del usuario (solo si activo y AAL2). |
| `mi_proceso_id()` | DEFINER | Proceso del usuario activo. |
| `es_acceso_total()` | INVOKER | `rector` o `admin`. |
| `es_planeador()` | INVOKER | `rector`, `admin` o `admin_di`. |
| `proceso_de_actividad(uuid)` | DEFINER | Proceso dueño de una actividad (para el líder). |
| `puede_gestionar_tareas(uuid actividad)` | DEFINER | Planeador, o `lider` del proceso dueño del plan. |
| `puede_registrar_avance(uuid tarea)` | DEFINER | Responsable de la tarea, planeador o líder del proceso. |
| `toggle_bloqueo_proyecto/estrategia/actividad/tarea(id, bool)` | INVOKER | RPC de bloqueo; solo Rector/Admin General. |
| `toggle_bloqueo_seguimiento(id, bool)` | INVOKER | Bloquear un avance; solo Rector/Admin General. |
| `calcular_ejecucion_tarea/actividad/estrategia/proyecto/proceso(id, p_año, p_mes=12)` | INVOKER | Tarea = suma de avances del año hasta el mes (tope 100); actividad = promedio simple, o la del plan operativo vinculado (00013); estrategia/proyecto/proceso = promedio ponderado. |
| `calcular_total_mensual_tarea(tarea, mes, año)`, `calcular_total_mensual(actividad, mes, año)` | INVOKER | Total registrado en un mes. |
| `esperado_tarea_operativa(meses[], mes)` | IMMUTABLE | **Única fórmula del proyectado** (00011): meses programados ≤ corte ÷ meses programados × 100. La usan los planes operativos y los de acción. |
| `calcular_proyectado_actividad(id, p_año, p_mes)` | INVOKER | (00012, 00013) Promedio simple del esperado de sus tareas, o el del plan operativo vinculado. Año posterior al del plan = 12; anterior = 0. |
| `calcular_proyectado_estrategia/proyecto/proceso(id, p_año, p_mes)` | INVOKER | (00012) Promedio **ponderado**, igual que la ejecución. Antes (00004) era por días entre la primera `fecha_inicio` y la última `fecha_fin`; `porcentaje_proyectado` se eliminó. |
| `meses_de_fechas(inicio, fin, año)` | IMMUTABLE | (00012) Meses del año que toca un rango; si queda fuera del año, enero o diciembre. Sin EXECUTE para clientes. |
| `calcular_plan_operativo(plan, p_año, p_mes)` | INVOKER | (00013) `ejecucion` y `esperado` de un plan operativo al corte. |
| `vincular_plan_operativo(actividad, plan)` | DEFINER | (00013) Elige con qué se mide la actividad (`NULL` = sus tareas). |
| `get_proceso_ejecucion_reporte(p_año, p_mes)` | INVOKER | Ejecución y proyectado por proceso. |
| `get_proyectos_by_proceso(p_proceso_nombre, p_año, p_mes)` | INVOKER | Proyectos de un proceso (por **nombre**). |
| `get_estrategias_by_proyecto_reporte(p_proyecto_id, p_año, p_mes)` | INVOKER | Estrategias de un proyecto. |
| `get_seguimientos_completo_excel(p_año)` | INVOKER | Detalle plano para el Excel de reportes (00012 añade la columna `meses`). |
| `es_rector()` | INVOKER | (00011) Solo `rector`; el Admin General **no** lo equipara. |
| `puede_crear_plan_operativo(proceso)` | INVOKER | Planeador, o `lider` de ese proceso. |
| `puede_gestionar_plan_operativo(proceso, responsable)` | INVOKER | Lo anterior, o el responsable del plan. |
| `puede_editar_tareas_operativas(plan)` | DEFINER | Quien gestiona el plan, si no está bloqueado. |
| `puede_registrar_avance_operativo(tarea)` | DEFINER | Además, los responsables de la tarea; plan no bloqueado. |
| `get_resumen_planes_operativos(p_año, p_mes=12)` | INVOKER | Por plan: total de tareas, cumplidas, atrasadas, % de ejecución y % esperado al corte (0 = el año no ha empezado). |
| `es_gestor_desempeno()`, `gestiona_evaluacion_de(evaluado)` | DEFINER / INVOKER | (00014) Rector o Talento Humano; la segunda excluye la evaluación propia. |
| `ve_evaluacion_de(…)` (INVOKER), `puede_ver_evaluacion(id)`, `participa_en_evaluacion(id)` | DEFINER | (00014) Base de las políticas de desempeño. |
| `calcular_desempeno(id)` | INVOKER | (00014) Notas por componente, resultado y nivel. |
| `accion_acta_desempeno(id, accion, comentario, etapa)` | DEFINER | (00014) Única vía para firmar y cambiar de etapa. |
| `periodos_por_frecuencia`, `calcular_resultado_indicador(formula, valores[])`, `cumplimiento_indicador(sentido, meta, resultado)` | IMMUTABLE | (00015) Fórmulas de los indicadores. |
| `es_admin_indicadores()`, `puede_registrar_medicion(indicador)` | INVOKER / DEFINER | (00015) Rector, Admin General o líder del proceso marcado con `administra_indicadores`; la segunda añade al responsable y al líder del proceso del indicador. |
| `asignar_indicadores(ids[], responsable)` | DEFINER | (00015) Asigna en bloque (NULL = sin responsable) con un solo aviso; solo `es_admin_indicadores`. |
| `importar_indicadores(p_indicadores, p_mediciones)` | INVOKER | (00015) Carga masiva en una transacción; solo `es_admin_indicadores`. |
| `generar_alertas_vencimiento()` | DEFINER | Crea notificaciones de tareas que vencen en ≤ 7 días con < 100 % (desde 00013, solo de actividades sin plan operativo vinculado). Sin EXECUTE para clientes; la ejecuta pg_cron. |
| `monitor_get_db_size/table_sizes/active_connections/auth_users_count/storage_stats/buckets()` | DEFINER | Métricas; **solo `service_role`** (Edge Function `supabase-monitor`). |
| `keepalive()` | INVOKER | Devuelve `true`; ejecutable por `anon` (keepalive externo). |

Todas las RPC de cliente: `REVOKE … FROM PUBLIC, anon` + `GRANT … TO authenticated`.

### Triggers
| Trigger | Tabla | Función | Qué hace |
|---|---|---|---|
| `on_auth_user_created` | `auth.users` (AFTER INSERT) | `handle_new_user()` | Rechaza correos fuera de `@cotecnova.edu.co`; crea el perfil `colaborador`, **inactivo**, con nombre y foto de Google. |
| `profiles_updated_at` | `profiles` | `set_updated_at()` | `updated_at`. |
| `profiles_proteger_campos` | `profiles` (BEFORE UPDATE) | `proteger_campos_perfil()` | Solo Rector/Admin General cambian `role`, `activo`, `proceso_id`, `email`; `gestiona_desempeno`, solo el Rector (00014); nadie se quita su propio rol de administración ni se desactiva. |
| `profiles_notificar_activacion` | `profiles` | `notificar_cuenta_activada()` | Notificación de bienvenida al activar la cuenta. |
| `periodos_set_proceso` | `periodos_planeacion` | `periodo_set_proceso()` | Copia el nombre del proceso. |
| `procesos_propagar_nombre` | `procesos` | `procesos_propagar_nombre()` | Propaga un cambio de nombre a los periodos. |
| `proyectos/estrategias/actividades/tareas_proteger_bloqueo` | las 4 tablas | `proteger_bloqueo()` | Solo Rector/Admin General cambian `bloqueada`; en INSERT de otros roles se fuerza `false`. |
| `tareas_validar_responsables` | `tareas_planeacion` | `validar_responsables()` | Responsables deben existir en `profiles`; elimina duplicados. |
| `profiles_quitar_responsable` | `profiles` (AFTER DELETE) | `quitar_responsable_eliminado()` | Quita la cuenta borrada de las tareas (de planeación y, desde 00011, operativas) con más responsables. |
| `tareas_sincronizar_meses` | `tareas_planeacion` | `tareas_sincronizar_meses()` | (00012) Mandan los meses: recalcula `fecha_inicio`/`fecha_fin`; si solo cambian las fechas, deduce los meses. |
| `planes_operativos_proteger` | `planes_operativos` | `planes_operativos_proteger()` | Responsable obligatorio al crear; `bloqueado` solo lo cambia el Rector; plan bloqueado = congelado; cambiar el proceso, solo planeadores; `created_by` inmutable. |
| `actividades_validar_plan_operativo` | `actividades_planeacion` | `actividad_validar_plan_operativo()` | (00013) El plan debe ser del mismo proceso y año. |
| `planes_operativos_conservar_vinculo` | `planes_operativos` | `plan_operativo_conservar_vinculo()` | (00013) Un plan vinculado no cambia de proceso ni de año. |
| `planes_operativos_updated_at`, `tareas_operativas_updated_at`, `avances_operativos_updated_at` | las 3 tablas | `set_updated_at()` | `updated_at`. |
| `tareas_operativas_normalizar` | `tareas_operativas` | `tareas_operativas_normalizar()` | Meses sin repetir y ordenados. |
| `tareas_operativas_validar_responsables` | `tareas_operativas` | `validar_responsables()` | Igual que en planeación. |
| `tareas_operativas_notificar` | `tareas_operativas` (AFTER) | `notificar_tarea_operativa()` | Notifica a los responsables nuevos con enlace a `/panel/planes-operativos/<id>`. |
| `avances_operativos_validar` | `avances_operativos` | `avances_operativos_validar()` | No se cambia la tarea; `created_by` fijo; la suma de la tarea ≤ 100 %. |
| `periodos_desempeno_proteger`, `evaluaciones_desempeno_proteger`, `desempeno_proteger_contenido`, `evidencias_desempeno_proteger` | tablas de desempeño | (funciones de 00014) | Qué se puede escribir según la persona, la etapa y el estado del acta. |
| `indicadores_validar`, `indicadores_recalcular`, `indicadores_notificar` | `indicadores` | (funciones de 00015) | Código automático, qué se puede cambiar con mediciones, recálculo y aviso al responsable. |
| `mediciones_indicador_validar` | `mediciones_indicador` | `mediciones_indicador_validar()` | Periodo válido, vigente e iniciado; semestre abierto; la meta solo la cambia `es_admin_indicadores`; calcula resultado y cumplimiento. |
| `tareas_notificar_asignacion` | `tareas_planeacion` | `notificar_tarea_asignada()` | Notifica a los responsables nuevos (no al que asigna). |
| `seguimiento_updated_at` | `seguimiento_tareas` | `set_updated_at()` | `updated_at`. |
| `seguimiento_derivar_periodo` | `seguimiento_tareas` | `seguimiento_derivar_periodo()` | `mes`/`año` = los de `fecha_avance` (corrige el desfase UTC-5 de Medo). |
| `seguimiento_proteger_campos` | `seguimiento_tareas` | `seguimiento_proteger_campos()` | `revision_direccion` y `bloqueado` solo Rector/Admin General; no se puede cambiar `tarea_id`/`created_by`; no hay avances en tareas bloqueadas. |
| `seguimiento_notificar_revision` | `seguimiento_tareas` | `notificar_revision_direccion()` | Notifica al autor cuando se registra la revisión de dirección. |

### Tareas programadas (pg_cron)
- `gestinova-alertas-vencimiento`: `15 11 * * *` (6:15 a. m. Colombia) →
  `SELECT public.generar_alertas_vencimiento();`. Solo se crea si `pg_cron`
  está disponible al aplicar `00005` (si no, emite un NOTICE).

### Edge Functions (`supabase/functions/`)
| Función | Qué hace | Quién puede |
|---|---|---|
| `delete-user` | Borra el usuario de Auth (cascada a `profiles` y `notificaciones`); no a sí mismo. Body: `{ userId }`. | `rector`/`admin`, activo, con AAL2 |
| `reset-user-mfa` | Borra los factores TOTP del usuario e cierra sus sesiones con la RPC `admin_revoke_user_sessions` (00009). Body: `{ userId }`. | `rector`/`admin`, activo, con AAL2 |
| `supabase-monitor` | Llama a las `monitor_get_*` con service_role y devuelve métricas frente a los límites del plan Free. | `rector`/`admin`, activo, con AAL2 |

Solo usan las variables que Supabase inyecta (`SUPABASE_URL`,
`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).

---

## 5. Roles

Columna `profiles.role` (text con CHECK). Constantes en `src/types/types.ts`.

| Rol | Valor | Alcance |
|---|---|---|
| Rector | `rector` | Acceso total: configuración, bloqueo/desbloqueo, revisión de dirección. **Único** que elimina y bloquea planes operativos (00011, decisión de Rectoría). |
| Admin General | `admin` | Igual que Rector. |
| Admin Desarrollo Institucional | `admin_di` | Crea y edita todos los planes de acción (planeador). No bloquea ni revisa. |
| Líder de proceso | `lider` | Gestiona las **tareas** de los planes de su proceso (`profiles.proceso_id`) y registra avances en ellas. |
| Colaborador | `colaborador` | Rol por defecto. Ve todo en lectura; registra avances en las tareas donde es responsable. |

Permiso adicional **Talento Humano** (`profiles.gestiona_desempeno`, compatible con cualquier rol): administra
la Evaluación de Desempeño. Solo lo asigna el Rector, en *Configuración → Usuarios*.

Administración de **Indicadores**: no es un rol ni un permiso; la tiene el `lider` del proceso Gestión de Calidad, además de Rector y Admin General.

Menú por rol (UX, `AppLayout.tsx`): Inicio, Mapa de Procesos, Planes Operativos, Mis Tareas,
Desempeño e Indicadores (después de Seguimiento) para todos; Planes de Acción y Reportes para `rector`, `admin`, `admin_di`, `lider`;
Seguimiento y Configuración solo para `rector`, `admin`.

Reglas de cuenta:
- Toda cuenta nueva entra **inactiva** (`activo = false`) y como `colaborador`.
  Rector/Admin General la activa y asigna rol y proceso en *Configuración →
  Usuarios*. Mientras está inactiva ve "Tu cuenta está pendiente".
- El **primer Rector** se activa por SQL (ver `docs/MIGRACION.md` §6).
- Solo Google, restringido a `@cotecnova.edu.co` en tres capas: `hd` en el
  OAuth, comprobación en `AuthContext` y el trigger `handle_new_user`.
- **2FA TOTP obligatorio** (`MfaGuard` en el cliente + AAL2 en la base de datos).
- **Sesión con tope absoluto de 8 h** desde `last_sign_in_at`
  (`src/lib/session-policy.ts`, aviso 5 min antes). Hoy solo lo aplica el navegador.

---

## 6. Políticas de seguridad (RLS)

RLS activado en **todas** las tablas de `public`. Ninguna tabla tiene políticas
para `anon`: sin sesión no se lee nada (solo la RPC `keepalive()`).
"Activo" = `usuario_activo()` (perfil activo **y** sesión AAL2).
"Planeador" = `rector`, `admin`, `admin_di`. "Acceso total" = `rector`, `admin`.

| Tabla | Lectura (SELECT) | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `procesos` | activo | acceso total | acceso total | acceso total |
| `profiles` | el propio (aunque esté inactivo o sin AAL2); cualquier activo ve todos | — (solo trigger) | el propio si activo (trigger limita a nombre, cargo, foto); acceso total cualquiera | — (solo Edge Function `delete-user`) |
| `periodos_planeacion` | activo | planeador | planeador | planeador |
| `proyectos_planeacion`, `estrategias_planeacion`, `actividades_planeacion` | activo | planeador | planeador si no está `bloqueada` (acceso total siempre) | planeador si no está `bloqueada` (acceso total siempre) |
| `tareas_planeacion` | activo | `puede_gestionar_tareas` (planeador o líder del proceso) | ídem, si no está `bloqueada` (acceso total siempre) | ídem, si no está `bloqueada` (acceso total siempre) |
| `seguimiento_tareas` | activo | `puede_registrar_avance` (responsable, planeador o líder del proceso) | acceso total; o `puede_registrar_avance` si el avance no está `bloqueado` | ídem UPDATE |
| `notificaciones` | solo las propias | — (solo funciones del servidor) | solo las propias | solo las propias |
| `tipos_plan_operativo` | activo | acceso total | acceso total | acceso total |
| `planes_operativos` | activo | `puede_crear_plan_operativo` (planeador o líder del proceso) | ídem o responsable del plan (bloqueado: el trigger solo deja al Rector desbloquearlo) | **solo Rector**, si no está bloqueado |
| `tareas_operativas` | activo | `puede_editar_tareas_operativas` | ídem | ídem; con avances, **solo Rector** |
| `avances_operativos` | activo | `puede_registrar_avance_operativo` (además, responsables de la tarea) | ídem | ídem |
| `periodos_desempeno` | activo | Rector o Talento Humano | ídem | ídem |
| `conceptos_desempeno` | activo | — | — | — |
| `evaluaciones_desempeno` | `ve_evaluacion_de` (colaborador, jefe inmediato, líder del proceso, Talento Humano, Rector; **no** el Admin General) | `gestiona_evaluacion_de` (Rector o Talento Humano, nunca la propia) | jefe inmediato (conclusiones) o `gestiona_evaluacion_de` (jefe, KPI) | `gestiona_evaluacion_de`, solo en etapa 1 y borrador |
| `compromisos_`, `kpi_`, `potencialidades_desempeno` | quien ve la evaluación | `participa_en_evaluacion` (colaborador o jefe), con el acta en borrador | ídem; cada uno califica solo lo suyo (trigger) | ídem INSERT |
| `evidencias_desempeno` | quien ve la evaluación | `participa_en_evaluacion` | — | ídem INSERT (con las reglas del trigger) |
| `eventos_desempeno` | quien ve la evaluación | — (solo `accion_acta_desempeno`) | — | — |
| `indicadores` | activo | `es_admin_indicadores` | ídem | ídem |
| `mediciones_indicador` | activo | `puede_registrar_medicion` (administra, es el responsable o lidera el proceso), con el semestre abierto | ídem | ídem |
| `cierres_indicadores` | activo | `es_admin_indicadores` | — | ídem |

Además de RLS, los triggers reservan campos: `role`/`activo`/`proceso_id`/`email`
(perfil), `bloqueada` (planeación) y `revision_direccion`/`bloqueado`
(seguimiento) solo para Rector/Admin General. Las RPC `monitor_get_*` solo las
ejecuta `service_role`.

Reglas para cambios de seguridad:
1. **Nunca** confiar en el frontend para autorizar; toda regla nueva va en RLS
   o en un trigger, con su prueba en `supabase/tests/01_permisos.sql`.
2. Una política que bloquea un UPDATE/DELETE no da error: devuelve **0 filas
   afectadas**. Si "no se guarda" algo, revisar primero RLS, AAL2 y `activo`.
3. Nunca exponer la `service_role` en el frontend; solo en Edge Functions.
4. Funciones SECURITY DEFINER: `SET search_path = public` y `REVOKE`/`GRANT` explícitos.
5. Políticas siempre `TO authenticated` y pasando por `usuario_activo()` o
   sus derivados (políticas permisivas sin rol fueron el fallo crítico de Medo).
