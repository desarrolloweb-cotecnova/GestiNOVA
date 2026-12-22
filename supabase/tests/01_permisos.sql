-- Pruebas de permisos (RLS) de GestiNOVA. Ver supabase/tests/README.md
\set ON_ERROR_STOP 0
\pset footer off
-- usuarios
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-0000-0000-000000000001','rector@cotecnova.edu.co','{"full_name":"Rector"}'),
 ('00000000-0000-0000-0000-000000000002','di@cotecnova.edu.co','{"full_name":"Admin DI"}'),
 ('00000000-0000-0000-0000-000000000003','lider@cotecnova.edu.co','{"full_name":"Lider TIC"}'),
 ('00000000-0000-0000-0000-000000000004','colab@cotecnova.edu.co','{"full_name":"Colab"}'),
 ('00000000-0000-0000-0000-000000000005','lider2@cotecnova.edu.co','{"full_name":"Lider Otro"}');
\echo '--- T1: correo externo debe FALLAR'
INSERT INTO auth.users(email) VALUES ('x@gmail.com');
SELECT email, role, activo FROM profiles ORDER BY email;
-- bootstrap rector
UPDATE profiles SET role='rector', activo=true WHERE email='rector@cotecnova.edu.co';

CREATE OR REPLACE FUNCTION as_user(uid text, aal text DEFAULT 'aal2') RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims', json_build_object('sub',uid,'aal',aal,'role','authenticated')::text, false); END $$;
GRANT EXECUTE ON FUNCTION as_user(text,text) TO authenticated, anon;

