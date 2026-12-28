-- Pruebas de permisos y cálculo de los indicadores (00015). Se ejecuta DESPUÉS
-- de 01_permisos.sql: rector 1, admin DI 2, líder TIC 3. Administran el módulo el
-- rector, el Admin General y el líder de Gestión de Calidad (64).
\set ON_ERROR_STOP 0
\pset footer off
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-0000-0000-000000000061','ind.ajeno@cotecnova.edu.co','{"full_name":"IND Ajeno"}'),
 ('00000000-0000-0000-0000-000000000062','ind.colab@cotecnova.edu.co','{"full_name":"IND Colab"}'),
 ('00000000-0000-0000-0000-000000000064','ind.calidad@cotecnova.edu.co','{"full_name":"IND Líder de Calidad"}'),
 ('00000000-0000-0000-0000-000000000063','ind.lider@cotecnova.edu.co','{"full_name":"IND Líder de Formación"}');
UPDATE profiles SET activo=true WHERE email LIKE 'ind.%';
UPDATE profiles SET role='lider', proceso_id=(SELECT id FROM procesos WHERE nombre='M-GF - Formación') WHERE email='ind.lider@cotecnova.edu.co';
UPDATE profiles SET role='lider', proceso_id=(SELECT id FROM procesos WHERE administra_indicadores) WHERE email='ind.calidad@cotecnova.edu.co';
\echo '--- I0: el proceso que administra los indicadores es uno solo -> E-GI - Gestión de Calidad'
SELECT nombre FROM procesos WHERE administra_indicadores;
SET ROLE authenticated;
\echo '--- I1: el líder de Calidad crea en cualquier proceso, con código automático -> IND-001; el líder de otro proceso, el admin DI y el colaborador -> ERROR RLS (x3)'
SELECT as_user('00000000-0000-0000-0000-000000000064');
INSERT INTO indicadores(id,codigo,proceso_id,nombre,formula,variables,frecuencia,meta,responsable_id,vigencia_inicio)
 SELECT 'a0000000-0000-0000-0000-000000000001','',id,'Soporte atendido','porcentaje','{Atendidos,Solicitados}','semestral',85,'00000000-0000-0000-0000-000000000062','2023-01-01' FROM procesos WHERE nombre='A-GT - Gestión de TIC' RETURNING codigo;
SELECT as_user('00000000-0000-0000-0000-000000000003');
INSERT INTO indicadores(codigo,proceso_id,nombre,formula,variables,frecuencia,meta,vigencia_inicio)
 SELECT 'X1',id,'Propio','valor','{A}','anual',1,'2023-01-01' FROM procesos WHERE nombre='A-GT - Gestión de TIC';
SELECT as_user('00000000-0000-0000-0000-000000000002');
INSERT INTO indicadores(codigo,proceso_id,nombre,formula,variables,frecuencia,meta,vigencia_inicio)
 SELECT 'X3',id,'Admin DI','valor','{A}','anual',1,'2023-01-01' FROM procesos WHERE nombre='A-GT - Gestión de TIC';
SELECT as_user('00000000-0000-0000-0000-000000000062');
INSERT INTO indicadores(codigo,proceso_id,nombre,formula,variables,frecuencia,meta,vigencia_inicio)
 SELECT 'X2',id,'Colab','valor','{A}','anual',1,'2023-01-01' FROM procesos WHERE nombre='A-GT - Gestión de TIC';
