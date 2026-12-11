# Hotel: modelo transaccional (PostgreSQL 18)

Orden de ejecución en pgAdmin:

| # | Script | Base | Qué hace |
|---|---|---|---|
| 0 | `00_crear_base.sql` | postgres | Crea `hotel_db` |
| 1 | `01_modelo_hotel.sql` | hotel_db | Extensiones `btree_gist` y `pgcrypto`, 12 tablas, restricciones e índices |
| 2 | `02_datos_prueba.sql` | hotel_db | Datos de prueba (71 filas) y conteo por tabla |
| 3 | `03_pruebas_integridad.sql` | hotel_db | 9 violaciones de reglas; ejecutar una por una, todas dan ERROR |
| 4 | `04_transacciones.sql` | hotel_db | Reserva con débito, salida (check-out) y cancelación con reembolso |
| 5 | `05_transaccion_rechazada.sql` | hotel_db | Reserva sin saldo: ERROR en el update, luego `rollback` |
| 6 | `06_consultas_verificacion.sql` | hotel_db | Disponibilidad, conciliación de saldos, reservas, estados, historial, N:M habitación–tipo de mantenimiento y restricciones del catálogo |

Resultado verificado:

| Tipo | Cantidad |
|---|---|
| PRIMARY KEY | 12 |
| FOREIGN KEY | 19 |
| CHECK | 22 |
| UNIQUE | 8 restricciones + 3 índices únicos parciales |
| EXCLUDE | 2 |

- `03`: 9 de 9 violaciones rechazadas.
- `04`: reserva 202 del 25 al 27/11 confirmada con saldo final 0.00; reserva 1 finalizada y habitación 201 en limpieza; reserva 6 cancelada con reembolso del 100 %.
- `05`: `new row for relation "billetera" violates check constraint "ck_billetera_saldo"`; después del `rollback`, saldo, reservas y movimientos quedan sin cambios.
- `06`: el saldo de las 4 billeteras cuadra con la suma de sus movimientos; PLOMERIA aparece en las habitaciones 101 y 204, y la 204 tiene PLOMERIA y PINTURA (N:M).

Los `id_reserva` no son correlativos después de `03` y `05`: una secuencia consume su valor aunque el insert falle o se haga `rollback`.
