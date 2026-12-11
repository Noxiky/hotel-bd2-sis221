-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: datos historicos del OLTP para alimentar el data warehouse
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar UNA sola vez sobre hotel_db, despues de 07_procedimientos_funciones.sql
-- (08 y 09 se ejecutan antes: este script deja la base al 16/11/2026 y cambia los datos que ellos esperan)

-- Con 6 reservas no se puede analizar nada. Este script simula la operacion del hotel
-- del 1 de mayo al 16 de noviembre de 2026, dia por dia, y TODO pasa por los procedimientos
-- de la fase 2 (sp_reservar, sp_cancelar, sp_registrar_ingreso, ...), asi que los datos
-- respetan las 42 reglas de negocio. El reloj se fija con app.ahora (lo lee fn_ahora()).
-- La semilla es fija (setseed): todos obtenemos exactamente los mismos datos.


-- 1. huespedes nuevos
-- No existe un procedimiento de registro de cuentas, por eso van con insert directo.
-- Algunos llevan a proposito defectos reales de captura (espacios, mayusculas, telefonos con
-- formato distinto o vacios) y hay una persona con dos cuentas (ids 10 y 24, mismo documento
-- escrito distinto): la capa plata del DW tiene que limpiarlos y unificarlos.

do $$
begin
    if (select count(*) from usuario) > 7 then
        raise exception 'los datos historicos ya fueron cargados; para repetir, recrear hotel_db con 00, 01, 02 y 07';
    end if;
end;
$$;

-- el script 02 dejo a los 7 usuarios iniciales con la fecha del dia en que se ejecuto
update usuario
set fecha_registro = timestamp '2026-04-01 09:00' + make_interval(days => id_usuario)
where id_usuario <= 7;

