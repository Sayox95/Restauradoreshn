-- Marca única de cada edición: la escriben juntas las sentencias de una misma edición para saber que
-- la versión que se abrió seguía vigente (concurrencia en el SQL). Fecha y persona no bastan: dos
-- ediciones de la misma persona pueden llegar en el mismo milisegundo.

ALTER TABLE visitas_registro ADD COLUMN edicion_marca TEXT;
