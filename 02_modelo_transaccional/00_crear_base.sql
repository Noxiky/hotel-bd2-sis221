-- ejecutar conectado a la base postgres

drop database if exists hotel_db;

create database hotel_db
    encoding 'UTF8'
    template template0;
