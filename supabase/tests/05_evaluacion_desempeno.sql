-- Pruebas de permisos y flujo de la Evaluación de Desempeño (00014). Se ejecuta
-- DESPUÉS de 01_permisos.sql (usa as_user(), el rector 1 y el líder TIC 3).
\set ON_ERROR_STOP 0
\pset footer off
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-0000-0000-000000000031','ed.admin@cotecnova.edu.co','{"full_name":"ED Admin"}'),
 ('00000000-0000-0000-0000-000000000032','ed.th@cotecnova.edu.co','{"full_name":"ED Talento Humano"}'),
 ('00000000-0000-0000-0000-000000000033','ed.jefe@cotecnova.edu.co','{"full_name":"ED Jefe"}'),
 ('00000000-0000-0000-0000-000000000034','ed.colab@cotecnova.edu.co','{"full_name":"ED Colaborador"}'),
 ('00000000-0000-0000-0000-000000000035','ed.ajeno@cotecnova.edu.co','{"full_name":"ED Ajeno"}');
UPDATE profiles SET activo=true, cargo='Cargo' WHERE email LIKE 'ed.%';
UPDATE profiles SET role='admin' WHERE email='ed.admin@cotecnova.edu.co';
UPDATE profiles SET proceso_id=(SELECT id FROM procesos WHERE nombre='A-GT - Gestión de TIC') WHERE email IN ('ed.colab@cotecnova.edu.co','ed.jefe@cotecnova.edu.co');

SET ROLE authenticated;
\echo '--- E1: el Admin General no da el permiso de Talento Humano, ni nadie a sí mismo -> ERROR, ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000031');
UPDATE profiles SET gestiona_desempeno=true WHERE email='ed.admin@cotecnova.edu.co';
SELECT as_user('00000000-0000-0000-0000-000000000035');
UPDATE profiles SET gestiona_desempeno=true WHERE id=auth.uid();
\echo '--- E2: el Rector sí -> UPDATE 1'
SELECT as_user('00000000-0000-0000-0000-000000000001');
UPDATE profiles SET gestiona_desempeno=true WHERE email='ed.th@cotecnova.edu.co';
\echo '--- E3: hay 35 conceptos; el Admin General no crea periodos -> 35, ERROR RLS'
SELECT as_user('00000000-0000-0000-0000-000000000031'); SELECT count(*) FROM conceptos_desempeno;
INSERT INTO periodos_desempeno(nombre,fecha_inicio,fecha_fin,limite_compromisos,limite_intermedia,limite_final) VALUES ('X','2027-02-01','2027-12-31','2027-02-28','2027-08-15','2027-12-15');
\echo '--- E4: Talento Humano crea el periodo y dos evaluaciones -> INSERT 0 1 (x3)'
SELECT as_user('00000000-0000-0000-0000-000000000032');
INSERT INTO periodos_desempeno(id,nombre,fecha_inicio,fecha_fin,limite_compromisos,limite_intermedia,limite_final) VALUES ('e0000000-0000-0000-0000-000000000001','2027','2027-02-01','2027-12-31','2027-02-28','2027-08-15','2027-12-15');
INSERT INTO evaluaciones_desempeno(periodo_id,evaluado_id,jefe_id,aplica_kpi) VALUES ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-000000000033',false);
INSERT INTO evaluaciones_desempeno(periodo_id,evaluado_id,jefe_id,aplica_kpi) VALUES ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-000000000001',true);
RESET ROLE;
UPDATE evaluaciones_desempeno SET id='e1000000-0000-0000-0000-000000000001' WHERE evaluado_nombre='ED Colaborador';
UPDATE evaluaciones_desempeno SET id='e1000000-0000-0000-0000-000000000002' WHERE evaluado_nombre='ED Jefe';
SET ROLE authenticated;
\echo '--- E5: ni la suya propia, ni un colaborador como su propio jefe, ni con el resultado puesto -> ERROR RLS, ERROR, ERROR permiso'
INSERT INTO evaluaciones_desempeno(periodo_id,evaluado_id,jefe_id) VALUES ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000001');
INSERT INTO evaluaciones_desempeno(periodo_id,evaluado_id,jefe_id) VALUES ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000035','00000000-0000-0000-0000-000000000035');
UPDATE evaluaciones_desempeno SET resultado=100;
\echo '--- E6: quién ve la del colaborador: TH 2, rector 2, colaborador 1, jefe 2, líder TIC 2, admin 0, ajeno 0, líder de otro proceso 0, colaborador sin 2FA 0'
SELECT count(*) AS th FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000001'); SELECT count(*) AS rector FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000034'); SELECT count(*) AS colab FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000033'); SELECT count(*) AS jefe FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000003'); SELECT count(*) AS lider FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000031'); SELECT count(*) AS admin FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000035'); SELECT count(*) AS ajeno FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000005'); SELECT count(*) AS otro_lider FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000034','aal1'); SELECT count(*) AS sin_2fa FROM evaluaciones_desempeno;