\echo '--- I2: aviso al responsable -> 1'
SELECT count(*) FROM notificaciones WHERE tipo='indicador_asignado';
\echo '--- I3: el responsable registra; su meta y su resultado no cuentan -> 1, 85, 68.0000, 80.0, IND Colab'
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores,meta,resultado,cumplimiento,interpretacion) VALUES ('a0000000-0000-0000-0000-000000000001',2023,1,'{34,50}',10,999,999,'Demoras');
SELECT semestre, meta, resultado, cumplimiento, analista FROM mediciones_indicador;
UPDATE mediciones_indicador SET meta=10, analista='Otro'; SELECT meta, analista FROM mediciones_indicador;
\echo '--- I4: divisor 0, periodo 3 semestral, futuro, antes de la vigencia, faltan datos, NaN, repetido, enlace javascript -> ERROR (x8)'
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,2,'{34,0}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,3,'{34,50}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2099,1,'{34,50}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2022,2,'{34,50}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,2,'{34}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,2,'{34,NaN}');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,1,'{34,50}');
UPDATE mediciones_indicador SET soporte='javascript:alert(1)';
\echo '--- I5: ni un ajeno ni el líder de otro proceso escriben -> ERROR RLS, UPDATE 0, UPDATE 0; ambos leen -> 1; sin 2FA -> 0'
SELECT as_user('00000000-0000-0000-0000-000000000061');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,2,'{34,50}');
SELECT as_user('00000000-0000-0000-0000-000000000063');
UPDATE mediciones_indicador SET valores='{1,50}';
UPDATE indicadores SET meta=1;
SELECT count(*) FROM mediciones_indicador;
SELECT as_user('00000000-0000-0000-0000-000000000063','aal1'); SELECT count(*) FROM indicadores;
\echo '--- I6: el líder del proceso corrige datos, pero no la meta ni la ficha -> 85, UPDATE 0; Calidad ajusta la meta del periodo -> 100.0; la de la ficha no cambia la historia -> 68'
SELECT as_user('00000000-0000-0000-0000-000000000003');
UPDATE mediciones_indicador SET valores='{34,50}', meta=68; SELECT meta FROM mediciones_indicador; UPDATE indicadores SET meta=1;
SELECT as_user('00000000-0000-0000-0000-000000000064');
UPDATE mediciones_indicador SET meta=68; UPDATE indicadores SET meta=90;
SELECT meta, cumplimiento FROM mediciones_indicador;
\echo '--- I7: con mediciones, otra frecuencia -> ERROR; otro sentido recalcula: 68 frente a máximo 34 -> 50.0; el líder del proceso no elimina -> DELETE 0'
UPDATE indicadores SET frecuencia='anual';
UPDATE mediciones_indicador SET meta=34; UPDATE indicadores SET sentido='menor';
SELECT cumplimiento FROM mediciones_indicador;
SELECT as_user('00000000-0000-0000-0000-000000000003');
DELETE FROM indicadores;
\echo '--- I8: el líder y el admin DI no cierran -> ERROR RLS (x2); el líder de Calidad sí -> INSERT 0 1'
INSERT INTO cierres_indicadores(año,semestre) VALUES (2023,1);
SELECT as_user('00000000-0000-0000-0000-000000000002'); INSERT INTO cierres_indicadores(año,semestre) VALUES (2023,1);
SELECT as_user('00000000-0000-0000-0000-000000000064'); INSERT INTO cierres_indicadores(año,semestre) VALUES (2023,1);
SELECT as_user('00000000-0000-0000-0000-000000000001');
\echo '--- I9: cerrado, ni el rector edita, borra, cambia la fórmula o elimina el indicador -> ERROR (x4); 2023-2 sigue abierto -> INSERT 0 1'
UPDATE mediciones_indicador SET valores='{1,50}';
DELETE FROM mediciones_indicador;
UPDATE indicadores SET formula='razon';
DELETE FROM indicadores;
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores) VALUES ('a0000000-0000-0000-0000-000000000001',2023,2,'{34,50}');
\echo '--- I10: importar: el líder de TIC y el admin DI -> ERROR (x2); el de Calidad -> 2 y 2, sin avisos nuevos, analista del archivo'
SELECT as_user('00000000-0000-0000-0000-000000000003');
SELECT importar_indicadores('[]','[]');
SELECT as_user('00000000-0000-0000-0000-000000000002'); SELECT importar_indicadores('[]','[]');
SELECT as_user('00000000-0000-0000-0000-000000000064');
SELECT importar_indicadores(
 (SELECT jsonb_agg(jsonb_build_object('fila',n,'codigo',c,'proceso_id',p.id,'nombre','Importado '||c,'formula','valor','variables',jsonb_build_array('Dato'),'unidad','días','sentido','menor','frecuencia','trimestral','meta',5,'responsable_id','00000000-0000-0000-0000-000000000062','vigencia_inicio','2021-01-01','activo',true)) FROM procesos p, (VALUES (2,'s-1'),(3,'IND-002')) x(n,c) WHERE p.nombre='M-GF - Formación'),
 '[{"fila":2,"codigo":"S-1","año":2023,"periodo":3,"valores":[8],"meta":4,"interpretacion":"i","analista":"dircalidad"},{"fila":3,"codigo":"s-1","año":2023,"periodo":4,"valores":["4.5"]}]');
SELECT periodo, semestre, m.meta, resultado, cumplimiento, analista FROM mediciones_indicador m JOIN indicadores i ON i.id=m.indicador_id AND codigo='S-1' ORDER BY periodo;
\echo '--- I11: repetir con vacíos conserva meta y análisis -> 1 fila: 4, 100.0, i, dircalidad'
SELECT importar_indicadores('[]','[{"fila":2,"codigo":"S-1","año":2023,"periodo":3,"valores":[2]}]');
SELECT meta, cumplimiento, interpretacion, analista FROM mediciones_indicador WHERE analista='dircalidad';
\echo '--- I12: una fila mala deshace todo -> ERROR con la fila, luego 0; semestre cerrado -> ERROR'
SELECT importar_indicadores('[]','[{"fila":2,"codigo":"S-1","año":2024,"periodo":1,"valores":[2]},{"fila":3,"codigo":"NO","año":2024,"periodo":1,"valores":[2]}]');
SELECT count(*) FROM mediciones_indicador WHERE año=2024;
SELECT importar_indicadores('[]','[{"fila":2,"codigo":"S-1","año":2023,"periodo":1,"valores":[2]}]');
\echo '--- I13: el consecutivo salta el IND-002 importado -> IND-003'
INSERT INTO indicadores(codigo,proceso_id,nombre,formula,variables,frecuencia,meta,vigencia_inicio)
 SELECT '',id,'Otro','promedio','{A,B,C}','mensual',1,'2023-01-01' FROM procesos WHERE nombre='M-GF - Formación' RETURNING codigo;