insert into usuario (id_rol, nombres, apellidos, documento, correo, telefono, contrasena_hash, fecha_registro) values
(1, 'Jorge', 'Mamani Condori', '3456712', 'jorge.mamani@gmail.com', '70111222', crypt('Huesped2026!', gen_salt('bf')), '2026-04-20 10:15'),
(1, 'Lucia', 'Fernandez Soliz', '4567123', 'lucia.fernandez@gmail.com', '70222333', crypt('Huesped2026!', gen_salt('bf')), '2026-04-22 16:40'),
(1, ' carlos ', 'MENDOZA ALIAGA', '6677889', 'carlos.mendoza@gmail.com', '+591 70333444', crypt('Huesped2026!', gen_salt('bf')), '2026-04-25 09:05'),
(1, 'Sofia', 'Gutierrez Luna', '5678234', 'sofia.gutierrez@outlook.com', null, crypt('Huesped2026!', gen_salt('bf')), '2026-04-28 20:30'),
(1, 'Miguel', 'Flores Tarqui', '6789345', 'miguel.flores@gmail.com', '70555666', crypt('Huesped2026!', gen_salt('bf')), '2026-05-02 11:00'),
(1, 'Valeria', 'Rojas Camacho', '7890456', 'valeria.rojas@yahoo.com', '7066-6777', crypt('Huesped2026!', gen_salt('bf')), '2026-05-06 18:20'),
(1, 'Andres', 'Villca Apaza', '8901567', 'andres.villca@gmail.com', '70777888', crypt('Huesped2026!', gen_salt('bf')), '2026-05-11 08:45'),
(1, 'Paola', 'Salazar Ortiz', '9012678', 'paola.salazar@gmail.com', '70888999', crypt('Huesped2026!', gen_salt('bf')), '2026-05-15 13:10'),
(1, 'Fernando', 'Quisbert Nina', '2345789', 'fernando.quisbert@hotmail.com', '', crypt('Huesped2026!', gen_salt('bf')), '2026-05-19 19:55'),
(1, 'Gabriela', 'Arce Mendez', '3456890', 'gabriela.arce@gmail.com', '71000111', crypt('Huesped2026!', gen_salt('bf')), '2026-05-24 10:30'),
(1, 'RICARDO', 'LOPEZ   VEGA', '4567901', 'ricardo.lopez@gmail.com', '71111222', crypt('Huesped2026!', gen_salt('bf')), '2026-05-29 15:00'),
(1, 'Camila', 'Zeballos Prado', '5679012', 'camila.zeballos@outlook.com', '71222333', crypt('Huesped2026!', gen_salt('bf')), '2026-06-03 12:25'),
(1, 'Hugo', 'Ticona Yujra', '6780123', 'hugo.ticona@gmail.com', null, crypt('Huesped2026!', gen_salt('bf')), '2026-06-09 09:40'),
(1, 'Daniela', 'Montano Rivera', '7891234', 'daniela.montano@gmail.com', '71444555', crypt('Huesped2026!', gen_salt('bf')), '2026-06-14 17:15'),
(1, 'Oscar', 'Calle Huanca', '8902345', 'oscar.calle@yahoo.com', '71555666', crypt('Huesped2026!', gen_salt('bf')), '2026-06-20 21:05'),
(1, 'Natalia', 'Vera Pinto', '9013456', 'natalia.vera@gmail.com', '71666777', crypt('Huesped2026!', gen_salt('bf')), '2026-06-27 14:50'),
(1, 'carlos', 'mendoza aliaga', '6677889 LP', 'cmendoza.aliaga@hotmail.com', '70333444', crypt('Huesped2026!', gen_salt('bf')), '2026-07-15 22:10'),
(1, 'Elena', 'Castro Ibanez', '1235680', 'elena.castro@gmail.com', '71888999', crypt('Huesped2026!', gen_salt('bf')), '2026-07-05 10:00'),
(1, 'Raul', 'Paredes Soto', '2346791', 'raul.paredes@gmail.com', '72000111', crypt('Huesped2026!', gen_salt('bf')), '2026-07-19 16:35'),
(1, 'Monica', 'Aguilar Cruz', '3457802', 'monica.aguilar@outlook.com', '72111222', crypt('Huesped2026!', gen_salt('bf')), '2026-08-02 11:45'),
(1, 'Ivan', 'Cespedes Mora', '4568913', 'ivan.cespedes@gmail.com', '(2) 2441234', crypt('Huesped2026!', gen_salt('bf')), '2026-08-16 08:20'),
(1, 'Patricia', 'Limachi Coro', '5679024', 'patricia.limachi@gmail.com', '72333444', crypt('Huesped2026!', gen_salt('bf')), '2026-09-04 19:30'),
(1, 'Sergio', 'Alarcon Rada', '6780135', 'sergio.alarcon@hotmail.com', '72444555', crypt('Huesped2026!', gen_salt('bf')), '2026-09-21 13:55'),
(1, 'Claudia', 'Nunez Siles', '7891246', 'claudia.nunez@gmail.com', '72555666', crypt('Huesped2026!', gen_salt('bf')), '2026-10-07 10:10'),
(1, 'Marcelo', 'Pacheco Duran', '8902357', 'marcelo.pacheco@gmail.com', '72666777', crypt('Huesped2026!', gen_salt('bf')), '2026-10-19 18:00'),
(1, 'Veronica', 'Choque Alanoca', '9013468', 'veronica.choque@gmail.com', '72777888', crypt('Huesped2026!', gen_salt('bf')), '2026-11-03 09:25');

-- RN-08: una billetera por huesped
insert into billetera (id_usuario, fecha_creacion)
select
    id_usuario,
    fecha_registro
from usuario
where id_rol = 1
and id_usuario > 7;


