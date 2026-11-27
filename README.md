# GestiNOVA

Plataforma de **Desarrollo Institucional** de la **Corporación de Estudios
Tecnológicos del Norte del Valle (COTECNOVA)**: planes de acción por proceso,
tareas, seguimiento mensual de avances, revisión de dirección y reportes de
ejecución.

Forma parte de la familia NOVA (CampusNOVA, CrediNOVA, DocuNOVA) y comparte su
diseño, su acceso con Google + doble factor y su infraestructura (Supabase + Vercel).
Se extrajo del aplicativo de Medo.dev conservando **solo** el módulo de Desarrollo
Institucional (sin Talento Humano, Financiera ni Aprobaciones).

- **Frontend:** React 18 + Vite + TypeScript + TailwindCSS + shadcn/ui
- **Backend:** Supabase (Postgres con RLS, Auth, Edge Functions, Realtime)
- **Hosting:** Vercel

## Módulos

| Pantalla | Quién la usa |
| --- | --- |
| Inicio | Todos: mis tareas, vencimientos y ejecución por proceso |
| Mis Tareas | Todos: tareas asignadas, registro de avances, Gantt, informes PDF |
| Mapa de Procesos | Todos: personas y planes por eje / macroproceso / proceso |
| Planes de Acción | Rector, Admin General, Admin DI (todo); Líder de proceso (tareas de su proceso) |
| Seguimiento | Rector y Admin General: revisión de dirección y bloqueo de avances |
| Reportes | Rector, Admin General, Admin DI y Líderes: ejecución vs. proyectado, PDF y Excel |
| Configuración | Rector y Admin General: usuarios, estructura organizacional, monitoreo |

## Roles

| Rol | Valor | Permisos |
| --- | --- | --- |
| Rector | `rector` | Todo, incluido bloquear/desbloquear y revisión de dirección |
| Admin General | `admin` | Igual que Rector |
| Admin Desarrollo Institucional | `admin_di` | Crear y editar todos los planes de acción |
| Líder de proceso | `lider` | Ver el plan de su proceso y gestionar sus tareas |
| Colaborador | `colaborador` | Ver sus tareas y registrar avances |

Los permisos se aplican **en la base de datos** (RLS), no solo en la interfaz.

## Desarrollo local

```bash
pnpm install
cp .env.example .env   # VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
pnpm dev
pnpm typecheck
pnpm build
```

## Estructura

```
src/
├── components/   ui (shadcn), layouts, auth (MFA), di (tablas y diálogos de DI), common
├── contexts/     AuthContext (sesión Google, roles)
├── db/           cliente Supabase y api.ts (consultas de DI)
├── lib/          mfa, política de sesión, fechas, marca
├── pages/        login, callback, panel/*
└── routes.tsx
supabase/
├── migrations/   6 migraciones consolidadas (solo DI)
├── functions/    delete-user, reset-user-mfa, supabase-monitor
└── tests/        pruebas de permisos sobre PostgreSQL local
api/keepalive.js  Vercel Cron para que Supabase no se pause
docs/             MIGRACION.md (puesta en marcha) y REVISION_CODIGO.md
```

## Puesta en marcha

Ver **[docs/MIGRACION.md](docs/MIGRACION.md)**. Los hallazgos de la revisión del
código de Medo.dev y cómo se corrigieron están en
**[docs/REVISION_CODIGO.md](docs/REVISION_CODIGO.md)**.
