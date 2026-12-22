# Puesta en marcha de GestiNOVA (fuera de Medo.dev)

Guía para dejar GestiNOVA funcionando con infraestructura propia, igual que
CampusNOVA y CrediNOVA:

- **Supabase** propio: base de datos, Auth, Edge Functions.
- **Vercel** con la cuenta `gestinova@cotecnova.edu.co`: el frontend.
- **GitHub** `desarrolloweb-cotecnova/GestiNOVA`: el código.
- **Acceso**: Google (`@cotecnova.edu.co`) + doble factor TOTP (Google Authenticator).

GestiNOVA arranca **vacío para el año 2027**: no se migran datos de Medo.dev.
Solo contiene el módulo de **Desarrollo Institucional**; Talento Humano,
Financiera y Aprobaciones quedan fuera.

---

## 0. Resumen

| Pieza | Dónde vive | Qué hay que hacer |
| --- | --- | --- |
| Frontend (Vite/React) | Vercel | Importar el repo y poner 2 variables de entorno |
| Base de datos + permisos (RLS) | Supabase | Aplicar las 6 migraciones |
| Autenticación | Supabase Auth + Google OAuth | Activar Google y MFA (TOTP) |
| Funciones del servidor | Supabase Edge Functions | Desplegar 3 funciones |
| Notificaciones | Base de datos (triggers + `pg_cron`) | Nada: lo crean las migraciones |
| Keepalive | Vercel Cron + GitHub Actions | Configurar 2 secrets en GitHub |

---

## 1. Requisitos

1. Cuenta de **Supabase** (puedes entrar con `gestinova@cotecnova.edu.co`).
2. Cuenta de **Vercel** con `gestinova@cotecnova.edu.co`.
3. Acceso a **Google Cloud Console** con una cuenta que administre `cotecnova.edu.co`.
4. En tu equipo: Node.js ≥ 20, `pnpm` y la **Supabase CLI** (`npm i -g supabase`).

---

## 2. Crear el proyecto de Supabase

1. <https://supabase.com/dashboard> → **New project** → nombre `gestinova`,
   región más cercana. Guarda la contraseña de la base de datos.
2. **Settings → API**: copia **Project URL** (`VITE_SUPABASE_URL`) y la clave
   **anon public** (`VITE_SUPABASE_ANON_KEY`). La `service_role` **nunca** va
   en el frontend.
3. Anota el **Project Ref** (el `xxxx` de `xxxx.supabase.co`).

## 3. Aplicar la base de datos

```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase db push --remote
```

O bien, en **SQL Editor**, ejecuta en orden los archivos de `supabase/migrations/`:

| Migración | Contenido |
| --- | --- |
| `00001_perfiles_y_estructura_organizacional` | Perfiles, roles, procesos (con los 16 procesos actuales), alta automática con Google |
| `00002_planeacion` | Periodo → Proyecto → Estrategia → Actividad → Tarea, bloqueo y permisos |
| `00003_seguimiento` | Avances mensuales, revisión de dirección, bloqueo |
| `00004_calculos_y_reportes` | % de ejecución, % proyectado y funciones de reportes |
| `00005_notificaciones` | Notificaciones en la app y alerta diaria de tareas por vencer |
| `00006_monitoreo_keepalive_realtime` | Monitoreo, función `keepalive()` y tiempo real |
| `00007` y `00008` | Cuentas iniciales: Rector y Admin General |
| `00009_sesiones_y_responsables` | Cierre de sesiones al restablecer el 2FA y responsables eliminados |
| `00010_permisos_tablas` | Permisos (`GRANT`) de las tablas; sin ella nadie puede entrar (error `42501`) |
| `00011_planes_operativos` | Módulo Planes Operativos: tipos, planes, tareas, avances mensuales y permisos |
| `00012_proyectado_por_meses` | % proyectado de los planes de acción según los meses programados |
| `00013_actividades_por_plan_operativo` | Actividades de los planes de acción medidas con un plan operativo |

> `00005` programa la alerta diaria con **pg_cron** si la extensión existe. Si
> aparece el aviso "pg_cron no disponible", actívala en **Database → Extensions →
> pg_cron** y vuelve a ejecutar solo el bloque final de esa migración.

