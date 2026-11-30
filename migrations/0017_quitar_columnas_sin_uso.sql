-- Columnas de la versión anterior del formulario que ya no se usan (aprobó el dueño del proyecto,
-- 2026-11-30: los datos se quitaron a propósito porque no aportaban). tablero_marca repetía siempre
-- marca_reconectador. Las inspecciones antiguas sin editar conservan esos datos en su PDF archivado.
-- Antes de publicar se guardó un punto de restauración de D1 (bookmark).

ALTER TABLE registros DROP COLUMN reset_alarma;
ALTER TABLE registros DROP COLUMN battery_test_med;
ALTER TABLE registros DROP COLUMN c_apert_fase;
ALTER TABLE registros DROP COLUMN c_apert_neutro;
ALTER TABLE registros DROP COLUMN obs_responsable;
ALTER TABLE registros DROP COLUMN tablero_marca;
