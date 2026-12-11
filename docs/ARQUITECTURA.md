# Arquitectura y flujo de datos

Cómo funciona la app del hotel, dónde se guarda cada dato y cómo se conecta con las dos bases. Versión visual con buscador: [`docs/mapa/index.html`](mapa/index.html) (descargar el repositorio y abrir el archivo en el navegador). Columnas, colecciones y procedimientos: [`DICCIONARIO_DATOS.md`](DICCIONARIO_DATOS.md).

## 1. Las tres bases

| Base | Motor | Para qué | Quién escribe |
|---|---|---|---|
| `hotel_db` | PostgreSQL | Sistema de registro: cuentas, billetera, reservas, estancias, habitaciones, mantenimiento, personal y tareas | La app, solo con `call sp_…` (usuario `hotel_app`, sin DDL) |
| `hotel_nosql` | MongoDB Atlas | Texto libre y datos de forma variable: reseñas, mensajes, detalle de incidencias, eventos de uso, fotos | La app con el driver de MongoDB |
| `hotel_dw` | PostgreSQL | Data warehouse para Power BI | El ETL de `04_data_warehouse` (scripts 12 a 15) |

## 2. Arquitectura

```mermaid
flowchart LR
  subgraph USR["Usuarios (navegador o celular en la red local)"]
    H["Huésped"]
    R["Recepción"]
    A["Administración"]
  end
  subgraph APP["06_app · una sola app web (puerto 3000)"]
    WEB["Interfaz React + three.js<br/>web/src · compilada en dist/"]
    API["API Express (Node + TypeScript)<br/>server/rutas/*.ts"]
    VIVO["/api/vivo · SSE<br/>cambios en tiempo real"]
    SIM["Simulador de un día<br/>server/simulador.ts"]
  end
  subgraph PG["PostgreSQL · hotel_db (sistema de registro)"]
    SP["Procedimientos sp_* y funciones fn_*<br/>reglas RN-01 a RN-42"]
    TR["Triggers<br/>transiciones, historial, inmutables"]
    TB["15 tablas<br/>usuario, reserva, estancia, billetera,<br/>habitacion, mantenimiento, empleado, tarea…"]
  end
  subgraph MG["MongoDB Atlas · hotel_nosql"]
    C1["resenas"]
    C2["conversaciones (Mensajes)"]
    C3["incidencias + fotos GridFS"]
    C4["eventos (TTL 1 año)"]
  end
  subgraph DW["PostgreSQL · hotel_dw"]
    ETL["ETL 12–15: bronce → plata → oro<br/>(dblink desde hotel_db)"]
    STAR["fact_reservas · fact_ocupacion_diaria<br/>+ dimensiones"]
  end
  PBI["Power BI<br/>04_data_warehouse/powerbi"]
  H & R & A --> WEB
  WEB -- "fetch /api/..." --> API
  VIVO -. "evento cambio" .-> WEB
  API -- "call sp_… (usuario hotel_app, sin DDL)" --> SP
  SP --> TB
  TR --> TB
  SIM -- "los mismos sp_* dentro de una transacción" --> SP
  API -- "driver mongodb" --> MG
  TB -. "incidencia.id_documento = _id" .- C3
  TB -. "id_reserva / id_huesped / id_habitacion" .- C1
  TB --> ETL --> STAR --> PBI
```

## 3. ¿Dónde está cada cosa?

En la app, el botón con el ícono de base de datos (arriba a la derecha, junto al reloj) muestra esto mismo sobre la pantalla abierta.

| Pantalla | PostgreSQL · `hotel_db` | MongoDB · `hotel_nosql` | Procedimientos |
|---|---|---|---|
| Tablero | `habitacion`, `reserva`, `estancia`, `v_tarea` | `incidencias` | `sp_registrar_ingreso`, `sp_registrar_salida`, `sp_terminar_limpieza` |
| Personal | `empleado`, `tarea`, `v_tarea` | — | `sp_registrar_empleado`, `sp_asignar_tarea`, `sp_terminar_tarea`, `sp_cancelar_tarea` |
| Huéspedes | `usuario`, `billetera`, `movimiento_billetera`, `reserva` | — | `sp_registrar_usuario`, `sp_recargar_billetera`, `sp_retirar_efectivo`, `sp_reservar_habitacion` |
| **Mensajes** | `usuario` | **`conversaciones`** (los mensajes están embebidos en el arreglo `mensajes`) | — |
| Incidencias | `incidencia`, `mantenimiento` | `incidencias`, `fotos.files`, `fotos.chunks` | `sp_reportar_incidencia`, `sp_atender_incidencia` |
| Reseñas | `reserva` | `resenas`, `fotos.files` | — |
| Resumen | `reserva`, `movimiento_billetera`, `habitacion` | `eventos` | `fn_ocupacion_dia` |
| Repetir un día | `historial_estado_habitacion`, `estancia`, `movimiento_billetera`, `tarea`, `registro_acceso` | `incidencias`, `conversaciones`, `resenas` | solo lectura |
| Mantenimiento | `mantenimiento`, `tipo_mantenimiento`, `incidencia` | — | `sp_programar_mantenimiento`, `sp_finalizar_mantenimiento` |
| Clientes | `reserva` | `resenas`, `eventos` | — |
| Cuentas | `usuario`, `rol`, `registro_acceso` | — | `sp_registrar_acceso`, `sp_desbloquear_usuario` |
| Ajustes | `tipo_habitacion`, `habitacion`, `tipo_mantenimiento` | — | `sp_crear_tipo_habitacion`, `sp_crear_habitacion`, `sp_fuera_de_servicio` |
| Reservar (huésped) | `tipo_habitacion`, `habitacion`, `reserva`, `billetera` | `eventos` | `fn_habitaciones_disponibles`, `sp_reservar_habitacion` |
| Mis reservas · Billetera | `reserva`, `billetera`, `movimiento_billetera` | — | `sp_cancelar` |