SET ROLE authenticated;
\echo '--- T2: rector sin 2FA (aal1) no ve procesos -> 0'
SELECT as_user('00000000-0000-0000-0000-000000000001','aal1'); SELECT count(*) FROM procesos;
\echo '--- T3: rector con 2FA ve procesos -> 16'
SELECT as_user('00000000-0000-0000-0000-000000000001'); SELECT count(*) FROM procesos;
UPDATE profiles SET activo=true, role='admin_di' WHERE email='di@cotecnova.edu.co';
UPDATE profiles SET activo=true, role='lider', proceso_id=(SELECT id FROM procesos WHERE nombre='A-GT - Gestión de TIC') WHERE email='lider@cotecnova.edu.co';
UPDATE profiles SET activo=true, role='lider', proceso_id=(SELECT id FROM procesos WHERE nombre='M-GF - Formación') WHERE email='lider2@cotecnova.edu.co';
UPDATE profiles SET activo=true, proceso_id=(SELECT id FROM procesos WHERE nombre='A-GT - Gestión de TIC') WHERE email='colab@cotecnova.edu.co';
\echo '--- T4: rector no puede quitarse su rol -> ERROR'
UPDATE profiles SET role='colaborador' WHERE email='rector@cotecnova.edu.co';
\echo '--- T5: colaborador no puede subirse de rol -> ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000004');
UPDATE profiles SET role='rector' WHERE id=auth.uid();
\echo '--- T6: colaborador sí puede cambiar su cargo -> UPDATE 1'
UPDATE profiles SET cargo='Analista' WHERE id=auth.uid();
\echo '--- T7: colaborador no puede crear periodo -> ERROR RLS'
INSERT INTO periodos_planeacion(proceso_id,año) SELECT id,2027 FROM procesos WHERE nombre='A-GT - Gestión de TIC';
\echo '--- T8: admin DI crea la estructura'
SELECT as_user('00000000-0000-0000-0000-000000000002');
INSERT INTO periodos_planeacion(id,proceso_id,año) SELECT '10000000-0000-0000-0000-000000000001',id,2027 FROM procesos WHERE nombre='A-GT - Gestión de TIC';
INSERT INTO proyectos_planeacion(id,periodo_id,nombre,ponderacion,bloqueada) VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Proyecto TIC',100,true);
INSERT INTO estrategias_planeacion(id,proyecto_id,nombre,ponderacion,resultado_esperado) VALUES ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Estrategia',100,'R');
INSERT INTO actividades_planeacion(id,estrategia_id,descripcion,meta,ponderacion) VALUES ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Actividad','M',100);
SELECT proceso, año FROM periodos_planeacion;
\echo '--- T8b: admin DI no pudo crear el proyecto bloqueado (bloqueada forzada a false)'
SELECT bloqueada FROM proyectos_planeacion;
\echo '--- T9: líder de OTRO proceso no puede crear tarea -> ERROR RLS'
SELECT as_user('00000000-0000-0000-0000-000000000005');
INSERT INTO tareas_planeacion(actividad_id,descripcion,responsables_ids,fecha_inicio,fecha_fin) VALUES ('40000000-0000-0000-0000-000000000001','X','{00000000-0000-0000-0000-000000000004}','2027-01-01','2027-12-31');
\echo '--- T10: líder del proceso crea tarea con responsable colaborador -> OK'
SELECT as_user('00000000-0000-0000-0000-000000000003');
INSERT INTO tareas_planeacion(id,actividad_id,descripcion,responsables_ids,fecha_inicio,fecha_fin) VALUES ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Tarea TIC','{00000000-0000-0000-0000-000000000004}','2027-01-01','2027-12-31');
\echo '--- T11: líder no puede editar el proyecto -> UPDATE 0'
UPDATE proyectos_planeacion SET nombre='hack';
\echo '--- T12: colaborador registra avance el 1 de marzo; mes debe ser 3 y revisión forzada'
SELECT as_user('00000000-0000-0000-0000-000000000004');
INSERT INTO seguimiento_tareas(id,tarea_id,mes,año,fecha_avance,descripcion_avance,medicion_avance,revision_direccion) VALUES ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',2,2026,'2027-03-01','avance',30,'Aprobado');
SELECT mes, año, revision_direccion, created_by IS NOT NULL AS autor FROM seguimiento_tareas;
\echo '--- T13: colaborador no puede cambiar la revisión -> ERROR'
UPDATE seguimiento_tareas SET revision_direccion='Aprobado';
\echo '--- T14: colaborador NO responsable (lider2) no puede registrar avance -> ERROR RLS'
SELECT as_user('00000000-0000-0000-0000-000000000005');
INSERT INTO seguimiento_tareas(tarea_id,mes,año,fecha_avance,descripcion_avance,medicion_avance) VALUES ('50000000-0000-0000-0000-000000000001',1,2027,'2027-01-05','x',10);
\echo '--- T14b: ni borrar el avance ajeno -> DELETE 0'
DELETE FROM seguimiento_tareas;
\echo '--- T15: rector registra revisión y bloquea proyecto'
SELECT as_user('00000000-0000-0000-0000-000000000001');
UPDATE seguimiento_tareas SET revision_direccion='Avance verificado';
SELECT toggle_bloqueo_proyecto('20000000-0000-0000-0000-000000000001', true);
\echo '--- T16: admin DI no puede editar proyecto bloqueado -> UPDATE 0'
SELECT as_user('00000000-0000-0000-0000-000000000002');
UPDATE proyectos_planeacion SET nombre='cambio';
\echo '--- T16b: admin DI no puede bloquear -> ERROR'
SELECT toggle_bloqueo_actividad('40000000-0000-0000-0000-000000000001', true);
\echo '--- T17: cálculos (ejecución 30, proyectado a marzo 25: 3 de 12 meses)'
SELECT calcular_ejecucion_tarea('50000000-0000-0000-0000-000000000001',2027,12) t,
       calcular_ejecucion_proceso('10000000-0000-0000-0000-000000000001',2027,12) p,
       calcular_proyectado_proceso('10000000-0000-0000-0000-000000000001',2027,3) proy;
