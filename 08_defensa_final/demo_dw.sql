-- demo_dw.sql · ejecutar en hotel_dw, seleccionando cada bloque y F5

call dw.etl_ejecutar_todo();

select
	paso,
	estado,
	registros_procesados,
	mensaje
from dw.log_etl
order by id_log desc
limit 12;

select
	(select count(*) from dw.fact_reservas) as reservas,
	(select count(*) from dw.fact_ocupacion_diaria) as noches_habitacion,
	(select count(*) from dw.dim_huesped) as huespedes,
	(select max(id_reserva) from dw.fact_reservas) as ultima_reserva;
