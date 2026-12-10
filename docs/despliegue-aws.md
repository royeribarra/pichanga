# Despliegue en AWS

Guía para publicar Pichanga: **front en Amplify** y **API + base de datos en una EC2 con 2 contenedores** (sin RDS).

```
Navegador ──► app.tudominio.com ──► Amplify (Next.js)
     │
     └─ HTTPS ─► api.tudominio.com ──► Caddy (servicio del host EC2, :443, certificado automático)
                                          └─► api (contenedor, 127.0.0.1:3001) ──► db (contenedor postgres, red interna)

DNS: Route 53 (dominio y registros)
```

Sin dominio propio la API usa `<ip-con-guiones>.sslip.io` y el front la URL `*.amplifyapp.com`. Ver "Dominio propio con Route 53" más abajo.

Caddy corre en el host y no como contenedor para mantener exactamente 2 contenedores. Es necesario porque el front en Amplify es HTTPS y el navegador bloquea llamadas a una API en HTTP.

## 1. Qué está verificado y qué no

| Pieza | Estado |
|---|---|
| Imágenes Docker de API y DB | Construidas y ejecutadas en local |
| Simulación del servidor (mismo `docker-compose.yml`, `.env` generado como lo hace `deploy.sh`, stack aparte) | OK: salud, login del admin con la contraseña generada, CORS solo para el origen configurado, la DB no publica puertos |
| `infra/backup.sh` y restauración del backup | OK: se genera el `.sql.gz` y se restaura en una base vacía (12 tablas, con el admin, al momento de verificar; hoy son 14 con `user_sports` y `push_subscriptions`) |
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

Con dominio propio ya comprado, añade `-var api_domain=api.tudominio.com -var route53_zone_name=tudominio.com` (ver sección "Dominio propio con Route 53").

Crea: una EC2 (`t3.small`, disco cifrado de 30 GB, IMDSv2), un Security Group (80 y 443 abiertos; 22 solo desde tu IP) y una IP elástica. Al terminar muestra `public_ip` y `api_url` (`https://<ip-con-guiones>.sslip.io`). **Anota `api_url`.**

Espera unos **3 a 5 minutos**: el script de arranque instala Docker, Docker Compose y Caddy. Puedes comprobarlo con `ssh -i <llave>.pem ec2-user@<IP> 'docker --version && systemctl is-active caddy'`.

### Alternativa al paso 1: EC2 con Ubuntu creada a mano desde la consola

Si prefieres no usar Terraform (o quieres repasar EC2), crea la instancia a mano y despliega clonando el repositorio, que es la misma base que usará el pipeline de GitHub.

1. **Lanzar la instancia** (EC2 > *Launch instance*, en la misma región que Amplify, p. ej. `us-east-1`):
   - Nombre: `pichanga-api`.
   - AMI: **Ubuntu Server 24.04 LTS**, arquitectura **64-bit (x86)** (la t3 es x86).
   - Tipo: **t3.micro** (1 GB de RAM; el script agrega 2 GB de swap).
   - Key pair: crea uno nuevo (`pichanga`, tipo ED25519, formato `.pem`). Guárdalo en `~/.ssh/pichanga.pem` y ejecuta `chmod 400 ~/.ssh/pichanga.pem`. Si lo pierdes, no hay forma de bajarlo otra vez.
   - Red, *Security group* nuevo `pichanga-api` con tres reglas de entrada:
     - **SSH (22)** solo desde **My IP**.
     - **HTTP (80)** desde cualquier lugar (`0.0.0.0/0`): Let's Encrypt lo usa para emitir el certificado.
     - **HTTPS (443)** desde cualquier lugar.
     - **No abras 3001 ni 5432**: la API y Postgres solo escuchan dentro del servidor.
   - Almacenamiento: **20 GiB gp3** (los 8 GiB por omisión se llenan con imágenes de Docker, base de datos y comprobantes).
