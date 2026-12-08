# Especificación de Reglas de Negocio & Dinámica de Juego
## Módulo 1: Básquetbol Callejero / Pichanga (MVP)

---

## 1. Convocatoria y Gestión de Cupos

### 1.1 Configuración del Evento (Host / Organizador)
* **Datos básicos:** Deporte (Básquetbol), Fecha, Hora inicio, Duración estimada, Ubicación (Link a Maps).
* **Capacidad dinámica:**
  * Cupo base recomendado: 15 personas (3 equipos exactos de 5).
  * Cupo extendido (tolerancia): 16 a 20 personas (para dar cabida al 6to/7mo hombre por equipo).
* **Monto por jugador y medios de pago:** Cuota fijada por el host + indicación de cuentas (Yape, Plin, Transferencia).

### 1.2 Flujo de Reserva y Aprobación
1. **Solicitud de Cupo:** El jugador pulsa "Unirme". Su estado pasa a `PENDIENTE_PAGO`.
2. **Ventana de Pago:** El jugador cuenta con una ventana configurable (ej. 15 minutos) para subir el comprobante (captura de pantalla).
   * Si expira el tiempo sin comprobante: El cupo se libera automáticamente (`CANCELADO_EXPIRADO`).
3. **Validación del Host:**
   * El host visualiza el comprobante en su panel.
   * Acciones: `CONFIRMAR` (pasa a `CONFIRMADO`) o `RECHAZAR` (se notifica al usuario y se libera cupo).
4. **Lista de Espera:** Si se completan los cupos máximos (20 personas), los siguientes registros entran en `LISTA_ESPERA`. Si alguien cancela o no paga, se promueve al primero en cola.

---

## 2. Check-in y Conformación de Equipos

### 2.1 Variables del Jugador para el Balanceo
Cada jugador cuenta con los siguientes atributos:
* **Posición principal:** Base (PG), Escolta (SG), Alero (SF), Ala-Pívot (PF), Pívot (C).
* **Nivel deportivo:** Rango numérico del 1.0 al 5.0 (autoevaluado inicialmente, luego calibrado comunitariamente).
* **Estado en cancha:** `CHECKED_IN` (presente) o `NO_SHOW` (ausente).

### 2.2 Algoritmo de Reparto (Greedy / Snake Balanced)
El sistema ejecuta la conformación únicamente con los jugadores que tengan estado `CHECKED_IN`:
1. **Determinación de cantidad de equipos:**
   * $N < 10$: No se pueden armar equipos completos de 5v5 (alerta de juego reducido 3v3 / 4v4).
   * $10 \le N \le 14$: 2 equipos con rotación interna.
   * $15 \le N \le 20$: 3 equipos (Equipo A, Equipo B, Equipo C).
2. **Distribución por Posición:** 
   * Se separan los jugadores interiores (C y PF) y se asigna 1 a cada equipo prioritariamente.
3. **Distribución por Nivel:**
   * Se ordenan los jugadores restantes por su score de nivel de mayor a menor.
   * Se asignan siguiendo el patrón serpentina (Snake Draft) para balancear la media aritmética de cada equipo:
     $$\text{Diferencia máxima aceptable entre medias de equipos: } |\overline{\text{Nivel}}_A - \overline{\text{Nivel}}_B| \le 0.4$$

### 2.3 Regla del 6to y 7mo Hombre (Banca y Sustituciones)
* Si un equipo queda con 6 integrantes:
  * 5 inician como titulares en el primer partido.
  * El jugador 6 entra obligatoriamente en el siguiente partido en el que juegue ese equipo.
* El sistema establece una **cola circular de banca** para garantizar que todos los jugadores jueguen la misma cantidad de partidos/minutos.

---

## 3. Dinámica de Partido: "Rey de la Pista" Equitativo

### 3.1 Condiciones de Fin de Match
Un partido termina de forma inmediata cuando ocurre la **primera** de las siguientes condiciones:
1. **Límite de Tiempo:** Se cumplen **7 minutos corridos** de reloj.
2. **Límite de Puntos:** Uno de los dos equipos alcanza **11 puntos**.

### 3.2 Regla de Desempate (Si acaban los 7 minutos)
* Si el marcador está empatado (ej. 6-6):
  * **Opción A (Predeterminada):** Muerte súbita (el primero que anote 1 punto gana).
  * **Opción B:** Tiros libres alternados de 1 intento por equipo.

### 3.3 Regla de Permanencia Máxima (Fair Play)
Para evitar que un equipo fuerte monopolice la cancha y deje a los demás sin jugar:
* **Victoria 1:** El equipo ganador se mantiene en cancha para enfrentar al siguiente retador.
* **Victoria 2 consecutiva:** Si el mismo equipo gana 2 partidos seguidos, **es retirado obligatoriamente a descansar en banca**, sin importar si ganó por paliza o en el último segundo.
* **Rotación obligatoria tras 2 victorias:**
  * Sale: Equipo ganador (2 victorias consecutivas).
  * Entran a jugar: Los otros dos equipos que estaban esperando en banca.

---

## 4. Mesa de Control Digital (Interfaz del Host / Banca)

La pantalla de control en vivo debe permitir la operación rápida con una sola mano:

* **Cronómetro:**
  * Contador regresivo de 07:00 con botones: `Iniciar`, `Pausar`, `Resetear`.
  * Alerta visual/vibración a los 00:00.
* **Marcador Rápido:**
  * Botones grandes por equipo: `+1` (tiro libre/canasta corta), `+2` (doble), `+3` (triple) y botón `-1` (corrección rápida de error).
* **Finalización de Match:**
  * Botón: `FINALIZAR PARTIDO`.
  * La app despliega una confirmación:
    > *"Ganador: Equipo A (11 - 8). Equipo A acumula 2 victorias consecutivas y debe salir a banca. Siguiente partido: Equipo B vs Equipo C."*
  * Al confirmar, se actualiza automáticamente el estado en tiempo real vía WebSockets para todos los asistentes.

---

## 5. Métricas y Calibración Comunitaria Post-Evento

### 5.1 Estadísticas Individuales Automáticas
* **Partidos Jugados ($PJ$):** Total de apariciones en cancha del jugador.
* **Partidos Ganados ($PG$):** Victorias en las que estuvo en cancha.
* **Win Rate (%):** $\frac{PG}{PJ} \times 100$.
* **Plus/Minus ($+/-$):** Diferencia de puntos totales anotados por su equipo vs puntos recibidos mientras el jugador estuvo activo.

### 5.2 Calibración de Reputación y Nivel
Al finalizar la jornada:
* **Votación MVP:** Cada jugador puede seleccionar a 1 jugador destacado de la jornada (no puede votarse a sí mismo).
* **Feedback de Nivel:** Si un jugador estuvo catalogado como nivel 2, pero su $Win\ Rate$ fue 100% y dominó el juego, los participantes pueden responder con un toque:
  * *"¿El nivel del jugador coincide con su juego?"* (`Más alto`, `Correcto`, `Más bajo`).
  * El sistema ajusta el score interno del jugador para las siguientes convocatorias.

---

## 6. Escalabilidad a Futuro: Extensión a Fútbol (Pichanga 5v5 / 7v7)

La estructura queda desacoplada para admitir fútbol reutilizando el mismo motor:
* **Condición de fin:** 10-12 minutos corridos o primer equipo a 2 goles.
* **Posiciones específicas:** Arquero (GK), Defensa (DF), Mediocampista (MF), Delantero (FW).
* **Regla de balanceo:** Se distribuyen primero los arqueros garantizados en cada equipo antes de balancear el resto de líneas.