-- 2. simulacion de la operacion
do $$
declare
    c_inicio constant date := date '2026-05-01';
    c_fin constant date := date '2026-11-16';
    v_dia date;
    v_base integer;
    v_n integer;
    v_i integer;
    v_huespedes integer;
    v_huesped integer;
    v_tipo integer;
    v_anticipacion integer;
    v_noches integer;
    v_llegada date;
    v_salida date;
    v_capacidad integer;
    v_personas integer;
    v_recep integer;
    v_registra integer;
    v_propia boolean;
    v_total numeric;
    v_saldo numeric;
    v_monto numeric;
    v_extra numeric;
    v_reserva integer;
    v_numero varchar;
    v_cantidad integer;
    v_prob_cancela numeric;
    v_azar double precision;
    v_azar2 double precision;
    v_accion varchar;
    v_fecha_accion date;
    v_habitacion integer;
    v_tipo_mant integer;
    v_fin_mant date;
    v_mantenimiento integer;
    v_rechazadas integer := 0;
    r record;
begin
    perform setseed(0.2026);
    -- sp_marcar_no_presentadas avisa con un notice cada dia: se silencian mientras dura la simulacion
    perform set_config('client_min_messages', 'warning', true);

    -- lo que decide el "destino" de cada reserva al crearla: cancelar, cancelar por el hotel o no presentarse
    create temp table tmp_plan (
        id_reserva integer primary key,
        accion varchar(15) not null,
        fecha date
    ) on commit drop;

    -- 2.1 poner al dia la foto del script 02 (quedo congelada el 2 de noviembre)
    -- Se hace primero porque las habitaciones 104, 201 y 204 estan en limpieza, ocupada y en
    -- mantenimiento, y con esos estados no se podria registrar ningun ingreso historico en ellas.
    perform set_config('app.ahora', '2026-11-02 16:00', true);
    call sp_terminar_limpieza(4, 3);                         -- 104 vuelve a DISPONIBLE

    perform set_config('app.ahora', '2026-11-05 11:30', true);
    call sp_registrar_salida(1, 2);                          -- sale Ana de la 201
    perform set_config('app.ahora', '2026-11-05 12:30', true);
    call sp_terminar_limpieza(5, 2);

    perform set_config('app.ahora', '2026-11-06 18:00', true);
    call sp_finalizar_mantenimiento(4, 1);                   -- termina la plomeria de la 204

    perform set_config('app.ahora', '2026-11-08 23:59', true);
    call sp_marcar_no_presentadas(date '2026-11-08', v_cantidad);   -- la reserva 6 (Pedro, 202) no se presento

    perform set_config('app.ahora', '2026-11-10 15:10', true);
    call sp_registrar_ingreso(3, 2, '9012367', v_numero);    -- ingresa Maria a la suite 301
    perform set_config('app.ahora', '2026-11-13 11:20', true);
    call sp_registrar_salida(3, 3);
    perform set_config('app.ahora', '2026-11-13 12:30', true);
    call sp_terminar_limpieza(9, 3);

    -- 2.2 historia dia por dia
    for v_dia in select generate_series(c_inicio, c_fin, interval '1 day')::date
    loop
        v_recep := 2 + (extract(doy from v_dia)::integer % 2);   -- Luis y Carla se turnan

        -- 08:00 temporada alta de invierno (julio y agosto): suben las tarifas
        if v_dia = date '2026-07-01' then
            update tipo_habitacion
            set tarifa_noche = case nombre when 'SIMPLE' then 200 when 'DOBLE' then 290 when 'MATRIMONIAL' then 330 else 620 end;
        elsif v_dia = date '2026-09-01' then
            update tipo_habitacion
            set tarifa_noche = case nombre when 'SIMPLE' then 180 when 'DOBLE' then 260 when 'MATRIMONIAL' then 300 else 550 end;
        end if;

        -- 08:00 mantenimiento ocasional que empieza hoy
        v_azar := random();
        v_habitacion := 1 + floor(random() * 10)::integer;
        v_tipo_mant := 1 + floor(random() * 5)::integer;
        v_extra := floor(random() * 2);
        if v_azar < 0.12 then
            select v_dia + duracion_estimada_dias - 1 + v_extra::integer
            into v_fin_mant
            from tipo_mantenimiento
            where id_tipo_mantenimiento = v_tipo_mant;

            perform set_config('app.ahora', v_dia || ' 08:00', true);
            begin
                v_mantenimiento := null;
                call sp_programar_mantenimiento(v_habitacion, v_tipo_mant, v_dia, v_fin_mant, 1, 'Mantenimiento preventivo', v_mantenimiento);

                -- el procedimiento solo mira reservas activas; aqui tambien se respetan las estancias ya cerradas
                if exists (
                    select 1
                    from reserva x
                    where x.id_habitacion = v_habitacion
                    and x.estado = 'FINALIZADA'
                    and daterange(x.fecha_llegada, x.fecha_salida) && daterange(v_dia, v_fin_mant, '[]')
                ) then
                    raise exception 'la habitacion ya tuvo una estancia en esas fechas' using errcode = 'HT005';
                end if;
            exception
                -- habitacion ocupada, reservas que se cruzan o mismo tipo de mantenimiento superpuesto: no se programa
                when sqlstate 'HT003' or sqlstate 'HT005' or exclusion_violation then
                    null;
            end;
        end if;

        -- 10:00 reservas nuevas (mas demanda en julio y agosto)
        v_base := case extract(month from v_dia)::integer
            when 5 then 3 when 6 then 3 when 7 then 6 when 8 then 6 else 4
        end;
        v_n := floor(random() * (v_base + 1))::integer;

        select count(*)
        into v_huespedes
        from usuario
        where id_rol = 1
        and estado = 'ACTIVA'
        and fecha_registro::date <= v_dia;

        for v_i in 1..v_n
        loop
            -- huesped: los mas antiguos reservan mas seguido (clientes frecuentes)
            select id_usuario
            into v_huesped
            from usuario
            where id_rol = 1
            and estado = 'ACTIVA'
            and fecha_registro::date <= v_dia
            order by id_usuario
            offset floor(power(random(), 1.25) * v_huespedes)::integer
            limit 1;

            v_azar := random();
            v_tipo := case when v_azar < 0.30 then 1 when v_azar < 0.58 then 2 when v_azar < 0.83 then 3 else 4 end;

            v_anticipacion := floor(power(random(), 2) * 29)::integer;      -- 0 a 28 dias, casi siempre pocos
            v_llegada := v_dia + v_anticipacion;
            if random() < 0.30 then                                         -- parte de la demanda busca el fin de semana
                v_llegada := v_llegada + ((5 - extract(dow from v_llegada)::integer + 7) % 7);
            end if;
            v_anticipacion := v_llegada - v_dia;
            v_noches := 1 + floor(power(random(), 1.8) * 6)::integer;       -- 1 a 6 noches
            v_salida := v_llegada + v_noches;

            select capacidad
            into v_capacidad
            from tipo_habitacion
            where id_tipo = v_tipo;
            v_personas := 1 + floor(random() * v_capacidad)::integer;

            -- canal: 60 % reserva el propio huesped, 40 % lo registra recepcion
            v_propia := random() < 0.60;
            v_registra := case when v_propia then v_huesped else v_recep end;

            -- destino de la reserva: a mayor anticipacion, mas cancelaciones; quien reserva solo falta mas
            v_prob_cancela := least(0.30, 0.08 + 0.01 * v_anticipacion);
            v_azar := random();
            v_azar2 := random();
            v_extra := floor(random() * 3) * 100;
            v_accion := null;
            v_fecha_accion := null;
            if v_azar < v_prob_cancela then
                v_accion := 'CANCELAR';
                v_fecha_accion := v_dia + floor(v_azar2 * (v_anticipacion + 1))::integer;
            elsif v_azar < v_prob_cancela + 0.02 and v_anticipacion >= 1 then
                v_accion := 'CANCELAR_HOTEL';
                v_fecha_accion := v_dia + floor(v_azar2 * v_anticipacion)::integer;
            elsif v_azar < v_prob_cancela + 0.02 + (case when v_propia then 0.07 else 0.03 end) then
                v_accion := 'NO_SHOW';
            end if;

            perform set_config('app.ahora', v_dia || ' 10:' || lpad((v_i * 7)::text, 2, '0'), true);
            begin
                -- RN-09: si no alcanza el saldo, primero recarga en recepcion
                v_total := fn_calcular_total(v_tipo, v_llegada, v_salida);
                v_saldo := fn_saldo(v_huesped);
                if v_saldo < v_total then
                    v_monto := ceil((v_total - v_saldo) / 100.0) * 100 + v_extra;
                    call sp_recargar_billetera(v_huesped, v_monto, v_recep, v_saldo);
                end if;

                v_reserva := null;
                call sp_reservar(v_huesped, v_tipo, v_llegada, v_salida, v_personas, v_registra, v_reserva);

                -- sp_reservar solo mira reservas activas; como la foto de noviembre ya esta cerrada,
                -- aqui se evita ademas vender una noche en la que la habitacion ya tuvo una estancia
                if exists (
                    select 1
                    from reserva n
                    join reserva x on x.id_habitacion = n.id_habitacion
                        and x.id_reserva <> n.id_reserva
                        and x.estado = 'FINALIZADA'
                        and daterange(x.fecha_llegada, x.fecha_salida) && daterange(n.fecha_llegada, n.fecha_salida)
                    where n.id_reserva = v_reserva
                ) then
                    raise exception 'la habitacion ya tuvo una estancia en esas fechas' using errcode = 'HT002';
                end if;

                if v_accion is not null then
                    insert into tmp_plan (id_reserva, accion, fecha)
                    values (v_reserva, v_accion, v_fecha_accion);
                end if;
            exception
                -- HT002: no hay habitacion libre de ese tipo; la venta se pierde (y la recarga se deshace)
                when sqlstate 'HT002' then
                    v_rechazadas := v_rechazadas + 1;
            end;
        end loop;

        -- 08:00 a 11:50 salidas del dia y limpieza (RN-26, RN-27)
        for r in
            select
                id_reserva,
                id_habitacion
            from reserva
            where estado = 'EN_CURSO'
            and fecha_salida = v_dia
            order by id_reserva
        loop
            v_i := floor(random() * 200)::integer;
            perform set_config('app.ahora', (v_dia + time '08:00' + make_interval(mins => v_i))::text, true);
            call sp_registrar_salida(r.id_reserva, v_recep);
            perform set_config('app.ahora', (v_dia + time '08:40' + make_interval(mins => v_i))::text, true);
            call sp_terminar_limpieza(r.id_habitacion, v_recep);
        end loop;

        -- 13:00 cancelaciones planificadas para hoy (RN-32, RN-35, RN-36)
        perform set_config('app.ahora', v_dia || ' 13:00', true);
        for r in
            select
                p.id_reserva,
                p.accion,
                x.id_huesped
            from tmp_plan p
            join reserva x on x.id_reserva = p.id_reserva
            where p.fecha = v_dia
            and p.accion in ('CANCELAR', 'CANCELAR_HOTEL')
            and x.estado = 'CONFIRMADA'
            order by p.id_reserva
        loop
            v_monto := null;
            if r.accion = 'CANCELAR' then
                call sp_cancelar(r.id_reserva, r.id_huesped, false, v_monto);
            else
                call sp_cancelar(r.id_reserva, 1, true, v_monto);
            end if;
        end loop;

        -- 13:30 retiro ocasional de saldo en efectivo (RN-13)
        if random() < 0.15 then
            select
                b.id_usuario,
                floor(b.saldo / 100) * 100
            into v_huesped, v_monto
            from billetera b
            join usuario u on u.id_usuario = b.id_usuario
            where b.saldo >= 200
            and u.estado = 'ACTIVA'
            order by b.saldo desc, b.id_usuario
            limit 1;

            if found then
                perform set_config('app.ahora', v_dia || ' 13:30', true);
                call sp_retirar_efectivo(v_huesped, v_monto, v_recep, v_saldo);
            end if;
        end if;

        -- 13:45 mantenimientos que terminan hoy
        perform set_config('app.ahora', v_dia || ' 13:45', true);
        for r in
            select m.id_mantenimiento
            from mantenimiento m
            join habitacion h on h.id_habitacion = m.id_habitacion
            where m.fecha_fin = v_dia
            and h.estado = 'MANTENIMIENTO'
            order by m.id_mantenimiento
        loop
            call sp_finalizar_mantenimiento(r.id_mantenimiento, 1);
        end loop;

        -- 14:05 a 15:30 ingresos del dia, salvo quienes no se van a presentar (RN-16, RN-23, RN-24)
        for r in
            select
                x.id_reserva,
                u.documento
            from reserva x
            join usuario u on u.id_usuario = x.id_huesped
            where x.estado = 'CONFIRMADA'
            and x.fecha_llegada = v_dia
            and not exists (
                select 1
                from tmp_plan p
                where p.id_reserva = x.id_reserva
                and p.accion = 'NO_SHOW'
            )
            order by x.id_reserva
        loop
            v_i := floor(random() * 86)::integer;
            perform set_config('app.ahora', (v_dia + time '14:05' + make_interval(mins => v_i))::text, true);
            begin
                call sp_registrar_ingreso(r.id_reserva, v_recep, r.documento, v_numero);
            exception
                -- RN-25: sin habitacion disponible para reasignar; queda confirmada y cierra como no presentada
                when sqlstate 'HT002' then
                    null;
            end;
        end loop;

        -- 23:59 cierre del dia: las confirmadas que no ingresaron pasan a NO_PRESENTADA (RN-33)
        perform set_config('app.ahora', v_dia || ' 23:59', true);
        call sp_marcar_no_presentadas(v_dia, v_cantidad);
    end loop;

    perform set_config('app.ahora', '', true);
    perform set_config('client_min_messages', 'notice', true);
    raise notice 'simulacion terminada: % reservas en total, % solicitudes rechazadas por falta de habitacion (HT002)',
        (select count(*) from reserva), v_rechazadas;