2. **IP elástica**: EC2 > *Elastic IPs* > *Allocate* y luego *Associate* con la instancia. Así la IP no cambia si apagas la instancia (el dominio y `sslip.io` dependen de ella). AWS cobra por hora toda IPv4 pública.
3. **Probar el acceso**: `ssh -i ~/.ssh/pichanga.pem ubuntu@<IP>`.
4. **Clonar el repositorio en el servidor** (como `ubuntu`, sin `sudo`). Antes, haz commit y push de lo que quieras desplegar: se despliega lo que está en git.
   - Repo **público**: `git clone https://github.com/<usuario>/<repo>.git ~/pichanga`
   - Repo **privado**: crea una *deploy key* de solo lectura. En el servidor:

     ```bash
     ssh-keygen -t ed25519 -N '' -C pichanga-ec2 -f ~/.ssh/github_deploy
     cat ~/.ssh/github_deploy.pub
     ```

     Pega la clave pública en GitHub > repo > *Settings* > *Deploy keys* > *Add deploy key* (sin marcar "Allow write access"). Luego:

     ```bash
     printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
     git clone git@github.com:<usuario>/<repo>.git ~/pichanga
     ```

5. **Preparar el servidor** (una vez). El dominio de la API es `api.armatupichanga.com` si ya creaste el registro A en Route 53 apuntando a la IP, o `<ip-con-guiones>.sslip.io` sin dominio (para la IP `3.90.12.34`: `3-90-12-34.sslip.io`):

   ```bash
   sudo bash ~/pichanga/infra/setup-ubuntu.sh <dominio-de-la-api>
   exit   # sal y vuelve a entrar por SSH para que ubuntu pueda usar docker sin sudo
   ```

   Instala swap de 2 GB, Docker con compose, rsync y Caddy con HTTPS automático. Se puede volver a correr para cambiar el dominio.
6. **Desplegar** (en el servidor, sin `sudo`):

   ```bash
   cd ~/pichanga
   ADMIN_EMAIL=royeribarrao@gmail.com \
   CORS_ORIGINS=https://main.xxxx.amplifyapp.com \
   GOOGLE_CLIENT_ID=932357654283-ne38bt3m23br5bh1h0co3npom3gd766h.apps.googleusercontent.com \
   ./infra/server-deploy.sh
   ```

   `infra/server-deploy.sh` crea `.env` con secretos aleatorios la primera vez (nunca lo sobrescribe), construye y levanta `api` + `db` usando **solo** `docker-compose.yml` (ignora el override de desarrollo), genera las claves VAPID si faltan e instala el backup diario (03:00). La primera construcción en una t3.micro tarda varios minutos.
7. **Actualizar** después de cada push: `cd ~/pichanga && git pull && ./infra/server-deploy.sh` (sin variables, salvo que quieras cambiar `CORS_ORIGINS` o `GOOGLE_CLIENT_ID`).
8. La URL de la API es `https://<dominio-de-la-api>`: úsala en `NEXT_PUBLIC_API_URL` de Amplify.

**Hacia GitHub Actions**: el pipeline automatiza el paso 7. En cada push a `main`, un workflow entra por SSH a la EC2 (IP y una llave SSH guardadas como *Secrets* del repo) y ejecuta `git pull && ./infra/server-deploy.sh`. Mejora posterior: construir la imagen de la API en Actions y publicarla en GHCR o ECR, para no compilar en la t3.micro.

`infra/deploy.sh` (rsync desde tu equipo) sigue disponible como alternativa sin git en el servidor.

### Paso 2. Front en Amplify

