-- Actividades medidas con un plan operativo (00013). Ejecutar después de 01, 02 y 03
-- (usa el plan de acción 2029 de 03: A1 pesa 75 y A2 pesa 25 en el proyecto).
\set ON_ERROR_STOP 0
\pset footer off
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', false);
\echo '--- V0: datos (planes operativos 2029, 2030 y de otro proceso; líder del proceso y líder ajeno)'
UPDATE tareas_planeacion SET meses='{2}' WHERE id='a5000000-0000-0000-0000-000000000002';
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-0000-0000-000000000021','v.lider@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000022','v.ajeno@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000023','v.colab@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000024','v.admin@cotecnova.edu.co');
UPDATE profiles SET activo=true WHERE email LIKE 'v.%';
UPDATE profiles SET role='admin' WHERE email='v.admin@cotecnova.edu.co';
UPDATE profiles SET role='lider', proceso_id=(SELECT proceso_id FROM periodos_planeacion WHERE id='a1000000-0000-0000-0000-000000000001') WHERE email='v.lider@cotecnova.edu.co';
UPDATE profiles SET role='lider', proceso_id=(SELECT id FROM procesos ORDER BY orden DESC LIMIT 1) WHERE email='v.ajeno@cotecnova.edu.co';
INSERT INTO planes_operativos(id,tipo_id,proceso_id,nombre,año)
  SELECT x.id::uuid, (SELECT id FROM tipos_plan_operativo LIMIT 1), p.proceso_id, x.n, x.a
  FROM periodos_planeacion p, (VALUES ('d1000000-0000-0000-0000-000000000001','PO 2029',2029),
    ('d1000000-0000-0000-0000-000000000002','PO 2030',2030)) x(id,n,a) WHERE p.id='a1000000-0000-0000-0000-000000000001';
INSERT INTO planes_operativos(id,tipo_id,proceso_id,nombre,año)
  SELECT 'd1000000-0000-0000-0000-000000000003', (SELECT id FROM tipos_plan_operativo LIMIT 1), (SELECT id FROM procesos ORDER BY orden DESC LIMIT 1), 'PO ajeno', 2029;
INSERT INTO tareas_operativas(id,plan_id,origen,descripcion,meta,responsables_ids,meses) VALUES
 ('d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','R1','T1','M','{00000000-0000-0000-0000-000000000023}','{1,2,3,4}'),
 ('d2000000-0000-0000-0000-000000000002','d1000000-0000-0000-0000-000000000001','R2','T2','M','{00000000-0000-0000-0000-000000000023}','{3,6}');
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES
 ('d2000000-0000-0000-0000-000000000001',1,30,'x'), ('d2000000-0000-0000-0000-000000000001',5,40,'x'),
 ('d2000000-0000-0000-0000-000000000002',3,50,'x');
