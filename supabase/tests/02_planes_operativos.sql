-- Pruebas de permisos de los planes operativos (00011). Se ejecuta DESPUÉS de
-- 01_permisos.sql, que crea as_user() y las cuentas 1 (rector) y 2 (admin DI).
\set ON_ERROR_STOP 0
\pset footer off
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-0000-0000-000000000011','po.admin@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000012','po.lider@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000013','po.responsable@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000014','po.ejecutor@cotecnova.edu.co'),
 ('00000000-0000-0000-0000-000000000015','po.ajeno@cotecnova.edu.co');
UPDATE profiles SET activo=true WHERE email LIKE 'po.%';
UPDATE profiles SET role='admin' WHERE email='po.admin@cotecnova.edu.co';
UPDATE profiles SET role='lider', proceso_id=(SELECT id FROM procesos WHERE nombre='A-GT - Gestión de TIC') WHERE email='po.lider@cotecnova.edu.co';

SET ROLE authenticated;
\echo '--- P1: hay 3 tipos; sin 2FA no se ve ninguno -> 3 y 0'
SELECT as_user('00000000-0000-0000-0000-000000000012'); SELECT count(*) FROM tipos_plan_operativo;
SELECT as_user('00000000-0000-0000-0000-000000000012','aal1'); SELECT count(*) FROM tipos_plan_operativo;
\echo '--- P2: el líder no crea tipos -> ERROR RLS'
SELECT as_user('00000000-0000-0000-0000-000000000012');
INSERT INTO tipos_plan_operativo(nombre) VALUES ('Otro');
\echo '--- P3: el líder no crea planes de otro proceso -> ERROR RLS'
INSERT INTO planes_operativos(tipo_id,proceso_id,nombre,año,responsable_id) SELECT t.id,p.id,'X',2026,auth.uid() FROM tipos_plan_operativo t, procesos p WHERE t.nombre LIKE '%Riesgos' AND p.nombre='M-GF - Formación';
\echo '--- P4: el líder crea el de su proceso; bloqueado se fuerza a false -> f'
INSERT INTO planes_operativos(id,tipo_id,proceso_id,nombre,año,responsable_id,bloqueado) SELECT 'a0000000-0000-0000-0000-000000000001',t.id,p.id,'Riesgos TIC',2026,'00000000-0000-0000-0000-000000000013',true FROM tipos_plan_operativo t, procesos p WHERE t.nombre LIKE '%Riesgos' AND p.nombre='A-GT - Gestión de TIC';
SELECT bloqueado FROM planes_operativos;
\echo '--- P5: sin responsable -> ERROR'
INSERT INTO planes_operativos(tipo_id,proceso_id,nombre,año) SELECT tipo_id,proceso_id,'Y',2026 FROM planes_operativos;
\echo '--- P6: un colaborador no crea planes -> ERROR RLS'
SELECT as_user('00000000-0000-0000-0000-000000000015');
INSERT INTO planes_operativos(tipo_id,proceso_id,nombre,año,responsable_id) SELECT tipo_id,proceso_id,'Z',2026,auth.uid() FROM planes_operativos;
\echo '--- P7: ni agrega tareas a un plan ajeno -> ERROR RLS'
INSERT INTO tareas_operativas(plan_id,origen,descripcion,meta,responsables_ids,meses) VALUES ('a0000000-0000-0000-0000-000000000001','R','D','M',ARRAY[auth.uid()],'{2}');
\echo '--- P8: el responsable del plan sí; meses normalizados -> {2,3,4,5}'
SELECT as_user('00000000-0000-0000-0000-000000000013');
INSERT INTO tareas_operativas(id,plan_id,origen,descripcion,meta,responsables_ids,meses) VALUES
 ('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','Caída del servidor','Respaldos','4','{00000000-0000-0000-0000-000000000014}','{5,3,2,3,4}'),
 ('b0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','Phishing','Capacitar','1','{00000000-0000-0000-0000-000000000014}','{3}');
