#!/usr/bin/env bash
# prueba de humo de la API (servidor en :3000 contra el cluster de prueba 5499 + mongo docker)
B=http://127.0.0.1:3000/api
J='Content-Type: application/json'
ok=0; mal=0
chk() { if echo "$2" | grep -q "$3"; then ok=$((ok+1)); echo "OK   $1"; else mal=$((mal+1)); echo "FALLA $1 -> $(echo "$2" | head -c 300)"; fi; }
login() { curl -s -c "$1" -H "$J" -d "{\"correo\":\"$2\",\"contrasena\":\"$3\"}" $B/sesion; }

chk salud "$(curl -s $B/salud)" '"mongodb":true'
chk "login malo" "$(login /tmp/x.txt ana.quispe@gmail.com malo)" 'Intento 1 de 5'
chk "login ana" "$(login /tmp/ana.txt ana.quispe@gmail.com 'Huesped01!')" '"rol":"HUESPED"'
chk "login recep" "$(login /tmp/rec.txt luis.choque@hotel.bo 'Recep2026!')" 'RECEPCIONISTA'
chk "login admin" "$(login /tmp/adm.txt rosa.mamani@hotel.bo 'Admin2026!')" 'ADMINISTRADOR'
chk "sesion" "$(curl -s -b /tmp/ana.txt $B/sesion)" '"hoy"'
chk "resumen huesped" "$(curl -s -b /tmp/ana.txt $B/huesped/resumen)" '"saldo"'
NH=$((RANDOM % 400 + 500)); H=$(date -d '+5 day' +%F); S=$(date -d '+7 day' +%F)
chk "disponibilidad" "$(curl -s -b /tmp/ana.txt "$B/huesped/disponibilidad?llegada=$H&salida=$S&personas=2")" '"libres"'
chk "recarga recep" "$(curl -s -b /tmp/rec.txt -H "$J" -d '{"id_huesped":4,"monto":2000}' $B/recepcion/recarga)" '"saldo"'
R=$(curl -s -b /tmp/ana.txt -H "$J" -d "{\"id_tipo\":2,\"llegada\":\"$H\",\"salida\":\"$S\",\"personas\":2}" $B/huesped/reservas)
chk "reservar" "$R" '"id_reserva"'
ID=$(echo "$R" | sed -E 's/.*"id_reserva":([0-9]+).*/\1/')
chk "huesped no entra a admin" "$(curl -s -b /tmp/ana.txt $B/admin/resumen)" 'rol no tiene acceso'
chk "cancelar 100%" "$(curl -s -b /tmp/ana.txt -X POST $B/huesped/reservas/$ID/cancelar)" '"reembolso":520'
chk "reservar pasado" "$(curl -s -b /tmp/ana.txt -H "$J" -d '{"id_tipo":2,"llegada":"2026-01-01","salida":"2026-01-03","personas":2}' $B/huesped/reservas)" 'ya paso'
chk "resenas pendientes" "$(curl -s -b /tmp/ana.txt $B/resenas/pendientes)" '\['
chk "conversacion nueva" "$(curl -s -b /tmp/ana.txt -H "$J" -d '{"asunto":"Ingreso anticipado","texto":"Llego a las 11"}' $B/conversaciones)" '"ABIERTA"'
chk "tablero recep" "$(curl -s -b /tmp/rec.txt $B/recepcion/tablero)" '"habitaciones"'
chk "huespedes" "$(curl -s -b /tmp/rec.txt "$B/recepcion/huespedes?q=ana")" 'Quispe'
chk "incidencia nueva" "$(curl -s -b /tmp/rec.txt -F id_habitacion=5 -F categoria=PLOMERIA -F gravedad=MEDIA -F 'titulo=Grifo gotea' $B/incidencias)" '"id_incidencia"'
chk "incidencias" "$(curl -s -b /tmp/rec.txt "$B/incidencias?estado=activas")" '"categoria"'
chk "admin resumen" "$(curl -s -b /tmp/adm.txt $B/admin/resumen)" '"ocupacion_hoy"'
chk "admin clientes" "$(curl -s -b /tmp/adm.txt $B/admin/clientes)" '"por_tipo"'
chk "admin config" "$(curl -s -b /tmp/adm.txt $B/admin/config)" '"tipos_mantenimiento"'
chk "crear habitacion" "$(curl -s -b /tmp/adm.txt -H "$J" -d '{"numero":"'$NH'","piso":4,"id_tipo":4}' $B/admin/habitaciones)" '"id_habitacion"'
chk "habitacion duplicada" "$(curl -s -b /tmp/adm.txt -H "$J" -d '{"numero":"'$NH'","piso":4,"id_tipo":4}' $B/admin/habitaciones)" 'Ya existe'
chk "usuarios" "$(curl -s -b /tmp/adm.txt "$B/admin/usuarios?estado=BLOQUEADA")" '\['
chk "mantenimientos" "$(curl -s -b /tmp/adm.txt $B/admin/mantenimientos)" '"situacion"'
for i in 1 2 3 4 5; do L=$(login /tmp/x.txt pedro.condori@gmail.com malo); done
chk "bloqueo a los 5" "$L" 'bloqueada'
PID=$(curl -s -b /tmp/adm.txt "$B/admin/usuarios?estado=BLOQUEADA" | sed -E 's/.*"id_usuario":([0-9]+).*/\1/' | head -c 5)
chk "desbloquear" "$(curl -s -b /tmp/adm.txt -X POST $B/admin/usuarios/$PID/desbloquear)" '"ok":true'
chk "reloj pruebas" "$(curl -s -b /tmp/adm.txt -X PUT -H "$J" -d '{"valor":"2026-11-20T15:00"}' $B/admin/reloj)" '15:00'
chk "reloj off" "$(curl -s -b /tmp/adm.txt -X PUT -H "$J" -d '{"valor":null}' $B/admin/reloj)" 'null'
echo "== $ok OK, $mal FALLA"
