-- Roles propios y varios roles por cuenta (lineamientos 2.2, §6 y §22). Se retira la diferencia acordada
-- «permisos a la medida por usuario»: cada cuenta recibe uno o más roles y suma sus permisos.
-- Roles: para qué sirven, si son del sistema, su nivel (personal de la inspección) y eliminado sin borrarse.
-- Cada cuenta con permisos a la medida pasa a un rol propio con exactamente esos permisos (en producción
-- no había ninguna al migrar). usuario_permisos se copia a respaldo_usuario_permisos y deja de leerse.

ALTER TABLE roles ADD COLUMN descripcion TEXT;
ALTER TABLE roles ADD COLUMN sistema INTEGER NOT NULL DEFAULT 0 CHECK (sistema IN (0, 1));
ALTER TABLE roles ADD COLUMN nivel INTEGER NOT NULL DEFAULT 1 CHECK (nivel IN (1, 2, 3));
ALTER TABLE roles ADD COLUMN eliminado_en TEXT;
ALTER TABLE roles ADD COLUMN eliminado_por INTEGER REFERENCES usuarios(id);
ALTER TABLE roles ADD COLUMN motivo_eliminado TEXT;
UPDATE roles SET sistema = 1, nivel = CASE codigo WHEN 'utcd_restauradores_administrador' THEN 3 WHEN 'utcd_restauradores_supervisor' THEN 2 ELSE 1 END WHERE codigo IN ('utcd_restauradores_tecnico', 'utcd_restauradores_supervisor', 'utcd_restauradores_administrador');
CREATE TABLE IF NOT EXISTS respaldo_usuario_permisos AS SELECT * FROM usuario_permisos;
INSERT INTO roles (codigo, nombre, descripcion, sistema, nivel) SELECT 'utcd_restauradores_personalizado_' || id, 'Personalizado ' || usuario, 'Permisos que tenía a la medida al pasar a roles.', 0, CASE rol WHEN 'admin' THEN 3 WHEN 'supervisor' THEN 2 ELSE 1 END FROM usuarios WHERE permisos_personalizados = 1;
INSERT INTO rol_permisos (rol_codigo, permiso_codigo) SELECT 'utcd_restauradores_personalizado_' || up.usuario_id, up.permiso_codigo FROM usuario_permisos up JOIN usuarios u ON u.id = up.usuario_id WHERE u.permisos_personalizados = 1;
DELETE FROM usuario_roles WHERE usuario_id IN (SELECT id FROM usuarios WHERE permisos_personalizados = 1);
INSERT INTO usuario_roles (usuario_id, rol_codigo) SELECT id, 'utcd_restauradores_personalizado_' || id FROM usuarios WHERE permisos_personalizados = 1;
UPDATE usuarios SET permisos_personalizados = 0 WHERE permisos_personalizados = 1;