SELECT meses FROM tareas_operativas WHERE id='b0000000-0000-0000-0000-000000000001';
\echo '--- P9: mes 13 -> ERROR CHECK'
INSERT INTO tareas_operativas(plan_id,origen,descripcion,meta,responsables_ids,meses) VALUES ('a0000000-0000-0000-0000-000000000001','R','D','M',ARRAY[auth.uid()],'{13}');
\echo '--- P10: el responsable no puede pasar el plan a otro proceso -> ERROR'
UPDATE planes_operativos SET proceso_id=(SELECT id FROM procesos WHERE nombre='M-GF - Formación');
\echo '--- P11: el ejecutor recibió 2 avisos con enlace al plan -> 2'
SELECT as_user('00000000-0000-0000-0000-000000000014');
SELECT count(*) FROM notificaciones WHERE link='/panel/planes-operativos/a0000000-0000-0000-0000-000000000001';
\echo '--- P12: el ejecutor registra febrero (25) y marzo (25), no edita la tarea -> OK, OK, UPDATE 0'
INSERT INTO avances_operativos(id,tarea_id,mes,porcentaje,descripcion) VALUES ('c0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001',2,25,'ok');
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES ('b0000000-0000-0000-0000-000000000001',3,25,'ok');
UPDATE tareas_operativas SET meta='hack';
\echo '--- P13: mes repetido -> ERROR unique; total > 100 -> ERROR; editar a 80 -> ERROR; enlace javascript -> ERROR'
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES ('b0000000-0000-0000-0000-000000000001',3,5,'x');
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES ('b0000000-0000-0000-0000-000000000001',4,51,'x');
UPDATE avances_operativos SET porcentaje=80 WHERE id='c0000000-0000-0000-0000-000000000001';
UPDATE avances_operativos SET evidencia='javascript:alert(1)' WHERE id='c0000000-0000-0000-0000-000000000001';
\echo '--- P14: una persona ajena no registra ni borra avances -> ERROR RLS, DELETE 0'
SELECT as_user('00000000-0000-0000-0000-000000000015');
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES ('b0000000-0000-0000-0000-000000000001',5,5,'x');
DELETE FROM avances_operativos;
\echo '--- P15: resumen a marzo -> 2 tareas, 0 cumplidas, 1 atrasada, ejecución 25, esperado 75; en mes 0 -> 0 y 0'
SELECT total_tareas,tareas_cumplidas,tareas_atrasadas,porcentaje_ejecucion,porcentaje_esperado FROM get_resumen_planes_operativos(2026,3);
SELECT tareas_atrasadas,porcentaje_ejecucion,porcentaje_esperado FROM get_resumen_planes_operativos(2026,0);
\echo '--- P16: Admin General no elimina ni bloquea -> DELETE 0, ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000011');
DELETE FROM planes_operativos;
UPDATE planes_operativos SET bloqueado=true;
\echo '--- P17: el responsable no borra tareas con avances, sí las que no tienen -> DELETE 1'
SELECT as_user('00000000-0000-0000-0000-000000000013');
DELETE FROM tareas_operativas;
\echo '--- P18: el Rector bloquea -> UPDATE 1; queda congelado: UPDATE 0, ERROR RLS, ERROR, DELETE 0'
SELECT as_user('00000000-0000-0000-0000-000000000001');
UPDATE planes_operativos SET bloqueado=true;
SELECT as_user('00000000-0000-0000-0000-000000000014');
UPDATE avances_operativos SET porcentaje=1;
INSERT INTO avances_operativos(tarea_id,mes,porcentaje,descripcion) VALUES ('b0000000-0000-0000-0000-000000000001',5,5,'x');
SELECT as_user('00000000-0000-0000-0000-000000000011');
UPDATE planes_operativos SET nombre='hack';
SELECT as_user('00000000-0000-0000-0000-000000000001');
DELETE FROM planes_operativos;
RESET ROLE;
\echo '--- P19: se puede borrar la cuenta del responsable aunque el plan esté bloqueado; el plan queda sin responsable -> t'
SELECT set_config('request.jwt.claims','{}',false);
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000000013';
SELECT responsable_id IS NULL FROM planes_operativos;
\echo '--- P19b: y la del ejecutor, autor de los avances -> los 2 avances se conservan'
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000000014';
SELECT count(*) FROM avances_operativos;
SET ROLE authenticated;
\echo '--- P20: el Rector desbloquea y elimina; se borran tareas y avances -> UPDATE 1, DELETE 1, 0'
SELECT as_user('00000000-0000-0000-0000-000000000001');
UPDATE planes_operativos SET bloqueado=false;
DELETE FROM planes_operativos;
SELECT (SELECT count(*) FROM tareas_operativas)+(SELECT count(*) FROM avances_operativos);
RESET ROLE;
\echo '--- P21: anon no tiene acceso -> ERROR'
SET ROLE anon; SELECT count(*) FROM planes_operativos; RESET ROLE;