1. Amplify > *Create new app* > conecta el repositorio y la rama.
2. Amplify detecta el monorepo. Confirma que usa el `amplify.yml` de la raíz.
3. En *Environment variables* define (la lista completa, con comentarios, está en `apps/web/.env.example`; ver también la tabla de la sección 5):
   - `AMPLIFY_MONOREPO_APP_ROOT` = `apps/web`
   - `NEXT_PUBLIC_API_URL` = el `api_url` del paso 1
   - `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (ver "Inicio de sesión con Google")
   - los datos legales `NEXT_PUBLIC_LEGAL_NAME`, `NEXT_PUBLIC_LEGAL_ID`, `NEXT_PUBLIC_LEGAL_ADDRESS` y `NEXT_PUBLIC_PRIVACY_EMAIL`
   - las redes sociales (`NEXT_PUBLIC_WHATSAPP_URL` **tiene un número de ejemplo, cámbialo**)
4. Despliega. Si el build falla por la versión de Next, ver el plan B (sección 2).
5. **Anota la URL de Amplify**, p. ej. `https://main.d1abc2def.amplifyapp.com`.

### Paso 3. API y base de datos

```bash
ADMIN_EMAIL=royeribarrao@gmail.com \
CORS_ORIGINS=https://main.d1abc2def.amplifyapp.com \
GOOGLE_CLIENT_ID=932357654283-ne38bt3m23br5bh1h0co3npom3gd766h.apps.googleusercontent.com \
./infra/deploy.sh ec2-user@<IP> ~/.ssh/<llave>.pem      # con Ubuntu: ubuntu@<IP>
```
- Sin barra final en la URL de Amplify. Varios orígenes se separan con coma. Cuando tengas el dominio, vuelve a correrlo con `CORS_ORIGINS=https://main.xxxx.amplifyapp.com,https://armatupichanga.com,https://www.armatupichanga.com`.
- Sube `apps/api`, `docker-compose.yml`, `infra/backup.sh` e `infra/datos-personales/` (scripts ARCO) a `~/pichanga`.
- La primera vez genera `~/pichanga/.env` en el servidor con `DB_PASSWORD`, `JWT_SECRET` y `ADMIN_PASSWORD` aleatorios. **Nunca se sobrescribe.** En despliegues siguientes, si pasas `CORS_ORIGINS` o `GOOGLE_CLIENT_ID`, los actualiza.
- Construye las imágenes en la EC2 (tarda unos minutos) y levanta `api` + `db`.
- Si faltan las claves VAPID (primer despliegue, o un servidor anterior a las notificaciones), las genera, las agrega al `.env` con `VAPID_SUBJECT=mailto:<ADMIN_EMAIL>` y reinicia `api`.
- Instala el backup diario (cron 03:00).

### Paso 4. Verificar

```bash
curl https://<api_url>/api/health                      # {"status":"ok"}
ssh -i <llave>.pem ec2-user@<IP> 'grep ADMIN_PASSWORD ~/pichanga/.env'   # contraseña inicial del admin
```

Abre la URL de Amplify, inicia sesión como admin (`ADMIN_EMAIL` + esa contraseña) y comprueba que carga el listado y que no hay errores de CORS en la consola del navegador.

### Paso 5. Datos iniciales

Los organizadores reales se crean desde `/admin` (directamente, indicando el email del dueño, o aprobando solicitudes).

**Datos de prueba en producción (opcional, antes de abrir al público).** El seed se niega a correr contra una API remota salvo con `SEED_ALLOW_REMOTE=1`. Desde tu equipo:

```bash
SEED_ALLOW_REMOTE=1 \
API_URL=https://api.armatupichanga.com \
ADMIN_EMAIL=royeribarrao@gmail.com \
ADMIN_PASSWORD='<ADMIN_PASSWORD del .env del servidor, o tu contraseña si ya la cambiaste>' \
node scripts/seed.mjs
```

Crea lo mismo que en local: 2 organizadores (Proplay y Chifafest), 2 hosts y 17 jugadores (`*@pichanga.test`), pichangas en todos los estados y una agenda de 2 semanas (unas 24 pichangas, para ver la paginación). Es idempotente: si lo vuelves a correr no duplica nada y agrega los días de agenda que falten.

**Antes de abrir al público, quita los datos de prueba**: todas esas cuentas tienen la contraseña `Pichanga123!`, que está publicada en este repositorio, y sus pichangas aparecerían en la portada.

