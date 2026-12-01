# Contexto del proyecto: Academy OS

> Estado documentado al 30 de noviembre de 2026. Este archivo reúne el contexto funcional y técnico del proyecto; no contiene credenciales.

## 1. Objetivo

Academy OS es una plataforma web de capacitación privada para colaboradores. Permite consultar cursos, revisar sus módulos y guardar el avance. Las referencias visuales proporcionadas por el cliente sirven de inspiración: no se busca copiar otra página, sino adaptar las ideas a la capacitación.

El proyecto utiliza páginas HTML, JavaScript y servicios de Vercel y Neon. No es la aplicación de iglesia descrita en algunas instrucciones heredadas del entorno.

- Repositorio: [LuisRocha56/Alfredo_CURSOS](https://github.com/LuisRocha56/Alfredo_CURSOS).
- Sitio: [alfredocursospruebas.vercel.app](https://alfredocursospruebas.vercel.app).
- Idioma de la interfaz: español.

## 2. Decisiones funcionales

### Cuentas y roles

| Rol de Academy | Acceso actual |
| --- | --- |
| `empleado` | Es el rol predeterminado al registrarse. Puede consultar los cursos disponibles y guardar su progreso. Su acceso tiene inicialmente una vigencia de 365 días desde la creación de su cuenta. |
| `administrador` | Puede consultar los cursos y crear contenido. No está sujeto al vencimiento de 365 días. |
| `master` | Además de crear contenido, puede administrar cuentas, roles y vigencias. No está sujeto al vencimiento de 365 días. |

- Se decidió permitir el registro de cualquier persona con correo verificado. Todos los empleados activos pueden ver todos los cursos; no hay asignación individual por curso.
- Solo el master puede cambiar entre `empleado` y `administrador` desde la aplicación. La interfaz no permite asignar ni retirar el rol `master`.
- La intención es que exista un solo master: la cuenta designada por el propietario. `database/single-master.sql` define un índice para impedir más de un perfil master, pero ese índice por sí solo no restringe el correo; la asignación inicial requiere una operación controlada en la base de datos.
- El master puede consultar cuentas verificadas y no verificadas, buscar por nombre o correo, ver área y estado, consultar avance por curso, cambiar contraseñas, suspender o reactivar usuarios y modificar la vigencia de empleados.
- Cambiar la contraseña requiere que el master también tenga el rol administrativo de Neon Auth, que es independiente del rol de Academy. La aplicación intenta revocar las sesiones anteriores y comunica si la revocación falla.
- Las fechas de vencimiento se conservan en la base de datos aunque un usuario sea administrador. Si después vuelve a ser empleado, se usa la fecha guardada; no se reinicia automáticamente.
- Las cuentas suspendidas, no verificadas o los empleados con acceso vencido no deben poder usar los recursos protegidos. La API verifica sesión y permisos en el servidor.

### Cursos y contenido

- Master y administrador pueden crear cursos desde una vista independiente, indicando la cantidad de módulos, el título y el archivo de cada uno, en orden.
- Se aceptan PDF, imágenes y videos: hasta 30 archivos por curso y 500 MB por archivo. El tamaño permitido por la aplicación no garantiza que el plan contratado tenga cuota suficiente.
- Al crear un curso, master y administrador pueden añadir un examen de opción múltiple después de cualquier módulo y otro al final. Cada examen admite de 1 a 20 preguntas con cuatro opciones y una respuesta correcta; se configura una calificación aprobatoria de 1 a 100%.
- Los exámenes se califican en el servidor según el porcentaje de respuestas correctas, redondeado al entero más cercano. Hay tres intentos por examen. Master y administrador pueden reiniciar intentos agotados desde el panel.
- Se puede continuar sin aprobar un examen de módulo, pero cada examen de módulo requiere completar su contenido y el examen final requiere completar todos los módulos.
- El avance reparte el mismo peso entre módulos completados y exámenes aprobados. Para aprobar el curso y ver el certificado hay que completar todos los módulos y aprobar cada examen configurado.
- El certificado muestra el nombre de la cuenta, el curso y la fecha de finalización, y se puede imprimir o guardar como PDF. La firma permanece como espacio reservado hasta recibirla. Los cursos anteriores sin exámenes también permiten obtenerlo al completar sus módulos.
- La lista muestra actividades completadas y porcentaje. El visor permite seleccionar módulos, volver al anterior y marcar el actual como completado.
- El esquema admite módulos de texto, pero el formulario actual de creación recibe archivos; no ofrece un editor de texto.
- Todavía no hay interfaz para editar o eliminar cursos, asignarlos a usuarios específicos ni migrar datos del prototipo.

## 3. Diseño y experiencia

- Estilo oscuro de tipo editorial técnico, con superficies estructuradas y acento cian; evitar convertir las referencias del cliente en una copia literal.
- Colores principales: fondo `#121214`, tarjetas `#1c1c21`, bordes `#2e2e36` y acento `#00F0FF`.
- Tipografías: Space Grotesk para títulos y elementos técnicos; Inter para texto.
- Usar controles convencionales, textos en español, estados de carga y error visibles y diseño adaptable a móviles.

## 4. Stack y organización

| Ruta | Responsabilidad |
| --- | --- |
| `login.html`, `client/login.js` | Registro, verificación por código, inicio de sesión y reenvío del código. |
| `index.html`, `client/panel.js` | Panel de cursos, acceso a creación y administración de usuarios para master. |
| `crear-curso.html`, `client/crear-curso.js` | Formulario de creación de cursos, títulos de módulos y carga de archivos. |
| `curso.html`, `client/curso.js` | Visor de módulos y avance individual. |
| `certificado.html`, `client/certificado.js` | Certificado imprimible del usuario, disponible únicamente después de aprobar. |
| `client/common.js` | Cliente de Neon Auth, llamadas a la API de Academy y cierre de sesión. |
| `api/auth/[...path].js` | Proxy de Neon Auth con rutas permitidas y comprobación de origen en solicitudes POST. |
| `api/academy.js` | API de perfiles, usuarios, permisos, cursos, progreso y acceso a archivos. |
| `api/upload.js` | Autorización de cargas directas a Blob para master y administrador. |
| `lib/server.js` | Configuración, consulta de sesión, perfil, caducidad, roles y manejo de errores. |
| `database/schema.sql` | Esquema de tablas de Academy. |
| `database/exams-migration.sql` | Migración para agregar exámenes y resultados a una base de datos existente. |
| `database/single-master.sql` | Índice parcial único para limitar a un master. |
| `scripts/build-vercel.js` | Copia las páginas y los bundles a `public/` para el despliegue. |
| `tests/` | Pruebas con el test runner integrado de Node.js. |
| `academy.js` | Implementación anterior basada en almacenamiento local; las páginas actuales no la cargan. |

- Frontend: HTML, Tailwind CSS mediante CDN y JavaScript vanilla; no hay framework de componentes.
- Backend: funciones de Vercel con módulos ES y API `fetch`.
- Dependencias de ejecución: `@neon/auth`, `@neondatabase/serverless` y `@vercel/blob`.
- Construcción: npm y esbuild. `dist/` y `public/` son salidas generadas, ignoradas por Git.
- No hay una versión de Node fijada en `package.json`; [TODO] confirmar y fijar una versión compatible en Vercel si el proyecto lo requiere.

## 5. Arquitectura y flujo de datos

1. El navegador usa el cliente de Neon Auth a través del proxy `/api/auth/`; las rutas permitidas incluyen registro, inicio, salida y verificación por código.
2. Al iniciar sesión, las solicitudes a `/api/academy` verifican la sesión en Neon Auth y consultan o crean el perfil de Academy en PostgreSQL.
3. La API comprueba el rol y, solo para empleados, la fecha de vencimiento. Los perfiles nuevos se crean como `empleado`.
4. El navegador consulta cursos y progreso a la API. Al completar un módulo se registra la relación entre usuario y módulo.
5. Para subir archivos, un usuario autorizado solicita un token a `/api/upload`; los archivos van directamente del navegador al Blob privado. Después, la API valida los metadatos y guarda el curso y sus módulos.
6. Para visualizar un módulo privado, la API verifica al usuario y entrega una URL firmada de una hora.

`vercel.json` reescribe las rutas de autenticación con dos segmentos para que lleguen a la función existente. No eliminar esta regla sin comprobar el registro y la verificación: anteriormente esas rutas devolvían 404 en el despliegue.

## 6. Base de datos

Neon Auth administra la identidad en `neon_auth."user"`. El esquema propio de Academy contiene:

- `academy_profiles`: área, rol, fecha de creación y vencimiento; enlazado a la identidad.
- `academy_courses`: título, descripción, creador y fecha de creación.
- `academy_modules`: título, posición, tipo de contenido y texto o clave de almacenamiento.
- `academy_progress`: avance por usuario y módulo; evita duplicar la misma combinación.
- `academy_exams`: evaluaciones de módulos o final, nota mínima y preguntas con respuestas correctas. Las respuestas correctas no se entregan al navegador de los estudiantes.
- `academy_exam_results`: intentos, mejor calificación y fecha de aprobación por usuario y examen. La actualización de intentos es atómica.

`database/schema.sql` crea las tablas y no debe ejecutarse de nuevo sobre tablas ya existentes sin una migración apropiada. Según la conversación, el esquema se ejecutó y las cuatro tablas fueron observadas en Neon. No modificar directamente las tablas internas de Neon Auth para implementar operaciones que ofrece su API.

**Actualización necesaria para una base existente:** antes de desplegar esta versión, ejecutar una vez el contenido de `database/exams-migration.sql` en el editor SQL de Neon de la base correspondiente. La migración agrega las tablas e índices sin borrar el progreso existente. No ejecutar el esquema completo de nuevo.

## 7. Configuración y despliegue

Las variables deben configurarse directamente en Vercel para los entornos correspondientes; nunca incluir sus valores en el repositorio ni compartirlos:

| Variable | Propósito |
| --- | --- |
| `DATABASE_URL` | Conexión a PostgreSQL de Neon. |
| `NEON_AUTH_BASE_URL` | URL base del servicio Neon Auth. |
| `NEON_AUTH_COOKIE_SECRET` | Secreto de cookies de al menos 32 caracteres. |
| `BLOB_READ_WRITE_TOKEN` | Token de lectura/escritura del Blob privado; necesario para generar tokens de carga desde el navegador. |

- Neon Auth debe tener habilitados registro e inicio por correo y verificación al registro por código. Configurar como dominios confiables las URL utilizadas.
- Para cambiar contraseñas o suspender cuentas desde la aplicación, asignar al master el rol `admin` en **Neon → Auth → Users → Make admin**. Este permiso de proveedor es distinto del rol `administrador` de Academy y tiene capacidades administrativas en Neon Auth.
- El usuario indicó que creó un Blob privado y configuró las variables solicitadas. [TODO] Confirmar en Vercel la conexión y los entornos efectivos sin exponer los valores.
- El correo compartido de Neon está orientado a pruebas; antes de producción se recomienda configurar SMTP propio.
- Vercel ejecuta `npm run build && node scripts/build-vercel.js` y publica `public/`. El despliegue de la corrección de vigencia por rol se reportó como exitoso.
- Abrir los HTML con `file://` o usar solo un servidor estático no proporciona las funciones `/api/`. Se necesita un entorno que ejecute las funciones y tenga las integraciones configuradas.

## 8. Estado confirmado y pendientes

### Confirmado en la conversación

- El cliente proporcionó referencias visuales para adaptar, no para copiar.
- Se conectó una base Neon y se ejecutó el esquema de Academy.
- El usuario indicó que se registró y verificó su correo; una consulta mostró el rol empleado.
- Se preparó el SQL para asignar el master y el índice único. [TODO] Confirmar si ambos se ejecutaron correctamente: la conversación no muestra el resultado final.
- [TODO] Confirmar si la cuenta master recibió también el rol `admin` en Neon Auth.
- Las rutas de registro y verificación se probaron en el sitio desplegado con solicitudes vacías: llegaron a Neon y devolvieron errores de validación esperados. Eso no sustituye una prueba completa con cuentas y archivos reales.
- Los cambios de vigencia se probaron localmente y el despliegue se reportó exitoso.

### Antes de usar en producción

1. Confirmar que existe exactamente el master previsto y que el índice único está aplicado. Verificar los permisos de Neon Auth sin compartir contraseñas ni tokens.
2. Probar con cuentas separadas de empleado, administrador y master: acceso, vencimiento, cambios de rol, suspensión y cambio de contraseña con revocación de sesiones.
3. Probar una carga y reproducción reales de PDF, imagen y video, incluidos archivos grandes, y comprobar cuota y costos del plan contratado.
4. Verificar registro, envío de código, recuperación ante errores y configuración de correo y dominios para los entornos reales.
5. Revisar la documentación anterior: `github_copilot_instructions.md` aún describe autenticación simulada en `localStorage`. Además, `.github/copilot-instructions.md` describe otra aplicación; ninguno refleja la implementación actual.

## 9. Limitaciones y precauciones conocidas

- Los datos y archivos del prototipo en `localStorage` no se migran automáticamente.
- El área seleccionada durante el registro se conserva temporalmente en `sessionStorage` hasta iniciar sesión; completar el proceso en otro navegador o dispositivo puede dejar el área sin guardar.
- Las URL firmadas de Blob pueden compartirse durante su vigencia de una hora. Un video que requiera nuevas descargas después de expirar puede necesitar que se vuelva a seleccionar el módulo.
- Si una carga se interrumpe o falla la confirmación de creación, pueden quedar archivos sin usar en Blob. Antes de reintentar, comprobar si el curso se guardó y revisar los archivos huérfanos.
- El cambio de contraseña puede completarse aunque falle la revocación posterior de sesiones; la interfaz informa ese caso para que se actúe sobre las sesiones.
- El formulario de acceso no incluye actualmente un flujo de recuperación de contraseña para el propio empleado.
- El uso de Tailwind por CDN produce una advertencia en el navegador; revisar una estrategia de CSS de producción antes de un lanzamiento definitivo.
- No se ha confirmado en esta conversación una prueba integral de las operaciones administrativas y Blob contra los servicios reales.

## 10. Comprobaciones y convenciones

```powershell
npm test
npm run build
node scripts\build-vercel.js
```

- `npm test` usa `node --test`. Las pruebas de `tests/authorization.test.js` y `tests/auth-routing.test.js` simulan Neon y comprueban permisos, caducidad, operaciones administrativas y rutas de autenticación.
- Las pruebas simuladas no validan por sí mismas la configuración real de Vercel, Neon Auth ni Blob.
- Mantener módulos ES, consultas parametrizadas de `@neondatabase/serverless`, comprobaciones de permisos en servidor y mensajes de error claros. No confiar solo en ocultar controles en el navegador.
- Conservar el diseño y la separación actual de páginas, cliente y funciones. No introducir una capa paralela de autenticación ni modificar archivos generados como fuente.
- No agregar `.env`, tokens, contraseñas, cadenas de conexión ni datos privados a Git; `.gitignore` excluye los archivos de entorno.

## Fuentes principales

- Requisitos y estado comunicados durante la conversación con el usuario.
- `package.json`, `vercel.json`, `scripts/build-vercel.js`, `.gitignore`.
- `login.html`, `index.html`, `curso.html`, `client/common.js`, `client/login.js`, `client/panel.js`, `client/curso.js`.
- `api/auth/[...path].js`, `api/academy.js`, `api/upload.js`, `lib/server.js`.
- `database/schema.sql`, `database/single-master.sql`, `tests/authorization.test.js`, `tests/auth-routing.test.js`.
