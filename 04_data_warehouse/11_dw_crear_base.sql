-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse
-- ejecutar conectado a la base postgres

-- El DW vive en una base aparte: las consultas de analisis no compiten con la operacion
-- del hotel (hotel_db) y se puede borrar y reconstruir sin tocar el sistema transaccional.

drop database if exists hotel_dw;

create database hotel_dw
    encoding 'UTF8'
    template template0;