1. `/admin > Organizadores`: desactiva Proplay, Chifafest y "Hoops Lima" (si lo aprobaste) marcando **cancelar sus pichangas**.
2. Borra las pichangas y las cuentas de prueba en el servidor:

```bash
cd ~/pichanga
docker compose exec -T db psql -U pichanga -d pichanga -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
CREATE TEMP TABLE prueba ON COMMIT DROP AS SELECT id FROM users WHERE email LIKE '%@pichanga.test';
CREATE TEMP TABLE orgs_prueba ON COMMIT DROP AS SELECT id FROM organizers WHERE name IN ('Proplay', 'Chifafest', 'Hoops Lima');
-- Pichangas de los organizadores de prueba o creadas por cuentas de prueba (borra en cascada reservas, equipos y partidos)
DELETE FROM events WHERE "organizerId" IN (SELECT id FROM orgs_prueba) OR "hostId" IN (SELECT id FROM prueba);
DELETE FROM organizers WHERE id IN (SELECT id FROM orgs_prueba);
DELETE FROM organizer_requests WHERE name = 'Hoops Lima' OR "requesterId" IN (SELECT id FROM prueba);
-- Lo que quede de esas cuentas en pichangas reales
DELETE FROM organizer_members WHERE "userId" IN (SELECT id FROM prueba);
DELETE FROM reservations WHERE "userId" IN (SELECT id FROM prueba);
DELETE FROM team_members WHERE "userId" IN (SELECT id FROM prueba);
DELETE FROM match_players WHERE "userId" IN (SELECT id FROM prueba);
DELETE FROM mvp_votes WHERE "voterId" IN (SELECT id FROM prueba) OR "candidateId" IN (SELECT id FROM prueba);
DELETE FROM level_feedback WHERE "voterId" IN (SELECT id FROM prueba) OR "targetId" IN (SELECT id FROM prueba);
DELETE FROM users WHERE id IN (SELECT id FROM prueba);
COMMIT;
SQL
docker compose exec -T api sh -c 'ls /data/uploads | wc -l'   # los comprobantes de prueba quedan huérfanos; ver nota
```

Los comprobantes y el logo de prueba quedan como archivos sueltos en el volumen `uploads`. Si en producción solo hubo datos de prueba, puedes vaciarlo: `docker compose exec -T api sh -c 'rm -f /data/uploads/*'`. **No lo hagas si ya hay usuarios reales.**

### Inicio de sesión con Google

Opcional: sin estas variables el botón no aparece y solo se entra con correo y contraseña.

1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto (por ejemplo, "Pichanga").
2. *APIs y servicios > Pantalla de consentimiento de OAuth* (en la consola nueva, *Google Auth Platform*): tipo **Externo**, nombre de la app, correo de soporte, logo opcional, y los enlaces a la página principal y a `/privacidad`. Solo se usan los permisos básicos (`openid`, `email`, `profile`), que no requieren la revisión de Google.
3. **Publica la app** (estado "En producción"). Mientras esté "En prueba" solo pueden entrar los usuarios de prueba que agregues.
4. *Credenciales > Crear credenciales > ID de cliente de OAuth*, tipo **Aplicación web**. En *Orígenes autorizados de JavaScript* agrega cada URL del front, sin barra final: `http://localhost:3001` (y `http://localhost`) para desarrollo, la URL `https://…amplifyapp.com` y tu dominio (`https://armatupichanga.com`, `https://www.armatupichanga.com` o el subdominio que uses). No hacen falta URIs de redirección.
5. Copia el ID de cliente (`….apps.googleusercontent.com`; **no es secreto**) en dos lugares: `GOOGLE_CLIENT_ID` en el `.env` del servidor (y `docker compose up -d api`), y `NEXT_PUBLIC_GOOGLE_CLIENT_ID` en Amplify (y vuelve a desplegar el front).

Si el botón muestra un error de origen no permitido, falta ese origen en el paso 4 (los cambios pueden tardar unos minutos).

### Dominio propio con Route 53

