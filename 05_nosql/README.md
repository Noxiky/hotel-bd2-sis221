# Fase 4 · NoSQL (defensa 24 nov)

Objetivo de la fase: **entender a los clientes**. PostgreSQL sigue siendo el sistema principal (dinero, disponibilidad, estados, reglas RN-01..42). MongoDB guarda lo que no encaja en tablas: texto libre, listas, fotos y comportamiento. Cada documento lleva el id de la fila de PostgreSQL a la que pertenece.

| Colección (`hotel_nosql`) | Qué guarda | Enlace con PostgreSQL | Técnicas |
|---|---|---|---|
| `resenas` | calificación, aspectos, etiquetas, fotos, respuestas del hotel | `id_reserva` (solo FINALIZADA) | documento anidado, arrays, embedding, índice único y de texto |
| `conversaciones` | hilo huésped ↔ recepción | `id_huesped`, `id_reserva` | mensajes embebidos, contadores de no leídos |
| `incidencias` | detalle del reporte: categoría, gravedad, fotos, comentarios, historial | tabla `incidencia` (id, habitación, quién, mantenimiento) | referencia cruzada, `$lookup` |
| `eventos` | búsquedas, reservas, cancelaciones, sesiones | `id_usuario` | esquema flexible (`datos` cambia según el tipo), índice TTL de 1 año |
| `fotos.files` / `fotos.chunks` | imágenes | `metadata.subido_por` | GridFS |

## Scripts

| # | Archivo | Dónde | Qué hace |
|---|---|---|---|
| 20 | `20_soporte_app.sql` | pgAdmin, `hotel_db`, después de `07` | tabla `incidencia`, 8 procedimientos (registro de usuario, ajustes del hotel, incidencias) y usuario `hotel_app` |
| 21 | `21_mongo_colecciones.js` | Compass › MONGOSH | crea las 4 colecciones con `$jsonSchema` e índices |
| 22 | `22_mongo_consultas.js` | Compass › MONGOSH | CRUD y consultas de negocio `[Q1]`–`[Q13]` |

`20` y `21` los corre `06_app/montar_app.ps1`. Los datos de MongoDB los genera `npm run sembrar` (en `06_app`) a partir de `hotel_db`, con semilla fija, igual que `10_datos_historicos.sql`.

## Integración PostgreSQL ↔ MongoDB

- **Reseña:** la app pregunta a PostgreSQL si la reserva es del huésped y está FINALIZADA; recién entonces inserta en `resenas`. El índice único de `id_reserva` impide dos reseñas de la misma estadía.
- **Incidencia:** una sola transacción. `call sp_reportar_incidencia(...)` inserta la fila con el `ObjectId` del documento; si el `insertOne` en MongoDB falla, se hace `rollback` y no queda fila huérfana.
- **Atender incidencia:** `sp_atender_incidencia` llama a `sp_programar_mantenimiento` y guarda el `id_mantenimiento` en la misma transacción; el documento pasa a EN_MANTENIMIENTO.
- **Eventos:** se escriben sin bloquear la operación principal; si MongoDB no responde, la reserva igual se hace.

## Hallazgos (datos simulados, `npm run sembrar`)

| Consulta | Resultado | Decisión |
|---|---|---|
| `[Q8]` aspecto más débil | silencio 3,9 / 5 | invertir primero en aislamiento |
| `[Q9]` silencio por habitación | 103: 2,9 · 104: 3,4 (dan a la calle) | aislar ventanas; asignarlas al final |
| `[Q10]` etiquetas | `#espera` aparece en julio-agosto | refuerzo de recepción en temporada alta |
| `[Q11]` búsquedas sin cupo | picos en julio-agosto; SUITE la más buscada sin cupo | subir tarifa de SUITE en temporada alta |
| `[Q7]` calificación por tipo | SUITE 4,2 · DOBLE 4,0 | — |
