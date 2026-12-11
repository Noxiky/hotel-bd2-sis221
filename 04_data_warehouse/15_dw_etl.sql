-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - orquestacion del ETL completo
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 14_dw_oro.sql

-- Un solo call ejecuta bronce -> plata -> dimensiones -> hechos y deja todo en dw.log_etl.
--
-- Carga atomica: los cuatro pasos van dentro de un bloque begin ... exception. Si cualquiera
-- falla, PostgreSQL deshace el bloque completo y el DW queda exactamente como estaba antes
-- (nunca a medias, por ejemplo con bronce nuevo y oro viejo). Recien despues, fuera del
-- bloque, se guarda el error en el log.
-- Por eso el procedimiento NO vuelve a lanzar el error con raise: si lo hiciera, la
-- transaccion entera se revertiria y con ella la fila de error del log.

create or replace procedure dw.etl_ejecutar_todo()
language plpgsql
as $$
declare
    v_inicio timestamp := clock_timestamp();
    v_fin timestamp;
    v_paso varchar(100);
    v_error text;
    v_detalle text;
    v_filas integer;
begin
    raise notice 'INICIANDO ETL COMPLETO - HOTEL';
    raise notice 'Inicio: %', v_inicio;

    begin
        v_paso := 'Carga Bronce';
        raise notice ' Paso 1: %', v_paso;
        call dw.etl_cargar_bronce();

        v_paso := 'Carga Plata';
        raise notice ' Paso 2: %', v_paso;
        call dw.etl_cargar_plata();

        v_paso := 'Carga Dimensiones';
        raise notice ' Paso 3: %', v_paso;
        call dw.etl_cargar_dimensiones();

        v_paso := 'Carga Hechos';
        raise notice ' Paso 4: %', v_paso;
        call dw.etl_cargar_hechos();
    exception
        when others then
            get stacked diagnostics
                v_error = message_text,
                v_detalle = pg_exception_context;

            insert into dw.log_etl (paso, estado, mensaje, inicio)
            values ('ETL Completo', 'ERROR', 'Error en paso: ' || v_paso || ' - ' || v_error, v_inicio);

            raise warning 'ERROR EN ETL';
            raise warning '   Paso: %', v_paso;
            raise warning '   Error: %', v_error;
            raise warning '   Donde: %', split_part(v_detalle, e'\n', 1);
            raise warning '   El data warehouse conserva la ultima carga correcta';
            return;
    end;

    v_fin := clock_timestamp();

    select count(*) + (select count(*) from dw.fact_ocupacion_diaria)
    into v_filas
    from dw.fact_reservas;

    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio, fin)
    values (
        'ETL Completo',
        'OK',
        'ETL ejecutado exitosamente en ' || round(extract(epoch from (v_fin - v_inicio))::numeric, 2) || ' segundos',
        v_filas,
        v_inicio,
        v_fin
    );

    raise notice 'ETL COMPLETO FINALIZADO';
    raise notice '   Inicio: %', v_inicio;
    raise notice '   Fin: %', v_fin;
    raise notice '   Duracion: % segundos', round(extract(epoch from (v_fin - v_inicio))::numeric, 2);

    raise notice 'RESUMEN DE REGISTROS:';
    raise notice '   Bronce reservas: %', (select count(*) from dw.bronce_reserva);
    raise notice '   Plata reservas: %', (select count(*) from dw.plata_reservas);
    raise notice '   Plata huespedes: %', (select count(*) from dw.plata_huespedes);
    raise notice '   Problemas de calidad: %', (select count(*) from dw.errores_calidad);
    raise notice '   Dim tiempo: %', (select count(*) from dw.dim_tiempo);
    raise notice '   Dim huesped: %', (select count(*) from dw.dim_huesped);
    raise notice '   Dim habitacion: %', (select count(*) from dw.dim_habitacion);
    raise notice '   Fact reservas: %', (select count(*) from dw.fact_reservas);
    raise notice '   Fact ocupacion diaria: %', (select count(*) from dw.fact_ocupacion_diaria);
end;
$$;


call dw.etl_ejecutar_todo();

-- log de la ultima ejecucion: un registro por tabla y el resumen final
select
    id_log,
    paso,
    estado,
    mensaje,
    registros_procesados,
    round(extract(epoch from (fin - inicio))::numeric * 1000, 1) as milisegundos
from dw.log_etl
where inicio >= (select max(inicio) from dw.log_etl where paso = 'ETL Completo')
order by id_log;

select 'bronce_reserva' as tabla, count(*) as registros from dw.bronce_reserva
union all select 'plata_reservas', count(*) from dw.plata_reservas
union all select 'plata_huespedes', count(*) from dw.plata_huespedes
union all select 'errores_calidad', count(*) from dw.errores_calidad
union all select 'dim_tiempo', count(*) from dw.dim_tiempo
union all select 'dim_huesped', count(*) from dw.dim_huesped
union all select 'dim_habitacion', count(*) from dw.dim_habitacion
union all select 'dim_tipo_habitacion', count(*) from dw.dim_tipo_habitacion
union all select 'dim_estado_reserva', count(*) from dw.dim_estado_reserva
union all select 'fact_reservas', count(*) from dw.fact_reservas
union all select 'fact_ocupacion_diaria', count(*) from dw.fact_ocupacion_diaria;
