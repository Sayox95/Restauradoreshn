-- Las inspecciones del sistema anterior guardaban cuándo se registraron en registros.created_at (texto
-- «AAAA-MM-DD HH:MM:SS» en UTC). Esa fecha pasa a visitas_registro.registrado_en (ISO 8601 UTC), donde
-- la leen el detalle y la lista, y después se quita la columna. Solo existe en bases del sistema anterior:
-- en una base nueva el primer paso la crea vacía (el servidor lo salta si ya existe) y el resto no cambia nada.

ALTER TABLE registros ADD COLUMN created_at TEXT;
INSERT INTO visitas_registro (registro_id, registrado_en) SELECT r.id, CASE WHEN instr(r.created_at, 'T') > 0 THEN r.created_at ELSE replace(r.created_at, ' ', 'T') || '.000Z' END FROM registros r WHERE r.created_at IS NOT NULL AND r.created_at <> '' AND NOT EXISTS (SELECT 1 FROM visitas_registro v WHERE v.registro_id = r.id);
UPDATE visitas_registro SET registrado_en = (SELECT CASE WHEN instr(r.created_at, 'T') > 0 THEN r.created_at ELSE replace(r.created_at, ' ', 'T') || '.000Z' END FROM registros r WHERE r.id = visitas_registro.registro_id) WHERE registrado_en IS NULL AND EXISTS (SELECT 1 FROM registros r WHERE r.id = visitas_registro.registro_id AND r.created_at IS NOT NULL AND r.created_at <> '');
ALTER TABLE registros DROP COLUMN created_at;