end;
$$;


-- 3. verificacion

select
    estado,
    count(*) as reservas,
    sum(total) as total_bs
from reserva
group by estado
order by reservas desc;

select
    to_char(fecha_llegada, 'YYYY-MM') as mes_llegada,
    count(*) as reservas,
    sum(fecha_salida - fecha_llegada) as noches
from reserva
group by to_char(fecha_llegada, 'YYYY-MM')
order by mes_llegada;

-- debe dar cuadra = true en todas las billeteras (0 filas con false)
select *
from fn_conciliar_billetera()
where not cuadra;

-- ninguna habitacion con dos estancias la misma noche (0 filas)
select
    a.id_habitacion,
    a.id_reserva,
    b.id_reserva as id_reserva_cruzada
from reserva a
join reserva b on b.id_habitacion = a.id_habitacion
    and b.id_reserva > a.id_reserva
    and daterange(b.fecha_llegada, b.fecha_salida) && daterange(a.fecha_llegada, a.fecha_salida)
where a.estado in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA')
and b.estado in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA');

select 'usuario' as tabla, count(*) as registros from usuario
union all select 'billetera', count(*) from billetera
union all select 'movimiento_billetera', count(*) from movimiento_billetera
union all select 'reserva', count(*) from reserva
union all select 'estancia', count(*) from estancia
union all select 'historial_estado_habitacion', count(*) from historial_estado_habitacion
union all select 'mantenimiento', count(*) from mantenimiento;