\echo '--- E7: colaborador y jefe pactan; el líder solo mira y TH no escribe contenido -> INSERT 2, INSERT 1, ERROR, ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000034');
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso) VALUES
 ('e1000000-0000-0000-0000-000000000001','C1','M','E',50),('e1000000-0000-0000-0000-000000000001','C2','M','E',30);
SELECT as_user('00000000-0000-0000-0000-000000000033');
INSERT INTO potencialidades_desempeno(evaluacion_id,concepto_codigo,accion_mejora) VALUES ('e1000000-0000-0000-0000-000000000001','H3','Escuchar más');
SELECT as_user('00000000-0000-0000-0000-000000000003');
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso) VALUES ('e1000000-0000-0000-0000-000000000001','C3','M','E',20);
SELECT as_user('00000000-0000-0000-0000-000000000032');
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso) VALUES ('e1000000-0000-0000-0000-000000000001','C3','M','E',20);
\echo '--- E8: el colaborador no se califica por adelantado, ni agrega KPI sin ser jefe -> ERROR permiso, ERROR, ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000034');
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso,cumplimiento_jefe) VALUES ('e1000000-0000-0000-0000-000000000001','C3','M','E',20,100);
UPDATE compromisos_desempeno SET cumplimiento_jefe=100;
INSERT INTO kpi_desempeno(evaluacion_id,nombre,formula,unidad,meta,peso) VALUES ('e1000000-0000-0000-0000-000000000001','K','F','%',10,100);
\echo '--- E9: el jefe no firma con 2 compromisos -> ERROR; el colaborador no firma como jefe -> ERROR'
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
SELECT as_user('00000000-0000-0000-0000-000000000033');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
\echo '--- E10: pesos 110 -> ERROR; corregido, firma -> por_aceptar'
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso) VALUES ('e1000000-0000-0000-0000-000000000001','C3','M','E',30);
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
UPDATE compromisos_desempeno SET peso=20 WHERE descripcion='C3';
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
SELECT etapa, estado FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000001';
\echo '--- E11: firmada, nadie la edita -> ERROR; TH no cambia los pesos del periodo -> ERROR'
UPDATE compromisos_desempeno SET meta='otra';
SELECT as_user('00000000-0000-0000-0000-000000000032');
UPDATE periodos_desempeno SET peso_compromisos=50, peso_kpi=30;
\echo '--- E12: el colaborador devuelve sin motivo -> ERROR; con motivo -> borrador; el jefe vuelve a firmar y acepta -> etapa 2 borrador'
SELECT as_user('00000000-0000-0000-0000-000000000034');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','devuelve');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','devuelve','Ajustar C3');
SELECT etapa, estado FROM evaluaciones_desempeno;
SELECT as_user('00000000-0000-0000-0000-000000000033');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
SELECT as_user('00000000-0000-0000-0000-000000000034');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','acepta');
SELECT etapa, estado FROM evaluaciones_desempeno;
\echo '--- E13: en la etapa 2 no se cambia lo pactado ni se autocalifica -> ERROR, ERROR, ERROR'
UPDATE compromisos_desempeno SET peso=10;
UPDATE compromisos_desempeno SET cumplimiento_auto=100;
UPDATE compromisos_desempeno SET avance_intermedio=100;
\echo '--- E14: el colaborador aporta evidencia; javascript -> ERROR; el autor lo pone el servidor -> ED Colaborador, 2'
INSERT INTO evidencias_desempeno(evaluacion_id,compromiso_id,descripcion,enlace) SELECT evaluacion_id,id,'Informe','https://drive.google.com/x' FROM compromisos_desempeno WHERE descripcion='C1';
INSERT INTO evidencias_desempeno(evaluacion_id,compromiso_id,descripcion,enlace) SELECT evaluacion_id,id,'Malo','javascript:alert(1)' FROM compromisos_desempeno WHERE descripcion='C1';
SELECT autor_nombre, etapa FROM evidencias_desempeno;
\echo '--- E15: el jefe registra el seguimiento; sin conclusiones no firma -> ERROR; con ellas, y el colaborador firma en desacuerdo -> etapa 3'
SELECT as_user('00000000-0000-0000-0000-000000000033');
DELETE FROM evidencias_desempeno;
UPDATE compromisos_desempeno SET avance_intermedio=50 WHERE evaluacion_id='e1000000-0000-0000-0000-000000000001';
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
UPDATE evaluaciones_desempeno SET conclusiones_intermedia='Va bien' WHERE id='e1000000-0000-0000-0000-000000000001';
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
SELECT as_user('00000000-0000-0000-0000-000000000034');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','desacuerdo','Avancé más');
SELECT etapa, estado FROM evaluaciones_desempeno;
\echo '--- E16: el jefe califica; sin autoevaluación no firma -> ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000033');
UPDATE compromisos_desempeno SET cumplimiento_jefe=90 WHERE evaluacion_id='e1000000-0000-0000-0000-000000000001';
UPDATE potencialidades_desempeno SET valor_jefe=4 WHERE evaluacion_id='e1000000-0000-0000-0000-000000000001';
UPDATE evaluaciones_desempeno SET sintesis_resultados='S',fortalezas='F',aspectos_mejorar='A',necesidades_formacion='N' WHERE id='e1000000-0000-0000-0000-000000000001';
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
\echo '--- E17: autoevaluación 100/5 -> jefe 88, auto 100, resultado 90.4 destacado'
SELECT as_user('00000000-0000-0000-0000-000000000034');
UPDATE compromisos_desempeno SET cumplimiento_auto=100;
UPDATE potencialidades_desempeno SET valor_auto=5;
SELECT nota_jefe, nota_auto, resultado, nivel FROM calcular_desempeno('e1000000-0000-0000-0000-000000000001');
\echo '--- E18: TH omite la coevaluación: cuenta solo el jefe -> 88.0 satisfactorio'
SELECT as_user('00000000-0000-0000-0000-000000000032');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','omite_coevaluacion','Prueba');
SELECT resultado, nivel FROM calcular_desempeno('e1000000-0000-0000-0000-000000000001');
\echo '--- E19: firma el jefe, TH cierra sin firma del colaborador -> cerrada, 88.0'
SELECT as_user('00000000-0000-0000-0000-000000000033');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','firma_jefe');
SELECT as_user('00000000-0000-0000-0000-000000000032');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','cierre_sin_firma','No se presentó');
SELECT estado, resultado, nivel FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000001';
\echo '--- E20: pide revisión; TH no la resuelve -> ERROR, ERROR; el Rector confirma -> cerrada; no se pide dos veces -> ERROR'
SELECT as_user('00000000-0000-0000-0000-000000000034');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','solicita_revision','No conforme');
SELECT as_user('00000000-0000-0000-0000-000000000032');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','confirma_resultado','ok');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','reabre','ok',3);
SELECT as_user('00000000-0000-0000-0000-000000000001');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','confirma_resultado','Se confirma');
SELECT as_user('00000000-0000-0000-0000-000000000034');
SELECT estado FROM evaluaciones_desempeno;
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','solicita_revision','Otra vez');
\echo '--- E21: la bitácora no se toca -> ERROR permiso (x2); quedaron 11 eventos -> 11'
DELETE FROM eventos_desempeno;
UPDATE eventos_desempeno SET comentario='x';
SELECT count(*) FROM eventos_desempeno;
\echo '--- E22: TH reabre el acta final -> etapa 3 borrador sin resultado'
SELECT as_user('00000000-0000-0000-0000-000000000032');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','reabre','Corregir',3);
SELECT etapa, estado, resultado FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000001';
\echo '--- E23: una firmada no se elimina -> DELETE 0; el jefe con KPI: menor que la meta = 100, 8 de 5 = 62.5, 45 de 50 = 90'
DELETE FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000001';
SELECT cumplimiento_kpi('menor',5,4) a, cumplimiento_kpi('menor',5,8) b, cumplimiento_kpi('mayor',50,45) c, cumplimiento_kpi('menor',0,2) d;
\echo '--- E24: el ajeno no llama la función ni calcula -> ERROR, 0 filas'
SELECT as_user('00000000-0000-0000-0000-000000000035');
SELECT accion_acta_desempeno('e1000000-0000-0000-0000-000000000001','acepta');
SELECT * FROM calcular_desempeno('e1000000-0000-0000-0000-000000000001');
\echo '--- E25: evaluación con KPI: 60/20/20 -> compromisos 80, KPI 90, potencialidad 60, resultado 78.0'
SELECT as_user('00000000-0000-0000-0000-000000000033');
INSERT INTO compromisos_desempeno(evaluacion_id,descripcion,meta,evidencia_esperada,peso) VALUES
 ('e1000000-0000-0000-0000-000000000002','J1','M','E',40),('e1000000-0000-0000-0000-000000000002','J2','M','E',30),('e1000000-0000-0000-0000-000000000002','J3','M','E',30);
