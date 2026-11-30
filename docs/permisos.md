# Permisos

Sistema: **`utcd_restauradores`**. Los códigos viven en `shared/permisos.ts` (única fuente para el
servidor y la app) y se siembran en la base al arrancar (`permisos`, `roles`, `rol_permisos`).
El código **nunca pregunta por un rol**: solo por permisos.

| Módulo | Permiso | Qué permite |
| --- | --- | --- |
| `utcd_restauradores_visitas` | `utcd_restauradores_visitas_registrar` | Registrar inspecciones de restaurador (y ver las propias) |
| | `utcd_restauradores_visitas_consultar` | Consultar las inspecciones de todos |
| | `utcd_restauradores_visitas_exportar` | Exportar inspecciones a CSV |
| | `utcd_restauradores_visitas_editar` | Editar inspecciones por sección, con motivo; el antes y el después quedan en el historial (`auditoria`, evento `InspeccionEditada`). Solo el perfil Administrador lo trae |
| | `utcd_restauradores_visitas_eliminar` | Eliminar inspecciones: quedan ocultas en toda la app, pero guardadas con quién, cuándo y el motivo (`visitas_registro.eliminada_*`) |
| `utcd_restauradores_usuarios` | `utcd_restauradores_usuarios_gestionar` | Usuarios y solicitudes de cuenta |
| `utcd_restauradores_catalogos` | `utcd_restauradores_catalogos_gestionar` | Restauradores, materiales, tipos, marcas, tableros, cargos y zona horaria |

## Datos visibles sin permiso adicional (lo propio)

- **Inspecciones y registros** (una sola sección): con `visitas_consultar` muestra las de todos
  (`GET /api/v1/visitas`); sin él, las **propias**: las que registró la persona y aquellas en las que
  figura en el personal (`GET /api/v1/visitas/mios`). El detalle, las fotos y el PDF siguen la misma
  regla (`visitasPropias` / `filtroVisitas` en `server/plumbing/contexto.ts`). Subir fotos y el PDF
  solo lo hace quien la registró.
- **Mi cuenta** y **cambiar contraseña**: los datos del propio usuario.

## Roles (lineamientos §6 y §22)

Cada cuenta tiene **uno o más roles** y puede hacer la **suma** de sus permisos; nunca se dan permisos
sueltos (`usuario_roles` → `rol_permisos`). En pantalla se dice «rol», como en el SSO.

**Roles del sistema** (`ROLES_SISTEMA` en `shared/permisos.ts`, se siembran al arrancar y no se editan ni
se eliminan desde la app):

| Rol | Código | Nivel | Permisos |
| --- | --- | --- | --- |
| Técnico | `utcd_restauradores_tecnico` | 1 | visitas: registrar |
| Supervisor | `utcd_restauradores_supervisor` | 2 | visitas: registrar, consultar, exportar |
| Administrador | `utcd_restauradores_administrador` | 3 | todos |

**Roles propios:** si el área necesita otra combinación, el administrador la crea en **Administración →
Roles** (nombre, para qué sirve, nivel y permisos por módulo). Su código sale del nombre
(`utcd_restauradores_<nombre>`) y no cambia al renombrarlo; al migrar se crea en el SSO con el mismo
código. Se eliminan **sin borrarse** (quién, cuándo y motivo) y solo si ninguna cuenta lo tiene.

- Todo lo administra un solo permiso: `utcd_restauradores_usuarios_gestionar` (cuentas y roles).
- En SQL, «tiene permiso» se pregunta **solo** con `sqlTienePermiso` (`server/plumbing/sesion.ts`);
  nunca leyendo `rol_permisos` directo. Un cambio de roles vale al instante para la sesión.
- Toda cuenta activa tiene al menos un rol; los roles existen y no están eliminados.
- Nadie se quita a sí mismo la gestión de usuarios (con sus roles ni editando un rol) ni desactiva su
  propia cuenta, y siempre queda al menos una cuenta activa que gestione usuarios.
- El historial de la cuenta muestra los roles dados (+) y quitados (−), con los permisos antes y después.
- Migración 0016: la diferencia acordada «permisos a la medida» se retiró; cada cuenta personalizada pasó
  a un rol propio con exactamente sus permisos (en producción no había ninguna). `usuario_permisos` quedó
  copiada en `respaldo_usuario_permisos` y ya no se lee.

## Personal de la inspección

El técnico #1 es quien inspecciona. Al agregar personal se ofrecen las cuentas activas del **mismo nivel
o menor** que **registran inspecciones**. El nivel de cada cuenta es el **mayor de sus roles** (técnico 1,
supervisor 2, administrador 3; los roles propios eligen el suyo) y se guarda en `usuarios.rol`. El cargo de cada persona es el de su cuenta (Administración → Usuarios), elegido del catálogo de cargos (Administración → Catálogos → Cargos).

## Estado de la inspección

Por ahora una inspección tiene un solo estado: **registrada** (`registros.estado`, con restricción en la
base). Los demás estados se agregarán cuando el área usuaria los defina.