## 4. Desplegar las Edge Functions

```bash
supabase functions deploy delete-user reset-user-mfa supabase-monitor
```

No necesitan secrets adicionales: `SUPABASE_URL`, `SUPABASE_ANON_KEY` y
`SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase.

| Función | Para qué |
| --- | --- |
| `delete-user` | Eliminar una cuenta (Configuración → Usuarios) |
| `reset-user-mfa` | Restablecer el doble factor de alguien que perdió el celular |
| `supabase-monitor` | Pantalla de Monitoreo (uso frente a límites del plan Free) |

Las tres exigen que quien llama sea **Rector o Admin General**, activo y con doble factor.

## 5. Autenticación

### 5.1 Cliente OAuth de Google

1. <https://console.cloud.google.com/> → proyecto `GestiNOVA`.
2. **Pantalla de consentimiento OAuth** → tipo **Interno** (solo `@cotecnova.edu.co`).
3. **Credenciales → ID de cliente OAuth → Aplicación web**.
   URI de redireccionamiento: `https://TU_PROJECT_REF.supabase.co/auth/v1/callback`
4. Guarda **Client ID** y **Client Secret**.

### 5.2 En Supabase

1. **Authentication → Providers → Google**: activar y pegar Client ID / Secret.
2. **Authentication → Providers → Email**: **desactivar** (solo Google).
3. **Authentication → URL Configuration**:
   - Site URL: `https://gestinova.vercel.app` (o el dominio final).
   - Redirect URLs: `https://gestinova.vercel.app/auth/callback` y
     `http://localhost:5173/auth/callback` (desarrollo).
4. **Authentication → Multi-Factor**: habilitar **TOTP** (enroll + verify).

Doble barrera de dominio: Google solo ofrece cuentas del dominio (tipo
Interno + `hd=cotecnova.edu.co`) y además la base de datos rechaza cualquier
correo que no termine en `@cotecnova.edu.co`.

## 6. Primer administrador

1. Despliega la app (paso 7) y entra con tu cuenta. Configura Google Authenticator.
   Verás "Tu cuenta está pendiente".
2. En **SQL Editor** ejecuta (con tu correo):

```sql
update public.profiles
set role = 'rector', activo = true
where email = 'rector@cotecnova.edu.co';
```

3. Recarga la página. Desde **Configuración → Usuarios** activa a las demás
   personas y asígnales rol y proceso a medida que vayan entrando.

## 7. Publicar en Vercel

1. Vercel (`gestinova@cotecnova.edu.co`) → **Add New → Project** → importa
   `desarrolloweb-cotecnova/GestiNOVA`. Framework: **Vite** (lo toma de `vercel.json`).
2. **Environment Variables** (Production y Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - Opcional: `CRON_SECRET` (protege `/api/keepalive`).
3. **Deploy**. Si el dominio no es `gestinova.vercel.app`, actualiza las URLs del paso 5.2.

## 8. Keepalive (que Supabase no pause el proyecto)

- **Vercel Cron (principal)**: `vercel.json` llama a `/api/keepalive` cada día;
  esa ruta consulta `rpc/keepalive` en Supabase. Verifícalo en Vercel →
  Settings → Cron Jobs.
- **GitHub Actions (respaldo)**: `.github/workflows/supabase-keepalive.yml`.
  Crea en GitHub → Settings → Secrets and variables → Actions los secrets
  `SUPABASE_URL` y `SUPABASE_ANON_KEY`, y ejecútalo una vez a mano.

## 9. Lista de comprobación

- [ ] Las 6 migraciones aplicadas sin errores; RLS activo en todas las tablas.
- [ ] Google activo, Email desactivado, TOTP activo.
- [ ] 3 Edge Functions desplegadas.
- [ ] Variables de entorno en Vercel y despliegue correcto.
- [ ] Primer Rector activado por SQL.
- [ ] Crear el primer periodo 2027 en **Planes de Acción → Nuevo Periodo**.
- [ ] Keepalive verificado (Vercel Cron y GitHub Actions).
- [ ] Reemplazar el logo provisional en versión clara (`public/Logo_GestiNOVA_Verde.svg`) por el oficial (el logo a color y los iconos ya lo son).