Recomendado: `app.tudominio.com` para el front (Amplify) y `api.tudominio.com` para la API (EC2). Dos subdominios, sin cookies compartidas: la sesión va en `localStorage` y las llamadas son entre orígenes, por eso la API debe permitir el origen del front en `CORS_ORIGINS`.

**1. Comprar el dominio.** Consola de Route 53 > *Registered domains* > *Register domains*. La zona alojada se crea sola. Después llega un correo para **verificar el contacto**: si no lo confirmas en el plazo que indica, el dominio puede suspenderse. El precio depende de la extensión y de si es "premium"; se ve en la consola antes de pagar.

- **`.pe` y `.com.pe` no se pueden registrar en Route 53** (no están en [su lista](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/registrar-tld-list.html)). Si quieres uno, cómpralo en un registrador peruano y usa Route 53 solo como DNS: crea una zona alojada con el mismo nombre y copia sus 4 servidores de nombres (NS) en el panel del registrador. También puedes crear los registros directamente en el registrador sin usar Route 53.
- Terraform no compra dominios: eso se hace una vez, a mano.

**2. La API.** Con la zona ya existente:

```bash
terraform apply -var key_name=<keypair> -var ssh_cidr=<tu-ip>/32 \
  -var api_domain=api.tudominio.com -var route53_zone_name=tudominio.com
```

Crea el registro A `api.tudominio.com` → IP elástica y configura Caddy con ese nombre. Caddy pide el certificado cuando el DNS ya resuelve; si arrancó antes, reintenta solo (`journalctl -u caddy -f`). Si el DNS no está en Route 53, omite `route53_zone_name` y crea tú el registro A que muestra la salida `dns_record_needed`.

**3. El front.** En Amplify: *Hosting* > *Custom domains* > *Add domain*, elige tu dominio y el subdominio `app` (Amplify crea los registros solo si el dominio está en Route 53 de la misma cuenta). Espera a que el certificado quede verificado.

**4. Conectar los dos.**
- Amplify > variable `NEXT_PUBLIC_API_URL` = `https://api.tudominio.com`, y **vuelve a desplegar** (se lee al compilar).
- `CORS_ORIGINS=https://app.tudominio.com ./infra/deploy.sh …` (puedes dejar también la URL `*.amplifyapp.com` separada por coma mientras pruebas).

**Si ya desplegaste con sslip.io y luego compras el dominio**: la instancia no se recrea, así que el Caddyfile se cambia a mano:

```bash
ssh -i <llave>.pem ec2-user@<IP>
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
api.tudominio.com {
  encode gzip
  reverse_proxy 127.0.0.1:3001
}
EOF
sudo systemctl reload caddy && journalctl -u caddy -n 20 --no-pager
```

y luego repite el punto 4. `terraform apply` con `api_domain` crea el registro DNS pero **no reescribe** el Caddyfile de una instancia ya creada (el arranque solo se ejecuta la primera vez), y a propósito no toca la instancia (`ignore_changes = [user_data]`), así que no hay reinicios.

## 5. Variables de entorno

### API (`~/pichanga/.env` en el servidor)

| Variable | Descripción |
|---|---|
| `DB_USER`, `DB_NAME` | Usuario y base de datos de Postgres (por defecto `pichanga`) |
| `DB_PASSWORD` | Contraseña de Postgres. Generada |
| `JWT_SECRET` | Firma de sesiones. Generada. Cambiarla cierra todas las sesiones |
| `CORS_ORIGINS` | Orígenes permitidos, separados por coma. Debe incluir la URL de Amplify |
| `ADMIN_EMAIL` | Email del **único** administrador (`royeribarrao@gmail.com`). La API lo crea al arrancar; si ya existe, le da el rol. Cualquier otra cuenta con rol de admin pasa a usuario común. Como es una cuenta de Gmail, también puede entrar con Google: **activa la verificación en dos pasos** en esa cuenta de Google |
| `ADMIN_PASSWORD` | Contraseña inicial del admin (mín. 8). Solo se usa si el usuario no existe |
| `DB_SYNCHRONIZE` | `true` por defecto: crea/ajusta tablas al arrancar. Ver riesgos |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Claves de notificaciones push. `deploy.sh` las genera cuando faltan. **No las cambies**: todas las suscripciones dejarían de funcionar. Sin ellas, la API arranca y las notificaciones quedan desactivadas |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth de Google (ver "Inicio de sesión con Google"). `deploy.sh` lo escribe si se lo pasas. Sin él, `POST /auth/google` responde 503 |
| `API_HOST_PORT` | Solo local: puerto publicado en el host (por defecto 3001) |

