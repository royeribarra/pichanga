# Despliegue en AWS

Guía para publicar Pichanga: **front en Amplify** y **API + base de datos en una EC2 con 2 contenedores** (sin RDS).

```
Navegador ──► Amplify (Next.js)
     │
     └─ HTTPS ─► Caddy (servicio del host EC2, :443, certificado automático)
                     └─► api (contenedor, 127.0.0.1:3001) ──► db (contenedor postgres, red interna)
```

Caddy corre en el host y no como contenedor para mantener exactamente 2 contenedores. Es necesario porque el front en Amplify es HTTPS y el navegador bloquea llamadas a una API en HTTP.

## 1. Qué está verificado y qué no

| Pieza | Estado |
|---|---|
| Imágenes Docker de API y DB | Construidas y ejecutadas en local |
| Simulación del servidor (mismo `docker-compose.yml`, `.env` generado como lo hace `deploy.sh`, stack aparte) | OK: salud, login del admin con la contraseña generada, CORS solo para el origen configurado, la DB no publica puertos |
| `infra/backup.sh` y restauración del backup | OK: se genera el `.sql.gz` y se restaura en una base vacía (12 tablas, con el admin) |
| `infra/deploy.sh` | Corregido: copiaba `apps/api` como `api/` y `docker compose` no lo habría encontrado. Verificada la copia con `rsync`; **no ejecutado contra una EC2 real** |
| Terraform (`infra/terraform`) | `terraform fmt` y `terraform validate` OK; plantilla de arranque renderizada correctamente. **No se ha hecho `plan` ni `apply`** (requiere credenciales de AWS) |
| Caddy + certificado | **Sin probar** (solo ocurre en la EC2 real) |
| Amplify + Next.js 16 | **Sin probar y con riesgo**: ver sección 2 |

## 2. Decisión pendiente: Next.js 16 en Amplify

