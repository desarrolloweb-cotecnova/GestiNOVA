-- Proyectado de los planes de acción por meses (00012). Ejecutar después de 01 y 02.
\echo '--- M0: datos (plan 2029: E1 pesa 75 y E2 pesa 25)'
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', false);
INSERT INTO periodos_planeacion(id, proceso_id, año)
  SELECT 'a1000000-0000-0000-0000-000000000001', id, 2029 FROM procesos ORDER BY orden LIMIT 1;
INSERT INTO proyectos_planeacion(id, periodo_id, nombre, ponderacion) VALUES
  ('a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'P', 100);
INSERT INTO estrategias_planeacion(id, proyecto_id, nombre, ponderacion) VALUES
  ('a3000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'E1', 75),
  ('a3000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', 'E2', 25);
INSERT INTO actividades_planeacion(id, estrategia_id, descripcion, ponderacion) VALUES
  ('a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'A1', 100),
  ('a4000000-0000-0000-0000-000000000002', 'a3000000-0000-0000-0000-000000000002', 'A2', 100);
INSERT INTO tareas_planeacion(id, actividad_id, descripcion, responsables_ids, meses) VALUES
  ('a5000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001', 'Trimestral',
   ARRAY(SELECT id FROM profiles LIMIT 1), '{12,3,9,6,3}'),
  ('a5000000-0000-0000-0000-000000000002', 'a4000000-0000-0000-0000-000000000002', 'Febrero',
   ARRAY(SELECT id FROM profiles LIMIT 1), '{2}');
\echo '--- M1: meses ordenados y sin repetir; fechas derivadas -> {3,6,9,12} 2029-03-01 2029-12-31 | {2} 2029-02-01 2029-02-28'
SELECT meses, fecha_inicio, fecha_fin FROM tareas_planeacion WHERE id::text LIKE 'a5%' ORDER BY id;
\echo '--- M2: proyectado del proceso (ponderado) por mes: ene 0 | feb 25 | mar 43.75 | jun 62.50 | dic 100'
SELECT m, calcular_proyectado_proceso('a1000000-0000-0000-0000-000000000001', 2029, m) FROM unnest(ARRAY[1,2,3,6,12]) m;
\echo '--- M3: corte en otro año -> 0 antes | 100 después | 0 con mes 0'
SELECT calcular_proyectado_proceso('a1000000-0000-0000-0000-000000000001', 2028, 12),
       calcular_proyectado_proceso('a1000000-0000-0000-0000-000000000001', 2030, 1),
       calcular_proyectado_proceso('a1000000-0000-0000-0000-000000000001', 2029, 0);
\echo '--- M4: frontend anterior, solo fechas (15 abr - 2 jun) -> {4,5,6} y conserva las fechas'
UPDATE tareas_planeacion SET fecha_inicio='2029-04-15', fecha_fin='2029-06-02' WHERE id='a5000000-0000-0000-0000-000000000002'
  RETURNING meses, fecha_inicio, fecha_fin;
\echo '--- M5: cambiar los meses recalcula las fechas -> {1,2} 2029-01-01 2029-02-28'
UPDATE tareas_planeacion SET meses='{2,1}' WHERE id='a5000000-0000-0000-0000-000000000002'
  RETURNING meses, fecha_inicio, fecha_fin;
\echo '--- M6: sin meses o mes 13 -> ERROR (check) en ambos'
UPDATE tareas_planeacion SET meses='{}' WHERE id='a5000000-0000-0000-0000-000000000002';
UPDATE tareas_planeacion SET meses='{13}' WHERE id='a5000000-0000-0000-0000-000000000002';
\echo '--- M7: anon no calcula -> ERROR permission denied'
SET ROLE anon;
SELECT calcular_proyectado_actividad('a4000000-0000-0000-0000-000000000001', 2029, 12);
RESET ROLE;
\echo '--- M8: rector con 2FA: reportes por mes -> ejecución 0, proyectado 43.75 (proyecto), 25 y 100 a mar'
UPDATE tareas_planeacion SET meses='{2}' WHERE id='a5000000-0000-0000-0000-000000000002';
SET ROLE authenticated; SELECT as_user('00000000-0000-0000-0000-000000000001');
SELECT porcentaje_ejecucion, porcentaje_proyectado FROM get_proceso_ejecucion_reporte(2029, 3);
SELECT estrategia_nombre, porcentaje_proyectado FROM get_estrategias_by_proyecto_reporte('a2000000-0000-0000-0000-000000000001', 2029, 3) ORDER BY 1;
SELECT count(*) AS filas_excel, count(meses) AS con_meses FROM get_seguimientos_completo_excel(2027);
RESET ROLE;