### Front (Amplify > Environment variables, se leen al compilar)

| Variable | Descripción |
|---|---|
| `AMPLIFY_MONOREPO_APP_ROOT` | `apps/web`. Obligatoria para el monorepo |
| `NEXT_PUBLIC_API_URL` | URL https de la API. Si cambia hay que volver a desplegar |
| `NEXT_PUBLIC_TIKTOK_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_FACEBOOK_URL` | Enlaces del footer. Por defecto son de ejemplo |
| `NEXT_PUBLIC_WHATSAPP_URL` | `https://wa.me/51…`. **Por defecto es un número de ejemplo** |
| `NEXT_PUBLIC_LEGAL_NAME`, `NEXT_PUBLIC_LEGAL_ID`, `NEXT_PUBLIC_LEGAL_ADDRESS` | Responsable del tratamiento en `/privacidad` (nombre, RUC o DNI, domicilio). Si faltan, la política los muestra como pendientes |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Mismo valor que `GOOGLE_CLIENT_ID`. Sin él no se muestra el botón de Google |
| `NEXT_PUBLIC_PRIVACY_EMAIL` | Correo para solicitudes de datos personales (ARCO) |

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
7. **No hay correo ni WhatsApp.** Las notificaciones son push, opcionales y por dispositivo; quien no las activa solo ve los cambios dentro de la app.
8. **Las pichangas no se finalizan solas**: si el host no las cierra quedan abiertas (se muestran como TERMINÓ).

## 9. Lista de comprobación del día del despliegue

- [ ] `aws sts get-caller-identity` devuelve tu cuenta correcta
- [ ] Key pair creado en la misma región; `.pem` con permisos `chmod 400`
- [ ] `terraform plan` revisado antes del `apply`
- [ ] Si usas dominio propio: comprado, correo de contacto verificado y zona alojada creada
- [ ] `api_url` anotado; esperados 3 a 5 min tras el apply
- [ ] Amplify con `AMPLIFY_MONOREPO_APP_ROOT`, `NEXT_PUBLIC_API_URL` y enlaces de redes reales
- [ ] Variables `NEXT_PUBLIC_LEGAL_*` y `NEXT_PUBLIC_PRIVACY_EMAIL` completas; banco de datos inscrito en el RNPD (ver `docs/cumplimiento-datos-personales.md`)
- [ ] Google: app publicada, orígenes autorizados (Amplify y dominio) y el ID de cliente en `GOOGLE_CLIENT_ID` y `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
- [ ] `deploy.sh` ejecutado con `ADMIN_EMAIL`, `CORS_ORIGINS` (URL de Amplify y dominio) y `GOOGLE_CLIENT_ID`
- [ ] `/api/health` OK y login del admin OK
- [ ] `GET /api/push/config` devuelve `enabled: true`; activar notificaciones en el perfil desde un celular (en iPhone, primero instalar la app en la pantalla de inicio)
- [ ] Contraseña del admin guardada en un gestor (está en el `.env` del servidor)
- [ ] Snapshots de EBS programados
- [ ] Probado un flujo completo: registrar jugador (con correo y con Google) > crear organizador > crear pichanga > inscribirse > subir comprobante > confirmar desde "Comprobantes por revisar"
- [ ] Si sembraste datos de prueba: borrarlos antes de abrir al público (paso 5)