El front usa **Next.js 16.4.6**. La documentación de Amplify indica que su servicio de SSR soporta Next.js **de la 12 a la 15** ([Deploying a Next.js SSR application](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-nextjs-app.html), [Amplify support for Next.js](https://docs.aws.amazon.com/amplify/latest/userguide/ssr-amplify-support.html)).

Que no usemos API routes, middleware ni funciones de servidor reduce lo que puede fallar, pero **no elimina el riesgo**: Amplify empaqueta el servidor de Next igual. Un reporte de terceros ([artículo](https://www.jpmti2016.com/articles/deploying-nextjs16-on-amplify-ssr)) indica que con Next 16 Amplify empaqueta el paquete `next` completo (unos 173 MB) frente a un límite de 220 MB del servicio; a ese autor se le pasó por un binario grande que aquí no tenemos. No hemos medido nuestro tamaño real. Es una sola fuente.

**Plan A (primero): desplegar con Next 16 tal cual.** Si el build pasa, seguir. Si falla, ir al plan B.

**Plan B: bajar a Next 15** (versión soportada oficialmente):

```bash
cd apps/web
npm i next@15
npm run build            # comprobar que compila
npx tsc --noEmit         # comprobar tipos
```

Aún no se ha probado cuántos cambios de código pide. Se puede probar antes en una copia temporal fuera del repo, sin tocar el proyecto:

```bash
mkdir /tmp/web15 && cd apps/web && tar --exclude=node_modules --exclude=.next -cf - . | (cd /tmp/web15 && tar xf -)
cd /tmp/web15 && npm i next@15 && npx next build
```

Hosting estático (`output: 'export'`) **no es una alternativa simple**: las rutas dinámicas como `/events/[id]` no se pueden exportar sin conocer los ids de antemano.

## 3. Requisitos previos

- Cuenta de AWS y credenciales configuradas en tu terminal (`aws configure`).
- Terraform instalado (`brew install terraform`) — probado con 1.17.
- Un **key pair de EC2** creado en la región elegida (por defecto `us-east-1`). Es la llave `.pem` con la que `deploy.sh` entra por SSH.
- Tu IP pública con máscara `/32` (para abrir SSH solo para ti).
- El repositorio en GitHub/GitLab/Bitbucket/CodeCommit (Amplify se conecta a él).
- Un correo para el administrador (`ADMIN_EMAIL`).

## 4. Paso a paso (el orden importa)

Hay una dependencia circular: la API necesita la URL de Amplify (CORS) y Amplify necesita la URL de la API. Por eso se hace en este orden:

### Paso 1. Infraestructura (Terraform)

```bash
cd infra/terraform
terraform init
terraform plan  -var key_name=<tu-keypair> -var ssh_cidr=<tu-ip>/32     # revisa qué va a crear
terraform apply -var key_name=<tu-keypair> -var ssh_cidr=<tu-ip>/32
```

Crea: una EC2 (`t3.small`, disco cifrado de 30 GB, IMDSv2), un Security Group (80 y 443 abiertos; 22 solo desde tu IP) y una IP elástica. Al terminar muestra `public_ip` y `api_url` (`https://<ip-con-guiones>.sslip.io`). **Anota `api_url`.**

Espera unos **3 a 5 minutos**: el script de arranque instala Docker, Docker Compose y Caddy. Puedes comprobarlo con `ssh -i <llave>.pem ec2-user@<IP> 'docker --version && systemctl is-active caddy'`.

### Paso 2. Front en Amplify

1. Amplify > *Create new app* > conecta el repositorio y la rama.
2. Amplify detecta el monorepo. Confirma que usa el `amplify.yml` de la raíz.
3. En *Environment variables* define (ver tabla de la sección 5):
   - `AMPLIFY_MONOREPO_APP_ROOT` = `apps/web`
   - `NEXT_PUBLIC_API_URL` = el `api_url` del paso 1
   - las redes sociales (`NEXT_PUBLIC_WHATSAPP_URL` **tiene un número de ejemplo, cámbialo**)
4. Despliega. Si el build falla por la versión de Next, ver el plan B (sección 2).
5. **Anota la URL de Amplify**, p. ej. `https://main.d1abc2def.amplifyapp.com`.

### Paso 3. API y base de datos

```bash
ADMIN_EMAIL=tu@correo.com \
CORS_ORIGINS=https://main.d1abc2def.amplifyapp.com \
./infra/deploy.sh ec2-user@<IP> ~/.ssh/<llave>.pem
```

- Sin barra final en la URL de Amplify. Varios orígenes se separan con coma.
- La primera vez genera `~/pichanga/.env` en el servidor con `DB_PASSWORD`, `JWT_SECRET` y `ADMIN_PASSWORD` aleatorios. **Nunca se sobrescribe.**
- Construye las imágenes en la EC2 (tarda unos minutos) y levanta `api` + `db`.
- Instala el backup diario (cron 03:00).

### Paso 4. Verificar

```bash
curl https://<api_url>/api/health                      # {"status":"ok"}
ssh -i <llave>.pem ec2-user@<IP> 'grep ADMIN_PASSWORD ~/pichanga/.env'   # contraseña inicial del admin
```

Abre la URL de Amplify, inicia sesión como admin (`ADMIN_EMAIL` + esa contraseña) y comprueba que carga el listado y que no hay errores de CORS en la consola del navegador.

### Paso 5. Datos iniciales

No ejecutes el seed en producción (se niega a hacerlo salvo `SEED_ALLOW_REMOTE=1`). Los organizadores reales se crean desde `/admin` (directamente, indicando el email del dueño, o aprobando solicitudes).

## 5. Variables de entorno

### API (`~/pichanga/.env` en el servidor)

| Variable | Descripción |
|---|---|
| `DB_USER`, `DB_NAME` | Usuario y base de datos de Postgres (por defecto `pichanga`) |
| `DB_PASSWORD` | Contraseña de Postgres. Generada |
| `JWT_SECRET` | Firma de sesiones. Generada. Cambiarla cierra todas las sesiones |
| `CORS_ORIGINS` | Orígenes permitidos, separados por coma. Debe incluir la URL de Amplify |
| `ADMIN_EMAIL` | Email del administrador. La API lo crea al arrancar |
| `ADMIN_PASSWORD` | Contraseña inicial del admin (mín. 8). Solo se usa si el usuario no existe |
| `DB_SYNCHRONIZE` | `true` por defecto: crea/ajusta tablas al arrancar. Ver riesgos |
| `API_HOST_PORT` | Solo local: puerto publicado en el host (por defecto 3001) |

### Front (Amplify > Environment variables, se leen al compilar)

| Variable | Descripción |
|---|---|
| `AMPLIFY_MONOREPO_APP_ROOT` | `apps/web`. Obligatoria para el monorepo |
| `NEXT_PUBLIC_API_URL` | URL https de la API. Si cambia hay que volver a desplegar |
| `NEXT_PUBLIC_TIKTOK_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_FACEBOOK_URL` | Enlaces del footer. Por defecto son de ejemplo |
| `NEXT_PUBLIC_WHATSAPP_URL` | `https://wa.me/51…`. **Por defecto es un número de ejemplo** |

## 6. Operación

```bash
ssh -i <llave>.pem ec2-user@<IP>
cd ~/pichanga
docker compose ps                     # estado de los 2 contenedores
docker compose logs -f api            # logs de la API
journalctl -u caddy -f                # logs de Caddy (certificados, proxy)
```

- **Actualizar la API**: vuelve a ejecutar `deploy.sh` (copia el código y hace `docker compose up -d --build`).
- **Cambiar CORS** (p. ej. al conectar un dominio propio): ejecuta `deploy.sh` con el nuevo `CORS_ORIGINS`; reemplaza el valor del `.env` y recrea el contenedor.
- **Backups**: `~/backups/pichanga-*.sql.gz` (7 días). Para copiarlos fuera de la instancia define `BACKUP_S3_URI`.
- **Restaurar un backup** (probado en una base vacía):
  ```bash
  cd ~/pichanga && set -a && source .env && set +a
  docker compose stop api
  docker compose exec -T db psql -U $DB_USER -d postgres -c "drop database $DB_NAME" -c "create database $DB_NAME"
  gunzip -c ~/backups/<archivo>.sql.gz | docker compose exec -T db psql -U $DB_USER -d $DB_NAME
  docker compose start api
  ```
  El reemplazo "en el lugar" (borrar y recrear la base) no se ha probado en la EC2; la restauración sí se probó sobre una base nueva.
- **Comprobantes y logos** (`uploads`) **no entran** en el backup de Postgres. Activa snapshots de EBS (AWS Backup) para el disco.
- **Eliminar todo**: `terraform destroy`. Borra la instancia y **todos los datos**.

## 7. Problemas probables

| Síntoma | Causa probable |
|---|---|
| El front carga pero no hay datos; error de CORS en la consola | `CORS_ORIGINS` no coincide exactamente con la URL de Amplify (esquema, sin barra final). Re-ejecuta `deploy.sh` |
| El navegador bloquea las llamadas (mixed content) | `NEXT_PUBLIC_API_URL` apunta a `http://`. Debe ser `https://` |
| `curl https://<api_url>` falla con error de certificado | Caddy aún no obtuvo el certificado. `journalctl -u caddy`. Revisa que el puerto 80/443 estén abiertos. Los dominios `sslip.io` son compartidos y pueden toparse con límites de Let's Encrypt; Caddy suele probar un segundo emisor por su cuenta, pero para producción conviene un dominio propio |
| El tiempo real (marcador) no actualiza | WebSocket bloqueado: la API usa Socket.IO sobre el mismo origen HTTPS; Caddy lo reenvía. Hay un refresco de respaldo cada 15 s |
| `deploy.sh`: "Primer despliegue: define CORS_ORIGINS / ADMIN_EMAIL" | Falta la variable en la primera ejecución |
| Build de Amplify falla | Variable `AMPLIFY_MONOREPO_APP_ROOT` ausente, Node distinto al esperado, o versión de Next no soportada (sección 2) |
| `docker compose up` falla con "ADMIN_EMAIL requerido" | El `.env` del servidor es anterior a esa variable. Añade `ADMIN_EMAIL=` y `ADMIN_PASSWORD=` |

## 8. Riesgos conocidos antes de abrir al público

Detalle en `docs/arquitectura.md#limitaciones-conocidas`. Los más importantes para producción:

1. **Sin límite de intentos de login** (fuerza bruta) y sin recuperación ni cambio de contraseña.
2. **`DB_SYNCHRONIZE=true`**: un cambio de entidades puede alterar o borrar columnas. Pasar a migraciones antes de tener datos reales.
3. **Datos solo en el disco de una instancia**: sin snapshots se pierden con ella.
4. **Una sola instancia**: la API guarda en memoria las salas de tiempo real y corre el cron de expiración; no se puede escalar a varias réplicas sin cambios.
5. **El token de sesión vive en `localStorage`** (expuesto si hubiese una vulnerabilidad XSS).
6. **No hay pruebas automatizadas** en el repositorio.
7. **No hay notificaciones** (correo/WhatsApp): el jugador solo ve los cambios de estado dentro de la app.

## 9. Lista de comprobación del día del despliegue

- [ ] `aws sts get-caller-identity` devuelve tu cuenta correcta
- [ ] Key pair creado en la misma región; `.pem` con permisos `chmod 400`
- [ ] `terraform plan` revisado antes del `apply`
- [ ] `api_url` anotado; esperados 3 a 5 min tras el apply
- [ ] Amplify con `AMPLIFY_MONOREPO_APP_ROOT`, `NEXT_PUBLIC_API_URL` y enlaces de redes reales
- [ ] `deploy.sh` ejecutado con `ADMIN_EMAIL` y `CORS_ORIGINS`
- [ ] `/api/health` OK y login del admin OK
- [ ] Contraseña del admin guardada en un gestor (está en el `.env` del servidor)
- [ ] Snapshots de EBS programados
- [ ] Probado un flujo completo: registrar jugador > crear organizador > crear pichanga > inscribirse > subir comprobante > confirmar
