# Contexto del Proyecto: Academy OS (Plataforma Privada de Capacitación)

## Descripción General
Academy OS es una aplicación web web-based (independiente de dominios corporativos masivos) diseñada para gestionar capacitaciones privadas a empleados, con control de acceso por 1 año de vigencia y seguimiento de progreso en cursos (presentaciones y videos). El despliegue se realiza en Vercel.

## Decisiones Técnicas y de Arquitectura
- **Frontend:** HTML5, Tailwind CSS (vía CDN con configuración personalizada para modo oscuro), JavaScript vanilla (migrable a Next.js / React en fases posteriores).
- **Estética Visual (Anti-UI-Slop):** 
  - Estilo "Editorial Técnico / Data-Brutalism Suave".
  - Evitar plantillas genéricas (nada de gradientes pastel o sombras exageradas).
  - Uso de fondos oscuros profundos (`#121214`), tarjetas estructuradas (`#1c1c21`), bordes precisos (`#2e2e36`), y acentos de color técnico/neón (`#00F0FF`).
  - Tipografías: `Space Grotesk` para títulos/elementos técnicos y `Inter` para cuerpo.
- **Autenticación y Ciclo de Vida:**
  - Registro inicial por empleado (Nombre, Correo, Área, Contraseña).
  - Los empleados tienen inicialmente **365 días de acceso** (`expires_at = created_at + 365 días`); el master puede modificar su vigencia. Master y administradores no caducan. Al volver a empleado se usa la fecha de vencimiento guardada, sin reiniciarla.
  - Neon Auth maneja las cuentas y cookies; PostgreSQL guarda perfiles, cursos y progreso. Las API comprueban la sesión y los roles en el servidor.
- **Estructura de Vistas Actuales:**
  - `login.html`: registro, verificación por código e inicio de sesión.
  - `index.html`: Panel de colaborador con resumen de cursos, días de acceso y tabla de estados y progreso.
  - `curso.html`: Detalle de curso con tarjetas de módulos, progreso y visor para texto, PDF, imágenes y video.

## Estándares de Código y Directrices para Copilot
- Mantener las clases de Tailwind CSS coherentes con la paleta de colores definida.
- Preservar la limpieza de código, evitando dependencias externas pesadas a menos que sea estrictamente necesario.
- Priorizar la experiencia fluida, diseño responsivo y rendimiento rápido.

## Configuración en Vercel y Neon
- Ejecutar `database/schema.sql` una sola vez en la rama de Neon usada por el proyecto. Después ejecutar `database/single-master.sql`, que impide que existan dos perfiles master.
- En las variables de entorno de Vercel configurar `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (secreto aleatorio de al menos 32 caracteres) y `BLOB_READ_WRITE_TOKEN` del Blob privado conectado. Configurar cada entorno que se vaya a probar y volver a desplegar tras los cambios. No compartir los valores.
- En Neon Auth habilitar registro e inicio de sesión por correo, verificación al registro mediante código y los dominios de Vercel que se usen. El correo compartido de Neon es para pruebas; antes de producción se recomienda configurar SMTP propio.
- La configuración de Vercel ejecuta `npm run build` y copia las páginas y los archivos generados a `public/` para publicarlos. La aplicación y las funciones requieren el entorno Vercel; un servidor estático por sí solo no proporciona la API.
- Registrar y verificar la cuenta que será master. Una vez iniciada la sesión al menos una vez, comprobar su perfil y asignar manualmente el rol en la base de datos usando el ID de esa cuenta verificada. El primer master no se asigna automáticamente. No asignar el rol a ninguna otra cuenta.
- Los registros nuevos son empleados. Solo el master puede administrar usuarios: consultar todas las cuentas y su progreso, cambiar roles y vigencias, establecer contraseñas y suspender o reactivar usuarios. Para contraseñas y suspensiones, la misma cuenta master debe tener el rol `admin` de Neon Auth, asignado en la consola de Neon; este rol es distinto al rol de Academy. Las contraseñas actualizadas cierran las sesiones existentes, salvo que se notifique un error al revocarlas. Master y administrador pueden crear cursos; todos los usuarios activos pueden verlos. Actualmente no existe edición ni eliminación de cursos desde la interfaz.
- Cada curso admite hasta 30 archivos PDF, imágenes o videos de 500 MB por archivo. Las cargas se realizan directamente al Blob privado. Las URL de visualización firmadas duran una hora y pueden compartirse durante ese período; si un video deja de cargar después de ese tiempo, vuelve a seleccionar el módulo.
- Si se interrumpe una carga o no se recibe la confirmación al guardar, pueden quedar archivos sin usar en Blob. Comprobar si el curso existe antes de reintentar y revisar los archivos huérfanos desde Vercel.
- Los datos del prototipo anterior en `localStorage` no se migran automáticamente.
- Para comprobar cambios localmente: `npm test` y `npm run build`. Estas pruebas no sustituyen una prueba de registro y carga contra los servicios reales.