SELECT * FROM get_proceso_ejecucion_reporte(2027,3);
\echo '--- T18: notificaciones del colaborador (asignación + revisión)'
SELECT as_user('00000000-0000-0000-0000-000000000004');
SELECT tipo, titulo FROM notificaciones ORDER BY created_at;
RESET ROLE;
\echo '--- T19: anon solo ejecuta keepalive; lo demás -> ERROR permission denied'
SET ROLE anon;
SELECT set_config('request.jwt.claims','{"role":"anon"}',false);
SELECT keepalive();
SELECT count(*) FROM periodos_planeacion;
SELECT count(*) FROM profiles;
SELECT calcular_ejecucion_tarea('50000000-0000-0000-0000-000000000001',2027,12);
RESET ROLE;
\echo '--- T20: usuario pendiente ve solo su perfil'
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000000009','nuevo@cotecnova.edu.co');
SET ROLE authenticated; SELECT as_user('00000000-0000-0000-0000-000000000009');
SELECT email, activo FROM profiles; SELECT count(*) FROM tareas_planeacion;
RESET ROLE;
\echo '--- T21: alertas de vencimiento'
UPDATE tareas_planeacion SET fecha_fin = current_date + 3, fecha_inicio = current_date - 30;
SELECT generar_alertas_vencimiento(); SELECT generar_alertas_vencimiento();

\echo '--- T22: un usuario no puede cerrar sesiones ajenas -> ERROR permission denied'
INSERT INTO auth.sessions(user_id) VALUES ('00000000-0000-0000-0000-000000000004'), ('00000000-0000-0000-0000-000000000001');
SET ROLE authenticated; SELECT as_user('00000000-0000-0000-0000-000000000001');
SELECT admin_revoke_user_sessions('00000000-0000-0000-0000-000000000004');
RESET ROLE;
\echo '--- T22b: service_role sí, y solo las de ese usuario -> queda 1'
SET ROLE service_role; SELECT admin_revoke_user_sessions('00000000-0000-0000-0000-000000000004'); RESET ROLE;
SELECT count(*) FROM auth.sessions;
\echo '--- T23: al borrar un responsable se quita de la tarea compartida -> 1 responsable'
SELECT set_config('request.jwt.claims','{}',false);
UPDATE tareas_planeacion SET responsables_ids = ARRAY['00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000005']::uuid[];
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000000005';
SELECT cardinality(responsables_ids) FROM tareas_planeacion;
\echo '--- T24: se puede borrar al único responsable; la tarea se conserva -> 1'
DELETE FROM auth.users WHERE id='00000000-0000-0000-0000-000000000004';
SELECT count(*) FROM tareas_planeacion;
\echo '--- T24b: guardar solo con la cuenta eliminada -> ERROR Asigna al menos un responsable'
UPDATE tareas_planeacion SET responsables_ids = responsables_ids;
\echo '--- T24c: añadir una persona vigente descarta la eliminada -> 1 responsable (rector)'
UPDATE tareas_planeacion SET responsables_ids = responsables_ids || '00000000-0000-0000-0000-000000000001'::uuid;
SELECT responsables_ids FROM tareas_planeacion;
\echo '--- T25: un responsable inexistente nuevo se rechaza -> ERROR'
UPDATE tareas_planeacion SET responsables_ids = responsables_ids || gen_random_uuid();
\echo '--- T26: permisos de authenticated (perfil y notificaciones sin INSERT; vista solo lectura)'
SELECT table_name, string_agg(left(privilege_type, 1), '' ORDER BY privilege_type) AS permisos
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee = 'authenticated' GROUP BY table_name ORDER BY table_name;
\echo '--- T26b: anon no tiene permiso sobre ninguna tabla -> 0'
SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee = 'anon';
\echo '--- T27: el usuario lee su perfil por la vista (lo primero que hace la app al entrar) -> 1'
SET ROLE authenticated; SELECT as_user('00000000-0000-0000-0000-000000000009', 'aal1');
SELECT count(*) FROM perfiles_detalle; RESET ROLE;
