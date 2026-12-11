# App del hotel

Una pantalla de ingreso para los tres roles. Según el rol se abre el panel de huésped, recepción o administración. Los botones llaman a los procedimientos de la fase 2 (`sp_reservar`, `sp_recargar_billetera`, `sp_registrar_ingreso`…) y a MongoDB para reseñas, mensajes, incidencias y eventos.

```
navegador (PC o celular en la misma red)
      │  HTTP, cookie de sesión HttpOnly · canal en vivo (Server-Sent Events)
servidor Node (Express, puerto 3000)
   ├── pg       → hotel_db (PostgreSQL 5432) con el usuario hotel_app
   └── mongodb  → hotel_nosql (Atlas): resenas, conversaciones, incidencias, eventos, fotos (GridFS)
```

## Montar (una vez)

La guía completa para instalar en otra PC está en el [README principal](../README.md#instalar-en-tu-pc). En resumen:

1. Clic derecho en `montar_app.ps1` › *Ejecutar con PowerShell*. Crea `hotel_db` (o conserva la que ya existe), aplica 20, 23 y 24, pide la cadena de MongoDB, escribe `.env`, instala, compila y siembra MongoDB. Las contraseñas se escriben ocultas.
2. `iniciar.cmd` compila la web y abre `http://localhost:3000`.

| Script | Para qué |
|---|---|
| `montar_app.ps1` | Instalación completa en una PC nueva |
| `iniciar.cmd` | Abrir la app cada día |
| `actualizar_bd.ps1` | Volver a aplicar 20, 23 y 24 después de un `git pull` (no toca datos ni `.env`) |
| `restaurar_demo.ps1` | Dejar `hotel_db` y MongoDB como recién montados |
| `npm run diccionario` | Regenerar `docs/DICCIONARIO_DATOS.md` y `docs/mapa/diccionario.js` desde las bases |

Desde un celular u otro equipo: misma red (punto de acceso del celular) y la dirección que muestra la consola, `http://192.168.x.x:3000`.

## Cuentas de prueba

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | rosa.mamani@hotel.bo | Admin2026! |
| Recepcionista | luis.choque@hotel.bo · carla.vargas@hotel.bo | Recep2026! |
| Huésped | ana.quispe@gmail.com · pedro.condori@gmail.com · maria.torres@outlook.com · diego.rojas@gmail.com | Huesped01! … Huesped04! |
| Huéspedes del script 10 | ver `04_data_warehouse/10_datos_historicos.sql` | Huesped2026! |

## Paneles

| Rol | Secciones | PostgreSQL | MongoDB |
|---|---|---|---|
| Huésped | Inicio, Reservar, Mis reservas, Billetera, Reseñas, Mensajes | `fn_habitaciones_disponibles`, `sp_reservar_habitacion`, `sp_cancelar` | reseñas con fotos, conversaciones, eventos de búsqueda |
| Recepción | Tablero (plano, edificio 3D, calendario), Personal, Huéspedes, Mensajes, Incidencias, Reseñas | `sp_registrar_ingreso`, `sp_registrar_salida`, `sp_terminar_limpieza`, `sp_asignar_tarea`, `sp_terminar_tarea`, `sp_recargar_billetera`, `sp_retirar_efectivo`, `sp_registrar_usuario` | responder mensajes y reseñas, reportar incidencias con fotos |
| Administración | Resumen (con simulación), Repetir un día, Mantenimiento, Clientes, Cuentas, Ajustes + todo lo de recepción | `sp_registrar_empleado`, `sp_cambiar_estado_empleado`, `sp_crear_habitacion`, `sp_crear_tipo_habitacion`, `sp_actualizar_tipo_habitacion`, `sp_fuera_de_servicio`, `sp_eliminar_habitacion`, `sp_programar_mantenimiento`, `sp_finalizar_mantenimiento`, `sp_desbloquear_usuario`, `sp_atender_incidencia` | agregaciones de «Clientes» |

- **Reservar:** el huésped elige fechas en un calendario que marca la disponibilidad de cada noche y después la habitación en el edificio 3D. Cada habitación mira a un lado de la ciudad según su último dígito (1 Illimani, 2 Zona Sur, 3 avenida, 4 El Alto); se ve la vista desde la ventana a distintas horas y el interior en 3D. `sp_reservar_habitacion` reutiliza `sp_reservar` y fija la habitación elegida si sigue libre.
- **Tablero:** arriba lo que hay que resolver (llegadas, salidas vencidas, limpieza, incidencias, mensajes); al tocar una tarjeta se resaltan esas habitaciones. Tres vistas: plano por piso, edificio 3D y calendario (habitaciones × días; con zoom pasa a horas y muestra la hora real de ingreso, la limpieza y el mantenimiento). Al tocar una habitación se abre su ficha con acciones rápidas: ingreso, salida, terminar limpieza, reportar incidencia y, para administración, programar mantenimiento, finalizarlo o retirar la habitación.
- **Personal (script 23):** el administrador registra al personal de piso (`empleado`: limpieza, mantenimiento, conserje). Desde la ficha de una habitación o desde Personal se asigna una tarea con plazo (`tarea`: 20 min, 45 min, 2 h…). La tarjeta de la habitación muestra quién trabaja y cuánto le queda: verde en plazo, amarillo por vencer, rojo vencida. Terminar una limpieza deja la habitación disponible. Personal muestra el porcentaje a tiempo de cada empleado en 30 días; el calendario dibuja cada tarea con una marca en su plazo.
- **Origen de los datos:** el botón con el ícono de base de datos (arriba, junto al reloj) muestra sobre cada pantalla de qué tablas de `hotel_db` y de qué colecciones de `hotel_nosql` salen sus datos. Ejemplo: Mensajes → colección `conversaciones`. Mapa completo en `docs/ARQUITECTURA.md`.
- **Buscador (Ctrl K):** una sola caja busca en reservas, personas, habitaciones, incidencias y mensajes: nombre, documento o pasaporte, correo, `#reserva`, número de habitación o una fecha (`20/11`).
- **En vivo:** cada cambio se avisa por `/api/vivo` y las pantallas abiertas se actualizan solas.
- **Simular un día (Resumen):** 24 horas del hotel en 1, 2 o 5 minutos: reservas, recargas, retiros, ingresos, salidas, limpiezas, mantenimientos, cancelaciones, no presentados, incidencias, mensajes y reseñas, todo por los mismos procedimientos. Corre dentro de una transacción abierta: la app ve los cambios, pero `hotel_db` no cambia hasta pulsar **Conservar** (COMMIT). **Deshacer todo** hace ROLLBACK, borra los documentos de MongoDB de esa corrida y devuelve el reloj a la hora previa. Si el servidor se cierra a mitad, PostgreSQL descarta la transacción y al arrancar se limpia MongoDB.
- **Repetir un día (Administración):** reproduce un día ya ocurrido, solo lectura, reconstruido desde `historial_estado_habitacion`, `estancia`, `movimiento_billetera`, `registro_acceso` y las colecciones de MongoDB. El edificio 3D y las tarjetas cambian de color hora por hora; la tira de 24 h se puede arrastrar.
- **`restaurar_demo.ps1`:** deja `hotel_db` como recién montada (scripts 01, 02, 07, 10, 20, 23 y 24), vacía y vuelve a sembrar MongoDB y quita el reloj de pruebas. No toca `hotel_dw`.
- **Bloqueo:** RN-05 tal cual: 5 intentos fallidos → BLOQUEADA hasta que administración la desbloquee (Cuentas).
- **Reloj de pruebas:** fija `app.ahora`, la hora que leen `fn_ahora()` y todos los procedimientos (ingreso desde 14:00, reembolso 48 h). Se guarda en `.estado.json` y sobrevive a un reinicio.

## Seguridad

- La app no usa `postgres`: usa `hotel_app` (sin DDL, sin TRUNCATE, sin DELETE salvo `habitacion` sin historial). Su contraseña es aleatoria y vive solo en `.env`.
- Contraseñas con `crypt()` + bcrypt (pgcrypto); sesión en cookie `HttpOnly; SameSite=Strict`, 8 h.
- Toda consulta es parametrizada; los datos de entrada se validan con zod antes de llegar a la base.
- Fotos: solo JPG/PNG/WebP comprobados por su firma de bytes, máximo 4 de 3 MB; el navegador las reduce a 1600 px antes de subirlas. Las fotos de incidencias no las ve un huésped.
- Cabeceras: CSP `default-src 'self'` (three.js va empaquetado, sin recursos externos), `X-Frame-Options: DENY`, `nosniff`. Límite de 15 intentos de ingreso por minuto por IP.

## Diseño

Tokens en `web/src/styles/tokens.css`: primitivos → semánticos → componentes; tema «noche» (verde inglés y oro) y «marfil» (claro). Cada color tiene un solo significado: verde correcto, amarillo aviso, rojo alerta o error, azul énfasis. Sin listas desplegables: chips, tarjetas de opción, calendarios y contadores. Contraste WCAG AA, foco visible, navegación con teclado, `prefers-reduced-motion`, diálogos nativos con Esc.

## Desarrollo

```
npm run dev       # API con recarga + Vite en :5173
npm run check     # TypeScript estricto (servidor y web)
npm run diccionario   # docs/DICCIONARIO_DATOS.md desde las bases reales
bash scripts/humo.sh   # 30 pruebas de la API contra un servidor en :3000
```
