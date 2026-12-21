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
Supabase (proyecto propio — Project Ref: por verificar, ver HANDOFF.md §5)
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
│   ├── di/                         # TareasTable, RegistroAvanceDialog, GanttChart, SelectorMeses; planes-operativos/ (diálogos del módulo)
│   ├── common/                     # NotificacionesBell (realtime), SessionExpiryNotice, PageMeta
│   └── RoleGuard.tsx               # Protección de secciones por rol (UX)
├── hooks/                          # use-session-expiry, use-debounce, use-mobile, use-toast
├── lib/                            # mfa, session-policy (8 h), dateUtils, assets (logos), utils
├── pages/                          # LoginPage, AuthCallbackPage, CuentaPendientePage, NotFound
├── pages/panel/                    # Dashboard, Tareas, MapaProcesos, Planeacion, PlanesOperativos, PlanOperativo, Seguimiento,
│                                   # Reportes, Perfil, Seguridad
├── pages/panel/configuracion/      # Usuarios, Procesos (estructura organizacional), Monitoreo
└── types/types.ts                  # UserRole, Profile y constantes de roles
supabase/
├── migrations/   # 00001…00006 — migraciones consolidadas (fuente de verdad del esquema)
├── functions/    # delete-user, reset-user-mfa, supabase-monitor (Deno)
├── tests/        # Pruebas de permisos sobre PostgreSQL local (stub de Supabase + casos T1–T21)
└── config.toml   # Mínimo: confirmaciones de email/teléfono desactivadas (sin project_id)
api/keepalive.js  # Función de Vercel (Vercel Cron) que llama a rpc/keepalive
.github/workflows/supabase-keepalive.yml  # Respaldo del keepalive cada 2 días
docs/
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
  (siguiente número libre; el último es `00012`). Nunca editar una migración ya aplicada.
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
| `actividades_planeacion` | `estrategia_id`, `descripcion`, `meta`, `ponderacion`, `bloqueada`. |
| `tareas_planeacion` | `actividad_id`, `descripcion`, `objetivo`, `meta`, `responsables_ids uuid[]` (≥ 1, índice GIN), `recursos`, `meses int[]` (meses programados, 1–12; base del % proyectado), `fecha_inicio` y `fecha_fin` (**derivadas de `meses` por trigger**; para vencimientos y orden), `bloqueada`. |

### Seguimiento (00003)
| Tabla | Columnas clave |
|---|---|
| `seguimiento_tareas` | `tarea_id` (CASCADE), `mes`, `año` (**derivados de `fecha_avance` por trigger**), `fecha_avance`, `descripcion_avance`, `medicion_avance` (0–100), `soporte_avance` (URL externa), `alertas` (default `'Ninguna'`), `revision_direccion` (default `'Pendiente revisión'`), `bloqueado`, `created_by`, `created_at`, `updated_at`. |

### Planes operativos (00011)
Un **único formato** para cualquier fuente (riesgos, SGC, grupos de interés…): el
tipo solo cambia los títulos de dos campos y la lista de clasificación.

| Tabla | Columnas clave |
|---|---|
| `tipos_plan_operativo` | Catálogo de fuentes: nombre, `etiqueta_origen`, `etiqueta_detalle`, opciones de clasificación. 3 tipos sembrados; lo administran Rector/Admin General. |
| `planes_operativos` | Tipo, proceso, `año`, nombre, responsable, objetivo, `bloqueado`. |
| `tareas_operativas` | `origen`, `detalle`, `clasificacion`, `descripcion`, `meta`, `indicador`, `recursos`, `responsables_ids uuid[]`, `meses int[]` (meses programados). |
| `avances_operativos` | Un avance por tarea y `mes` (UNIQUE): `porcentaje` ejecutado **en ese mes**, `descripcion`, `evidencia` (URL http/https), `observaciones`. La suma por tarea no pasa de 100. |

% esperado = meses programados transcurridos ÷ meses programados; ejecución de la
tarea = suma de avances; del plan = promedio simple de sus tareas. El cálculo está
en `esperado_tarea_operativa` / `get_resumen_planes_operativos(p_año, p_mes)` y se
repite en `src/lib/meses.ts` (planes de acción y operativos) y `src/lib/planesOperativos.ts`: **si cambia uno, cambiar el otro**.

Permisos: crea un planeador, o el líder para su proceso; edita además el
responsable del plan; registra avances además el responsable de la tarea.
Una tarea con avances solo la elimina el Rector. **Bloquear y eliminar planes es
exclusivo del rol `rector`** (`es_rector()`): aquí Admin General **no** equivale a
Rector, a diferencia del resto de la aplicación. Un plan bloqueado no admite
cambios de nadie hasta desbloquearlo.

Aún no están conectados con las actividades de los planes de acción, ni aparecen en
Mis Tareas, Seguimiento, Reportes o las alertas de vencimiento (ver HANDOFF.md §2).

### Notificaciones (00005)
| Tabla | Columnas clave |
|---|---|
| `notificaciones` | `user_id → profiles` (CASCADE), `tipo` (`tarea_asignada`, `revision_direccion`, `cuenta_activada`, `tarea_por_vencer`), `titulo`, `mensaje`, `link`, `leida`, `created_at`. En la publicación `supabase_realtime`. |