Para verlo a mano: en **pgAdmin**, `hotel_db → Schemas → public → Tables` (cada tabla y columna tiene su comentario en Propiedades). En **MongoDB Atlas**, `Browse Collections → hotel_nosql`; en **Compass**, la conexión de Atlas y la base `hotel_nosql`.

## 4. Modelo relacional · `hotel_db`

```mermaid
erDiagram
  rol ||--o{ usuario : "tiene"
  usuario ||--|| billetera : "posee"
  billetera ||--o{ movimiento_billetera : "registra"
  usuario ||--o{ registro_acceso : "intenta entrar"
  usuario ||--o{ reserva : "es huésped de"
  tipo_habitacion ||--o{ habitacion : "clasifica"
  habitacion ||--o{ reserva : "se reserva"
  reserva ||--o| estancia : "se aloja"
  reserva ||--o{ movimiento_billetera : "pago / reembolso"
  habitacion ||--o{ historial_estado_habitacion : "cambia de estado"
  habitacion ||--o{ mantenimiento : "recibe"
  tipo_mantenimiento ||--o{ mantenimiento : "clasifica"
  habitacion ||--o{ incidencia : "reporta"
  mantenimiento |o--o| incidencia : "atiende"
  empleado ||--o{ tarea : "realiza"
  habitacion ||--o{ tarea : "recibe"
  mantenimiento |o--o{ tarea : "detalla"
  usuario ||--o{ empleado : "registra (admin)"
  usuario ||--o{ tarea : "asigna"
  rol { int id_rol PK
    varchar nombre "HUESPED RECEPCIONISTA ADMINISTRADOR" }
  usuario { int id_usuario PK
    int id_rol FK
    varchar documento UK
    varchar correo UK
    text contrasena_hash "bcrypt"
    varchar estado "ACTIVA BLOQUEADA BAJA"
    smallint intentos_fallidos }
  billetera { int id_billetera PK
    int id_usuario FK
    numeric saldo ">= 0" }
  movimiento_billetera { int id_movimiento PK
    int id_billetera FK
    int id_reserva FK
    varchar tipo "RECARGA PAGO REEMBOLSO RETIRO AJUSTE"
    numeric monto }
  registro_acceso { int id_acceso PK
    int id_usuario FK
    bool exitoso }
  tipo_habitacion { int id_tipo PK
    varchar nombre UK
    smallint capacidad
    numeric tarifa_noche }
  habitacion { int id_habitacion PK
    varchar numero UK
    smallint piso
    int id_tipo FK
    varchar estado }
  historial_estado_habitacion { int id_historial PK
    int id_habitacion FK
    varchar estado_anterior
    varchar estado_nuevo
    timestamp fecha_hora }
  reserva { int id_reserva PK
    int id_huesped FK
    int id_habitacion FK
    date fecha_llegada
    date fecha_salida
    numeric total
    varchar estado }
  estancia { int id_estancia PK
    int id_reserva FK
    timestamp fecha_hora_ingreso
    timestamp fecha_hora_salida }
  tipo_mantenimiento { int id_tipo_mantenimiento PK
    varchar nombre UK
    smallint duracion_estimada_dias }
  mantenimiento { int id_mantenimiento PK
    int id_habitacion FK
    int id_tipo_mantenimiento FK
    date fecha_inicio
    date fecha_fin }
  incidencia { int id_incidencia PK
    int id_habitacion FK
    char id_documento UK "ObjectId de MongoDB"
    int id_mantenimiento FK }
  empleado { int id_empleado PK
    varchar documento UK
    varchar cargo "LIMPIEZA MANTENIMIENTO CONSERJE"
    varchar turno
    varchar estado }
  tarea { int id_tarea PK
    int id_empleado FK
    int id_habitacion FK
    varchar tipo
    smallint minutos_plazo
    timestamp fecha_limite "calculada"
    varchar estado }
```

