# Memoria Bíblica · Iglesia Trigales

Aprendizaje de la ubicación de los acontecimientos bíblicos. Esta versión conserva las 60 tarjetas y los tres métodos originales, pero utiliza una cuenta personal compartida entre tus dispositivos.

**Importante:** la primera vez se empieza con el progreso en cero. No se elimina el almacenamiento de la versión anterior; simplemente no se utiliza. La base de datos debe ser nueva si quieres comenzar desde cero.

## Activación con Cloudflare Workers desde el repositorio (recomendado)

En Workers & Pages, selecciona Crear aplicación > Desde repositorio Git > GitHub > `memoria-biblica`. Para configurar tu Worker:

- Nombre del proyecto: `memoria-biblica`.
- Comando de compilación: dejar vacío.
- Comando de implementación: `npx wrangler deploy`.
- Rama de producción: `main`.

La configuración `wrangler.jsonc` sirve los archivos de `public`, conecta la API de sincronización y solicita que Wrangler aprovisione automáticamente D1 con el binding `DB`. Si el despliegue no logra crear D1 automáticamente, crea una base D1 nueva y configura ese binding. 

Después de desplegar, en el Worker abre Settings > Variables and Secrets, crea un Secret llamado `MEMORIA_PASSWORD` de al menos 20 caracteres (mejor, una contraseña aleatoria de 24 o más). Guarda y despliega la configuración. No pongas la contraseña en GitHub. Entra en la URL `workers.dev` desde tus dispositivos.

La opción Pages de abajo se conserva como alternativa, pero no hace falta usar ambas.

## Activación alternativa desde GitHub y Cloudflare Pages

1. La versión sincronizada ya está en este repositorio, en `public` y `functions`. Los archivos originales de la raíz se conservan para compatibilidad con la versión anterior.
2. En Cloudflare, abre **Workers & Pages** > **Create application** y elige **Pages** > importar un repositorio Git existente. Autoriza a Cloudflare para acceder únicamente al repositorio que corresponda.
3. Selecciona el repositorio y estos valores:
   - Rama de producción: `main` (o la rama principal que utilices).
   - Framework: ninguno.
   - Build command: `exit 0`.
   - Build output directory: `public`.
   - Root directory: vacío (raíz del repositorio).
   - Guarda y despliega.
4. En Cloudflare, abre **Storage & databases** > **D1 SQL database**. Crea una base nueva, por ejemplo `memoria-biblica`.
5. Abre tu proyecto de Pages > **Settings** > **Bindings**. Añade **D1 database**, nombre de variable `DB`, y selecciona la base de datos del paso anterior. Guarda.
6. En **Settings** > **Variables and Secrets**, agrega un **Secret** llamado exactamente `MEMORIA_PASSWORD`. Usa una contraseña personal larga (mínimo 20 caracteres; recomendamos generar una aleatoria de 24 o más caracteres y guardarla en tu gestor de contraseñas). No la pongas en el código ni en GitHub. No hace falta crear una cuenta de usuario ni una contraseña en otra base de datos.
7. Realiza un nuevo despliegue de producción (Deployments > Retry deployment o el equivalente). Los cambios de bindings/configuración necesitan estar en el despliegue activo. Si usas una URL de previsualización necesitarías configurar también los bindings y secretos de Preview; para el uso personal utiliza solamente la URL de producción.
8. Abre la URL de producción que termina en `.pages.dev` en cada dispositivo e inicia sesión con la misma contraseña. Al iniciar sesión correctamente, la aplicación crea las tablas automáticamente en D1: no necesitas ejecutar SQL manualmente.

Si usas GitHub Pages por separado, esa URL seguirá conteniendo una página estática y no sincronizará. Abre la URL de Cloudflare Pages.

## Uso diario

- En la aplicación, selecciona un método de práctica y responde normalmente.
- La barra lateral muestra el estado de sincronización y tiene botones para sincronizar manualmente y cerrar sesión.
- Los cambios se envían automáticamente después de cada respuesta, edición o ajuste. Se consultan al recuperar conexión, regresar a la pestaña y periódicamente mientras permanece abierta.
- Si falla la conexión con una página ya abierta y una sesión iniciada, la cola de cambios se conserva en el navegador y se vuelve a enviar al conectarte. No se ha incluido un modo de instalación PWA ni se garantiza abrir la web desde cero sin conexión.
- Puedes entrar desde Mac, iPad, teléfono o cualquier navegador moderno que admita HTTPS y almacenamiento local.
- Utiliza una pestaña por navegador para practicar; se admite practicar desde distintos dispositivos, no se diseñó para edición simultánea en varias pestañas de un mismo perfil.
- La copia JSON de seguridad continúa disponible en Progreso. Importar una copia reemplaza intencionadamente el progreso y la colección de la cuenta (y luego se sincroniza).
- Si modificas la contraseña en Cloudflare, tendrás que volver a iniciar sesión en los dispositivos.

El servidor comprueba la contraseña, limita intentos de acceso por IP y utiliza sesiones seguras mediante cookie HttpOnly. Los datos de estudio se almacenan en Cloudflare D1; no se publican en GitHub. No se promete cifrado de extremo a extremo. La copia local queda disponible mientras se mantiene la sesión; cerrar sesión limpia la copia local si los cambios ya se sincronizaron. El sitio está diseñado para una sola cuenta personal, no para registro de múltiples usuarios.

## Comprobación después del despliegue

1. Inicia sesión en el dispositivo A y practica una cita.
2. Espera a que indique **Sincronizado**.
3. Inicia sesión en el dispositivo B y entra en Progreso. Comprueba que aparece el intento.
4. Practica la misma cita desde B y vuelve a sincronizar desde A: el progreso debe acumular los dos intentos.
5. Guarda una copia en JSON desde Progreso si lo deseas.

## Pruebas locales del código

`npm test` con Node.js 24. Las pruebas verifican autenticación, protección de origen, revisión de datos concurridos, acumulación de respuestas, cola de cambios sin conexión y reintento idempotente después de una respuesta perdida; utilizan SQLite local y un entorno simulado del navegador. Es necesario probar el despliegue real en Cloudflare para verificar las vinculaciones y el acceso.

Documentación oficial:
- https://developers.cloudflare.com/pages/framework-guides/deploy-anything/
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/pages/functions/get-started/