SET ROLE authenticated;
\echo '--- V1: colaborador, líder ajeno y líder sin 2FA no vinculan -> 3 ERROR de permisos'
SELECT as_user('00000000-0000-0000-0000-000000000023'); SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001');
SELECT as_user('00000000-0000-0000-0000-000000000022'); SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001');
SELECT as_user('00000000-0000-0000-0000-000000000021','aal1'); SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001');
\echo '--- V2: plan de otro año, de otro proceso o inexistente -> 3 ERROR mismo proceso y año'
SELECT as_user('00000000-0000-0000-0000-000000000021');
SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000002');
SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000003');
SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000009');
\echo '--- V3: antes de vincular, a marzo: ejecución 0, proyectado 25 (1 de 4 meses)'
SELECT calcular_ejecucion_actividad('a4000000-0000-0000-0000-000000000001',2029,3), calcular_proyectado_actividad('a4000000-0000-0000-0000-000000000001',2029,3);
\echo '--- V4: el líder del proceso vincula; el resto de la actividad sigue vedado -> OK, UPDATE 0'
SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001');
UPDATE actividades_planeacion SET descripcion='hack';
\echo '--- V5: actividad = plan: mar 40.00 y 62.50 | jun 60.00 y 100 | mes 0: 0 y 0 | 2028: 0 y 0 | 2030: 60 y 100'
SELECT a, m, calcular_ejecucion_actividad('a4000000-0000-0000-0000-000000000001',a,m) e, calcular_proyectado_actividad('a4000000-0000-0000-0000-000000000001',a,m) p
FROM (VALUES (2029,3),(2029,6),(2029,0),(2028,12),(2030,1)) x(a,m);
\echo '--- V6: sube ponderado al reporte del proceso a marzo -> ejecución 30.00 (40x75 %), proyectado 71.88 (62.5x75 % + 100x25 %)'
SELECT porcentaje_ejecucion, porcentaje_proyectado FROM get_proceso_ejecucion_reporte(2029,3) WHERE porcentaje_proyectado > 0;
\echo '--- V7: coincide con el resumen de Planes Operativos -> 40.0 y 62.5'
SELECT porcentaje_ejecucion, porcentaje_esperado FROM get_resumen_planes_operativos(2029,3) WHERE plan_id='d1000000-0000-0000-0000-000000000001';
\echo '--- V8: plan vinculado: no cambia de año (ERROR); otros campos sí (UPDATE 1); el Rector no lo elimina (ERROR FK)'
SELECT as_user('00000000-0000-0000-0000-000000000001');
UPDATE planes_operativos SET año=2030 WHERE id='d1000000-0000-0000-0000-000000000001';
UPDATE planes_operativos SET objetivo='o' WHERE id='d1000000-0000-0000-0000-000000000001';
DELETE FROM planes_operativos WHERE id='d1000000-0000-0000-0000-000000000001';
\echo '--- V9: actividad bloqueada: el líder no cambia la fuente (ERROR); Admin General sí -> OK'
SELECT toggle_bloqueo_actividad('a4000000-0000-0000-0000-000000000001', true);
SELECT as_user('00000000-0000-0000-0000-000000000021'); SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001', NULL);
SELECT as_user('00000000-0000-0000-0000-000000000024'); SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001', NULL);
\echo '--- V10: desvinculada, las tareas vuelven a contar -> 0 y 25'
SELECT calcular_ejecucion_actividad('a4000000-0000-0000-0000-000000000001',2029,3), calcular_proyectado_actividad('a4000000-0000-0000-0000-000000000001',2029,3);
\echo '--- V11: plan sin tareas -> 0 y 0; actividad inexistente -> 0 y 0'
RESET ROLE; SELECT set_config('request.jwt.claims','{}',false);
INSERT INTO planes_operativos(id,tipo_id,proceso_id,nombre,año) SELECT 'd1000000-0000-0000-0000-000000000004',tipo_id,proceso_id,'Vacío',2029 FROM planes_operativos WHERE id='d1000000-0000-0000-0000-000000000001';
UPDATE actividades_planeacion SET plan_operativo_id='d1000000-0000-0000-0000-000000000004' WHERE id='a4000000-0000-0000-0000-000000000002';
SELECT calcular_ejecucion_actividad(id,2029,12), calcular_proyectado_actividad(id,2029,12) FROM (VALUES ('a4000000-0000-0000-0000-000000000002'::uuid),('a4000000-0000-0000-0000-000000000099')) x(id);
\echo '--- V12: alertas: vencen hoy una tarea que cuenta y una que no -> solo 1 ("Cuenta")'
UPDATE tareas_planeacion SET descripcion='No cuenta' WHERE actividad_id='a4000000-0000-0000-0000-000000000002';
UPDATE tareas_planeacion SET descripcion='Cuenta' WHERE actividad_id='a4000000-0000-0000-0000-000000000001';
ALTER TABLE tareas_planeacion DISABLE TRIGGER tareas_sincronizar_meses;
UPDATE tareas_planeacion SET fecha_inicio=(now() AT TIME ZONE 'America/Bogota')::date, fecha_fin=(now() AT TIME ZONE 'America/Bogota')::date WHERE id::text LIKE 'a5%';
ALTER TABLE tareas_planeacion ENABLE TRIGGER tareas_sincronizar_meses;
SELECT generar_alertas_vencimiento() > 0 AS genero;
SELECT DISTINCT split_part(mensaje,'"',2) AS tarea FROM notificaciones WHERE tipo='tarea_por_vencer' AND mensaje ~ '"(No cuenta|Cuenta)"';
SET ROLE authenticated; SELECT as_user('00000000-0000-0000-0000-000000000001');
\echo '--- V13: el Rector elimina el plan ya desvinculado -> DELETE 1'
DELETE FROM planes_operativos WHERE id='d1000000-0000-0000-0000-000000000001';
RESET ROLE;
\echo '--- V14: anon no vincula ni calcula -> 2 ERROR permission denied'
SET ROLE anon;
SELECT vincular_plan_operativo('a4000000-0000-0000-0000-000000000001', NULL);
SELECT * FROM calcular_plan_operativo('d1000000-0000-0000-0000-000000000004',2029,12);
RESET ROLE;