\echo '--- I14: el colaborador solo tiene el aviso de I2 -> 1; reabre el rector y elimina -> DELETE 1, DELETE 1'
SELECT as_user('00000000-0000-0000-0000-000000000062'); SELECT count(*) FROM notificaciones WHERE tipo='indicador_asignado';
SELECT as_user('00000000-0000-0000-0000-000000000001');
DELETE FROM cierres_indicadores; DELETE FROM indicadores WHERE codigo='IND-001';
\echo '--- I15: fórmulas -> 20, 2, 25, 1, 9, 3; meta 0: 100 y 0'
SELECT calcular_resultado_indicador('porcentaje','{1,5}') p, calcular_resultado_indicador('razon','{4,2}') r, calcular_resultado_indicador('variacion','{5,4}') v,
 calcular_resultado_indicador('diferencia','{5,4}') d, calcular_resultado_indicador('suma','{2,3,4}') s, calcular_resultado_indicador('promedio','{2,3,4}') pr,
 cumplimiento_indicador('menor',0,0) c1, cumplimiento_indicador('menor',0,3) c2;
\echo '--- I17: «No aplica» descarta los datos y no tiene resultado -> {} t (vacío) (vacío) Sin accidentes; por importación -> t; al volver a medir -> 5.0000'
SELECT as_user('00000000-0000-0000-0000-000000000064');
INSERT INTO mediciones_indicador(indicador_id,año,periodo,valores,no_aplica,interpretacion) SELECT id,2024,1,'{9}',true,'Sin accidentes' FROM indicadores WHERE codigo='S-1' RETURNING valores,no_aplica,resultado,cumplimiento,interpretacion;
SELECT importar_indicadores('[]','[{"fila":2,"codigo":"S-1","año":2024,"periodo":2,"valores":[],"no_aplica":true}]');
SELECT no_aplica FROM mediciones_indicador WHERE año=2024 AND periodo=2;
UPDATE mediciones_indicador SET no_aplica=false, valores='{5}' WHERE año=2024 AND periodo=1 RETURNING resultado;
\echo '--- I18: asignar en bloque: Calidad -> 3 y un solo aviso «3 indicadores»; repetir -> 0; quitar -> 3; cuenta inactiva -> ERROR; el líder de TIC, el admin DI y el colaborador -> ERROR (x3)'
SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),'00000000-0000-0000-0000-000000000061');
SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),'00000000-0000-0000-0000-000000000061');
SELECT as_user('00000000-0000-0000-0000-000000000061'); SELECT mensaje FROM notificaciones WHERE tipo='indicador_asignado';
SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),'00000000-0000-0000-0000-000000000061');
SELECT as_user('00000000-0000-0000-0000-000000000003'); SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),'00000000-0000-0000-0000-000000000003');
SELECT as_user('00000000-0000-0000-0000-000000000002'); SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),NULL);
SELECT as_user('00000000-0000-0000-0000-000000000064'); SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),NULL);
RESET ROLE; SELECT set_config('request.jwt.claims','{}',false); UPDATE profiles SET activo=false WHERE email='ind.ajeno@cotecnova.edu.co'; SET ROLE authenticated;
SELECT as_user('00000000-0000-0000-0000-000000000064');
SELECT asignar_indicadores((SELECT array_agg(id) FROM indicadores),'00000000-0000-0000-0000-000000000061');
\echo '--- I19: sin 2FA el líder de Calidad no administra -> f; al cambiar de nombre el proceso, sigue -> t'
SELECT as_user('00000000-0000-0000-0000-000000000064','aal1'); SELECT es_admin_indicadores();
RESET ROLE; UPDATE procesos SET nombre='1102 - Calidad' WHERE administra_indicadores; SET ROLE authenticated;
SELECT as_user('00000000-0000-0000-0000-000000000064'); SELECT es_admin_indicadores();
RESET ROLE; UPDATE procesos SET nombre='E-GI - Gestión de Calidad' WHERE administra_indicadores;
\echo '--- I16: anon -> ERROR permiso'
SET ROLE anon; SELECT count(*) FROM indicadores; RESET ROLE;
