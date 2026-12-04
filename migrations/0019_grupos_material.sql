-- Grupos de materiales (catálogo con código, lineamientos §10). Por ahora solo existe «Baterías»: de
-- ese grupo salen las baterías de «Cambio de baterías», que quedan anotadas una sola vez como material.
-- El área definirá los demás grupos en Catálogos. El código no cambia al renombrar el grupo.

CREATE TABLE IF NOT EXISTS grupos_material ( id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)), actualizado_en TEXT );
INSERT OR IGNORE INTO grupos_material (codigo, nombre) VALUES ('baterias', 'Baterías');
ALTER TABLE materiales ADD COLUMN grupo_id INTEGER REFERENCES grupos_material(id);
UPDATE materiales SET grupo_id = (SELECT id FROM grupos_material WHERE codigo = 'baterias') WHERE upper(nombre) LIKE 'BATER%';