### Enums
**No hay tipos enum de Postgres.** Los dominios cerrados se validan con `CHECK`:
- `profiles.role`: `rector`, `admin`, `admin_di`, `lider`, `colaborador`.
- `procesos.eje`: `Estratégico`, `Misional`, `Apoyo`.
- `notificaciones.tipo`: texto libre; los valores usados son los cuatro de arriba.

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
| `calcular_ejecucion_tarea/actividad/estrategia/proyecto/proceso(id, p_año, p_mes=12)` | INVOKER | Tarea = suma de avances del año hasta el mes (tope 100); actividad = promedio simple; estrategia/proyecto/proceso = promedio ponderado. |
| `calcular_total_mensual_tarea(tarea, mes, año)`, `calcular_total_mensual(actividad, mes, año)` | INVOKER | Total registrado en un mes. |
| `calcular_proyectado_actividad/estrategia/proyecto/proceso(id, p_año, p_mes)` | INVOKER | Tarea = meses programados hasta el corte ÷ meses programados (`esperado_tarea_operativa`, la misma de los planes operativos); actividad = promedio simple; los demás = promedio ponderado, igual que la ejecución. `p_mes = 0`: el año no ha empezado. |
| `get_proceso_ejecucion_reporte(p_año, p_mes)` | INVOKER | Ejecución y proyectado por proceso. |
| `get_proyectos_by_proceso(p_proceso_nombre, p_año, p_mes)` | INVOKER | Proyectos de un proceso (por **nombre**). |
| `get_estrategias_by_proyecto_reporte(p_proyecto_id, p_año, p_mes)` | INVOKER | Estrategias de un proyecto. |
| `get_seguimientos_completo_excel(p_año)` | INVOKER | Detalle plano para el Excel de reportes. |
| `generar_alertas_vencimiento()` | DEFINER | Crea notificaciones de tareas que vencen en ≤ 7 días con < 100 %. Sin EXECUTE para clientes; la ejecuta pg_cron. |
| `monitor_get_db_size/table_sizes/active_connections/auth_users_count/storage_stats/buckets()` | DEFINER | Métricas; **solo `service_role`** (Edge Function `supabase-monitor`). |
| `keepalive()` | INVOKER | Devuelve `true`; ejecutable por `anon` (keepalive externo). |

Todas las RPC de cliente: `REVOKE … FROM PUBLIC, anon` + `GRANT … TO authenticated`.

### Triggers
| Trigger | Tabla | Función | Qué hace |
|---|---|---|---|
| `on_auth_user_created` | `auth.users` (AFTER INSERT) | `handle_new_user()` | Rechaza correos fuera de `@cotecnova.edu.co`; crea el perfil `colaborador`, **inactivo**, con nombre y foto de Google. |
| `profiles_updated_at` | `profiles` | `set_updated_at()` | `updated_at`. |
| `profiles_proteger_campos` | `profiles` (BEFORE UPDATE) | `proteger_campos_perfil()` | Solo Rector/Admin General cambian `role`, `activo`, `proceso_id`, `email`; nadie se quita su propio rol de administración ni se desactiva. |
| `profiles_notificar_activacion` | `profiles` | `notificar_cuenta_activada()` | Notificación de bienvenida al activar la cuenta. |
| `periodos_set_proceso` | `periodos_planeacion` | `periodo_set_proceso()` | Copia el nombre del proceso. |
| `procesos_propagar_nombre` | `procesos` | `procesos_propagar_nombre()` | Propaga un cambio de nombre a los periodos. |
| `proyectos/estrategias/actividades/tareas_proteger_bloqueo` | las 4 tablas | `proteger_bloqueo()` | Solo Rector/Admin General cambian `bloqueada`; en INSERT de otros roles se fuerza `false`. |
| `tareas_sincronizar_meses` | `tareas_planeacion` | `tareas_sincronizar_meses()` | Deriva las fechas de los `meses`; si solo llegan fechas, deduce los meses. |
| `tareas_validar_responsables` | `tareas_planeacion` | `validar_responsables()` | Responsables deben existir en `profiles`; elimina duplicados. |
| `profiles_quitar_responsable` | `profiles` (AFTER DELETE) | `quitar_responsable_eliminado()` | Quita la cuenta borrada de las tareas con más responsables. |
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
| Rector | `rector` | Acceso total: configuración, bloqueo/desbloqueo, revisión de dirección. |
| Admin General | `admin` | Igual que Rector. |
| Admin Desarrollo Institucional | `admin_di` | Crea y edita todos los planes de acción (planeador). No bloquea ni revisa. |
| Líder de proceso | `lider` | Gestiona las **tareas** de los planes de su proceso (`profiles.proceso_id`) y registra avances en ellas. |
| Colaborador | `colaborador` | Rol por defecto. Ve todo en lectura; registra avances en las tareas donde es responsable. |

Menú por rol (UX, `AppLayout.tsx`): Inicio, Mapa de Procesos, Planes Operativos y
Mis Tareas para todos; Planes de Acción y Reportes para `rector`, `admin`, `admin_di`, `lider`;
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
| `tipos_plan_operativo` | activo | acceso total | acceso total | acceso total |
| `planes_operativos` | activo | planeador o líder de su proceso | ídem o responsable del plan, si no está `bloqueado` (bloquear: solo `rector`) | solo `rector`, si no está `bloqueado` |
| `tareas_operativas` | activo | quien edita el plan, sin bloquear | ídem | ídem; con avances solo `rector` |
| `avances_operativos` | activo | quien edita el plan o responsable de la tarea, sin bloquear | ídem | ídem |
| `notificaciones` | solo las propias | — (solo funciones del servidor) | solo las propias | solo las propias |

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