INSERT INTO kpi_desempeno(evaluacion_id,nombre,formula,unidad,meta,peso) VALUES ('e1000000-0000-0000-0000-000000000002','K','F','%',50,100);
INSERT INTO potencialidades_desempeno(evaluacion_id,concepto_codigo,accion_mejora) VALUES ('e1000000-0000-0000-0000-000000000002','V1','X');
RESET ROLE;
UPDATE compromisos_desempeno SET cumplimiento_jefe=80, cumplimiento_auto=80 WHERE descripcion LIKE 'J%';
UPDATE kpi_desempeno SET resultado_final=45;
UPDATE potencialidades_desempeno SET valor_jefe=3, valor_auto=3 WHERE concepto_codigo='V1';
SELECT compromisos_jefe, kpi_final, potencialidades_jefe, resultado, nivel FROM calcular_desempeno('e1000000-0000-0000-0000-000000000002');
\echo '--- E26: al eliminar la cuenta, el acta conserva el nombre -> ED Colaborador, t; y la no firmada se elimina con su contenido -> DELETE 1'
SELECT set_config('request.jwt.claims','{}',false);
DELETE FROM auth.users WHERE email='ed.colab@cotecnova.edu.co';
SELECT evaluado_nombre, evaluado_id IS NULL AS sin_cuenta FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
SELECT as_user('00000000-0000-0000-0000-000000000032');
DELETE FROM evaluaciones_desempeno WHERE id='e1000000-0000-0000-0000-000000000002';
RESET ROLE;
