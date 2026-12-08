# Monorepo: qué es y cómo lo usamos aquí

## Qué es

Un **monorepo** es un único repositorio que contiene varios proyectos (aplicaciones, librerías, infraestructura). No significa "un solo programa": significa "un solo lugar de código y de historial".

Pichanga ya es un monorepo: `apps/api` (NestJS) y `apps/web` (Next.js) son dos aplicaciones independientes que viven en el mismo repositorio, junto con `infra/`, `scripts/` y `docs/`.

## Qué tipo de monorepo es el nuestro

Uno **simple** (a veces llamado "genérico"): cada app tiene su propio `package.json`, su propio `node_modules` y su propio `tsconfig`, y no hay una herramienta que las coordine. Se trabaja entrando a cada carpeta:

```bash
cd apps/api && npm run build
cd apps/web && npm run build
```

No tenemos (todavía) lo que suele añadirse en monorepos más maduros:

| Pieza | Para qué sirve | ¿La tenemos? |
|---|---|---|
| **npm workspaces** | Un `package.json` raíz que declara las apps; las dependencias se instalan juntas y se pueden compartir paquetes internos | No |
| **Paquetes compartidos** (`packages/…`) | Código usado por varias apps (tipos, validaciones, utilidades) | No. Los tipos del front están escritos a mano en `apps/web/lib/types.ts` y duplican los de la API |
| **Turborepo / Nx** | Ejecutar tareas en orden y solo sobre lo que cambió, con caché | No |

## Ventajas que sí aprovechamos

- **Un cambio, un commit.** Una funcionalidad que toca API y front (por ejemplo, el campo "lugar") se revisa y se versiona junta.
- **Documentación, infraestructura y especificación junto al código** (`docs/`, `infra/`, la spec de negocio).
- **Una sola configuración de repositorio** (permisos, ramas, issues).
- **Más fácil que no se desincronicen** el contrato de la API y el front.

## Costos

- **Despliegues acoplados al repositorio.** Cada servicio debe indicar qué carpeta le corresponde: Docker usa `apps/api` como contexto de build, y Amplify necesita `appRoot: apps/web` y la variable `AMPLIFY_MONOREPO_APP_ROOT=apps/web`.
- **Historial y permisos compartidos.** Cualquiera con acceso al repo ve y puede tocar ambas partes.
- **Si crece**, instalar y construir todo se vuelve lento sin herramientas que cacheen.
- **El contrato entre apps no está garantizado por el compilador**: si cambias un campo en la API, el front solo se entera cuando falla.

## Cómo encaja con el despliegue

| Servicio | Cómo toma su parte del monorepo |
|---|---|
| API en EC2 | `infra/deploy.sh` copia `apps/api`, `docker-compose.yml` e `infra/backup.sh` conservando las rutas relativas (`rsync -R`), y `docker-compose.yml` hace `build: ./apps/api` |
| Front en Amplify | `amplify.yml` en la raíz con `appRoot: apps/web`. Amplify también reconoce monorepos con npm workspaces automáticamente ([documentación](https://docs.aws.amazon.com/amplify/latest/userguide/monorepo-configuration.html)) |

## Para aprender más (ejercicios sugeridos)

1. **Compartir tipos**: crear `packages/types` con `Position`, `EventStatus`, `ReservationStatus`, etc., y que API y front los importen en vez de duplicarlos.
2. **npm workspaces**: añadir un `package.json` raíz con `"workspaces": ["apps/*", "packages/*"]`, instalar todo con un solo `npm install` y ejecutar scripts con `npm -w apps/web run build`. Hay que revisar después el `Dockerfile` de la API (hoy asume que `apps/api` es autónomo) y el build de Amplify.
3. **Turborepo**: una vez con workspaces, añadirlo para cachear `build` y `tsc` y ejecutar solo lo que cambió.

Conviene hacerlos en una rama aparte y **antes de tener tráfico real**, porque tocan cómo se construyen las imágenes y el front.

## Cuándo separar en dos repositorios

Tendría sentido si dos equipos distintos trabajaran cada parte con ciclos de release independientes, si se necesitan permisos separados, o si el front y la API empezaran a servirse a más de un cliente. Para un producto con un equipo pequeño, el monorepo evita la coordinación entre repos. Separar es sencillo hoy porque no hay código compartido, y no cambia el problema de la versión de Next.js en Amplify (ver `docs/despliegue-aws.md`).