## 5. Colecciones · `hotel_nosql` y sus enlaces con PostgreSQL

```mermaid
flowchart LR
  subgraph PG["PostgreSQL · hotel_db"]
    reserva["reserva<br/>id_reserva"]
    usuario["usuario<br/>id_usuario"]
    habitacion["habitacion<br/>id_habitacion"]
    incidencia["incidencia<br/>id_documento"]
  end
  subgraph MG["MongoDB · hotel_nosql"]
    resenas["<b>resenas</b><br/>id_reserva · id_huesped · id_habitacion<br/>calificacion 1–5 · aspectos{5}<br/>comentario · etiquetas[] · fotos[]<br/>respuestas[] embebidas"]
    conv["<b>conversaciones</b> = pantalla Mensajes<br/>id_huesped · id_reserva · asunto · estado<br/>mensajes[] {autor, texto, fecha}<br/>no_leidos{huesped, recepcion}"]
    inc["<b>incidencias</b><br/>_id · id_incidencia · id_habitacion<br/>categoria · gravedad · titulo<br/>fotos[] · comentarios[] · historial[]"]
    ev["<b>eventos</b><br/>tipo · id_usuario · fecha<br/>datos{} distinto por tipo · TTL 1 año"]
    gfs["<b>fotos.files / fotos.chunks</b><br/>GridFS"]
  end
  reserva -- "id_reserva (FINALIZADA)" --> resenas
  usuario -- "id_huesped" --> conv
  usuario -- "id_usuario" --> ev
  habitacion -- "id_habitacion" --> inc
  incidencia <-- "id_documento = _id (hex)" --> inc
  resenas -- "fotos[].id_archivo" --> gfs
  inc -- "fotos[].id_archivo" --> gfs
```

Por qué MongoDB para esto: reseñas, mensajes e incidencias son texto libre con fotos, respuestas y comentarios anidados que crecen sin forma fija; los eventos cambian de forma según el tipo. Embeberlos evita joins y tablas de una sola columna de texto. Lo que tiene reglas de dinero, fechas y estados (reservas, billetera, habitaciones) se queda en PostgreSQL con sus transacciones.

## 6. Estados de una habitación

```mermaid
stateDiagram-v2
  direction LR
  [*] --> DISPONIBLE
  DISPONIBLE --> OCUPADA : sp_registrar_ingreso
  OCUPADA --> EN_LIMPIEZA : sp_registrar_salida
  EN_LIMPIEZA --> DISPONIBLE : sp_terminar_limpieza / sp_terminar_tarea
  DISPONIBLE --> MANTENIMIENTO : sp_programar_mantenimiento
  EN_LIMPIEZA --> MANTENIMIENTO : sp_programar_mantenimiento
  MANTENIMIENTO --> DISPONIBLE : sp_finalizar_mantenimiento
  DISPONIBLE --> FUERA_DE_SERVICIO : sp_fuera_de_servicio
  MANTENIMIENTO --> FUERA_DE_SERVICIO : sp_fuera_de_servicio
  FUERA_DE_SERVICIO --> DISPONIBLE : sp_fuera_de_servicio(reactivar)
```

Cuando la habitación sale de EN_LIMPIEZA o MANTENIMIENTO por cualquier camino, el trigger `trg_tarea_cerrar_por_estado` cierra la tarea abierta del empleado.

## 7. Personal y tareas con plazo

1. El administrador registra al empleado (`empleado`, cargo LIMPIEZA, MANTENIMIENTO o CONSERJE) desde **Personal → Nuevo empleado**.
2. Recepción o administración abre una habitación y pulsa **Asignar personal**: elige la tarea, el empleado libre y el plazo (20 min, 45 min, 2 h…).
3. `sp_asignar_tarea` valida que el cargo corresponda a la tarea, que el empleado no tenga otra tarea abierta y que la habitación esté en el estado correcto; mantenimiento solo lo asigna administración.
4. La tarjeta de la habitación y la pantalla Personal muestran el tiempo que queda: verde en plazo, amarillo por vencer, rojo vencida.
5. **Terminar** llama a `sp_terminar_tarea`; si era limpieza, la habitación pasa a DISPONIBLE. `v_tarea` calcula si terminó a tiempo y la pantalla Personal muestra el porcentaje de cada empleado en 30 días.
6. La limpieza de muchas habitaciones a la vez se terceriza con una empresa externa, por eso no se modela una cola de limpieza.

## 8. Simulación y repetición

- **Simular un día** (Resumen): ejecuta reservas, recargas, retiros, salidas, limpiezas con empleado y plazo, mantenimientos y conserjería con los mismos `sp_*`, dentro de una transacción abierta. **Deshacer todo** hace ROLLBACK y borra lo que escribió en MongoDB (campo `sim`).
- **Repetir un día** (Administración): reconstruye un día ya ocurrido leyendo el historial, las estancias, los movimientos, las tareas y las colecciones. No escribe nada.
