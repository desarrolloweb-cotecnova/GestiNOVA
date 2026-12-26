# Pruebas de permisos de la base de datos

Comprueban, sobre un PostgreSQL local (16+), que las migraciones aplican y que
las reglas de acceso funcionan: dominio @cotecnova.edu.co, doble factor (AAL2),
roles, líder de proceso, bloqueo, revisión de dirección, cálculo de ejecución y
notificaciones.

```bash
createdb gestinova_test
psql -d gestinova_test -f supabase/tests/00_stub_supabase.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d gestinova_test -f "$f"; done
psql -d gestinova_test -f supabase/tests/01_permisos.sql
psql -d gestinova_test -f supabase/tests/02_planes_operativos.sql   # después de 01: usa sus datos
psql -d gestinova_test -f supabase/tests/03_proyectado_por_meses.sql
psql -d gestinova_test -f supabase/tests/04_actividades_por_plan_operativo.sql   # usa los datos de 03
psql -d gestinova_test -f supabase/tests/05_evaluacion_desempeno.sql   # después de 01: usa sus datos
psql -d gestinova_test -f supabase/tests/06_indicadores.sql   # después de 01: usa sus datos
```

Cada bloque `--- Tn` (o `--- Pn`, `--- Mn`, `--- Vn`, `--- En`, `--- In`) indica el resultado esperado (ERROR, UPDATE 0, etc.).
NO ejecutes estos archivos en el proyecto real de Supabase.
