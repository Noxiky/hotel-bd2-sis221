// Fase 4 · 21_mongo_colecciones.js
// Crea la base hotel_nosql con sus colecciones, validacion de esquema e indices.
// Compass: >_ MONGOSH -> pegar todo.  Terminal: Get-Content 21_mongo_colecciones.js | mongosh "<cadena Atlas>"
// Las fotos van en GridFS (fotos.files y fotos.chunks); el bucket lo crea la app con la primera foto.

use hotel_nosql

// [C1] resenas: una por estadia finalizada; respuestas del hotel embebidas
db.createCollection("resenas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["id_reserva", "id_huesped", "id_habitacion", "tipo_habitacion", "calificacion", "fecha"],
      properties: {
        id_reserva: { bsonType: "number", description: "reserva.id_reserva en PostgreSQL (estado FINALIZADA)" },
        id_huesped: { bsonType: "number" },
        nombre_huesped: { bsonType: "string" },
        id_habitacion: { bsonType: "number" },
        numero_habitacion: { bsonType: "string" },
        tipo_habitacion: { bsonType: "string", description: "tipo_habitacion.nombre en PostgreSQL" },
        estancia: { bsonType: "object", properties: { llegada: { bsonType: "date" }, salida: { bsonType: "date" } } },
        calificacion: { bsonType: "number", minimum: 1, maximum: 5 },
        comentario: { bsonType: "string", maxLength: 1500 },
        aspectos: {
          bsonType: "object",
          properties: {
            limpieza: { bsonType: "number", minimum: 1, maximum: 5 },
            atencion: { bsonType: "number", minimum: 1, maximum: 5 },
            comodidad: { bsonType: "number", minimum: 1, maximum: 5 },
            silencio: { bsonType: "number", minimum: 1, maximum: 5 },
            desayuno: { bsonType: "number", minimum: 1, maximum: 5 }
          }
        },
        etiquetas: { bsonType: "array", maxItems: 8, items: { bsonType: "string" } },
        fotos: {
          bsonType: "array", maxItems: 4,
          items: { bsonType: "object", required: ["id_archivo"], properties: { id_archivo: { bsonType: "objectId" }, nombre: { bsonType: "string" } } }
        },
        respuestas: {
          bsonType: "array",
          items: { bsonType: "object", required: ["id_usuario", "texto", "fecha"], properties: { rol: { enum: ["RECEPCIONISTA", "ADMINISTRADOR"] }, texto: { bsonType: "string" }, fecha: { bsonType: "date" } } }
        },
        visible: { bsonType: "bool" },
        fecha: { bsonType: "date" }
      }
    }
  }
})

// [C2] conversaciones: hilo huesped <-> recepcion con los mensajes embebidos
db.createCollection("conversaciones", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["id_huesped", "asunto", "estado", "mensajes", "actualizado"],
      properties: {
        id_huesped: { bsonType: "number" },
        nombre_huesped: { bsonType: "string" },
        id_reserva: { bsonType: ["number", "null"] },
        asunto: { bsonType: "string", maxLength: 80 },
        estado: { enum: ["ABIERTA", "CERRADA"] },
        no_leidos: { bsonType: "object", properties: { huesped: { bsonType: "number" }, recepcion: { bsonType: "number" } } },
        mensajes: {
          bsonType: "array", minItems: 1,
          items: {
            bsonType: "object", required: ["autor", "texto", "fecha"],
            properties: {
              autor: { bsonType: "object", required: ["id_usuario", "rol"], properties: { rol: { enum: ["HUESPED", "RECEPCIONISTA", "ADMINISTRADOR"] } } },
              texto: { bsonType: "string", maxLength: 1000 },
              fecha: { bsonType: "date" }
            }
          }
        },
        creado: { bsonType: "date" },
        actualizado: { bsonType: "date" }
      }
    }
  }
})

// [C3] incidencias: detalle del reporte; PostgreSQL guarda id_incidencia, habitacion y mantenimiento
db.createCollection("incidencias", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["id_incidencia", "id_habitacion", "categoria", "gravedad", "titulo", "estado", "reportado_por", "fecha"],
      properties: {
        id_incidencia: { bsonType: "number", description: "incidencia.id_incidencia en PostgreSQL" },
        id_habitacion: { bsonType: "number" },
        numero_habitacion: { bsonType: "string" },
        piso: { bsonType: "number" },
        categoria: { enum: ["PLOMERIA", "ELECTRICIDAD", "CLIMATIZACION", "MOBILIARIO", "CERRADURA", "LIMPIEZA", "RUIDO", "OTRO"] },
        gravedad: { enum: ["BAJA", "MEDIA", "ALTA"] },
        titulo: { bsonType: "string", maxLength: 90 },
        descripcion: { bsonType: "string", maxLength: 1500 },
        estado: { enum: ["ABIERTA", "EN_MANTENIMIENTO", "FUERA_DE_SERVICIO", "RESUELTA"] },
        reportado_por: { bsonType: "object", required: ["id_usuario", "rol"] },
        fotos: { bsonType: "array", maxItems: 4 },
        comentarios: { bsonType: "array" },
        historial: { bsonType: "array" },
        id_mantenimiento: { bsonType: ["number", "null"] },
        fecha: { bsonType: "date" }
      }
    }
  }
})

// [C4] eventos: comportamiento en la app; cada tipo trae datos distintos
db.createCollection("eventos", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["tipo", "fecha"],
      properties: {
        tipo: { enum: ["SESION", "BUSQUEDA", "RESERVA", "RESERVA_FALLIDA", "CANCELACION", "RESENA", "MENSAJE"] },
        id_usuario: { bsonType: ["number", "null"] },
        rol: { bsonType: ["string", "null"] },
        fecha: { bsonType: "date" },
        datos: { bsonType: "object" }
      }
    }
  }
})

// [C5] indices
db.resenas.createIndex({ id_reserva: 1 }, { unique: true })
db.resenas.createIndex({ tipo_habitacion: 1, calificacion: -1 })
db.resenas.createIndex({ etiquetas: 1 })
db.resenas.createIndex({ id_huesped: 1 })
db.resenas.createIndex({ comentario: "text" }, { default_language: "spanish" })

db.conversaciones.createIndex({ id_huesped: 1, actualizado: -1 })
db.conversaciones.createIndex({ estado: 1, actualizado: -1 })

db.incidencias.createIndex({ id_incidencia: 1 }, { unique: true })
db.incidencias.createIndex({ id_habitacion: 1, estado: 1 })

db.eventos.createIndex({ tipo: 1, fecha: -1 })
db.eventos.createIndex({ id_usuario: 1, fecha: -1 })
db.eventos.createIndex({ fecha: 1 }, { expireAfterSeconds: 31536000 })

// [C6] verificacion
db.getCollectionNames()
db.resenas.getIndexes().map(i => i.name)
