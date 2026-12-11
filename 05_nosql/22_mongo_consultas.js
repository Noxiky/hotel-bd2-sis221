// Fase 4 · 22_mongo_consultas.js
// CRUD y consultas de negocio sobre hotel_nosql, con la notacion de clase.
// Correr despues de 21_mongo_colecciones.js y de sembrar datos (npm run sembrar en 06_app).
// Compass: >_ MONGOSH -> pegar por bloques [Q1]..[Q13].

use hotel_nosql


// [Q1] insertar: una reseña con documento anidado (aspectos), array (etiquetas) y array de subdocumentos (respuestas)
db.resenas.insertOne({
  id_reserva: 999001,
  id_huesped: 4,
  nombre_huesped: "Ana Quispe Rojas",
  id_habitacion: 3,
  numero_habitacion: "103",
  tipo_habitacion: "DOBLE",
  estancia: { llegada: ISODate("2026-11-01T14:00:00Z"), salida: ISODate("2026-11-03T12:00:00Z") },
  calificacion: 3,
  comentario: "Comoda, pero se escucha la calle de noche",
  aspectos: { limpieza: 5, atencion: 4, comodidad: 4, silencio: 2, desayuno: 4 },
  etiquetas: ["ruido", "limpieza"],
  fotos: [],
  respuestas: [],
  visible: true,
  fecha: new Date()
})


// [Q2] consultar: filtros, comparacion y proyeccion
db.resenas.find({ calificacion: { $lte: 2 } }, { nombre_huesped: 1, numero_habitacion: 1, comentario: 1, _id: 0 })
db.resenas.find({ tipo_habitacion: "SUITE", calificacion: 5 }).sort({ fecha: -1 }).limit(5)
db.resenas.countDocuments({ visible: true })


// [Q3] arrays: contiene, contiene todos, sin respuesta del hotel
db.resenas.countDocuments({ etiquetas: "ruido" })
db.resenas.find({ etiquetas: { $all: ["ruido", "espera"] } }, { numero_habitacion: 1, etiquetas: 1, _id: 0 })
db.resenas.find({ calificacion: { $lte: 3 }, "respuestas.0": { $exists: false } }, { nombre_huesped: 1, calificacion: 1, _id: 0 })


// [Q4] documentos anidados: notacion de punto entre comillas
db.resenas.find({ "aspectos.silencio": { $lte: 2 } }, { numero_habitacion: 1, "aspectos.silencio": 1, _id: 0 })


// [Q5] actualizar: $push agrega la respuesta de recepcion dentro de la reseña (embedding)
db.resenas.updateOne(
  { id_reserva: 999001 },
  { $push: { respuestas: { id_usuario: 2, nombre: "Luis Choque Flores", rol: "RECEPCIONISTA", texto: "Gracias, revisamos la ventana de la 103.", fecha: new Date() } } }
)
db.resenas.updateOne({ id_reserva: 999001 }, { $set: { visible: false } })
db.resenas.findOne({ id_reserva: 999001 }, { respuestas: 1, visible: 1 })


// [Q6] eliminar
db.resenas.deleteOne({ id_reserva: 999001 })


// [Q7] group by: calificacion promedio por tipo de habitacion
db.resenas.aggregate([
  { $group: { _id: "$tipo_habitacion", promedio: { $avg: "$calificacion" }, cantidad: { $sum: 1 } } },
  { $sort: { promedio: -1 } }
])


// [Q8] aspecto mas debil: el documento anidado se convierte en array y se agrupa
db.resenas.aggregate([
  { $project: { a: { $objectToArray: "$aspectos" } } },
  { $unwind: "$a" },
  { $group: { _id: "$a.k", promedio: { $avg: "$a.v" } } },
  { $sort: { promedio: 1 } }
])


// [Q9] silencio por habitacion: que habitacion concentra las quejas de ruido
db.resenas.aggregate([
  { $match: { "aspectos.silencio": { $exists: true } } },
  { $group: { _id: "$numero_habitacion", silencio: { $avg: "$aspectos.silencio" }, resenas: { $sum: 1 } } },
  { $sort: { silencio: 1 } },
  { $limit: 3 }
])


// [Q10] etiquetas mas usadas y su nota promedio
db.resenas.aggregate([
  { $unwind: "$etiquetas" },
  { $group: { _id: "$etiquetas", veces: { $sum: 1 }, nota: { $avg: "$calificacion" } } },
  { $sort: { veces: -1 } },
  { $limit: 8 }
])


// [Q11] demanda sin atender: busquedas por mes y cuantas no encontraron habitacion libre
db.eventos.aggregate([
  { $match: { tipo: "BUSQUEDA" } },
  { $group: {
      _id: { $dateToString: { format: "%Y-%m", date: "$fecha" } },
      busquedas: { $sum: 1 },
      sin_cupo: { $sum: { $cond: [{ $eq: ["$datos.resultados", 0] }, 1, 0] } }
  } },
  { $sort: { _id: 1 } }
])
db.eventos.aggregate([
  { $match: { tipo: "BUSQUEDA" } },
  { $unwind: "$datos.tipos_sin_cupo" },
  { $group: { _id: "$datos.tipos_sin_cupo", veces: { $sum: 1 } } },
  { $sort: { veces: -1 } }
])


// [Q12] $lookup (referencing): incidencias de cada habitacion junto a sus reseñas con queja de ruido
db.incidencias.aggregate([
  { $match: { categoria: "RUIDO" } },
  { $lookup: { from: "resenas", localField: "id_habitacion", foreignField: "id_habitacion", as: "resenas_hab" } },
  { $project: {
      _id: 0, id_incidencia: 1, numero_habitacion: 1, titulo: 1, estado: 1,
      resenas_con_ruido: { $size: { $filter: { input: "$resenas_hab", cond: { $in: ["ruido", "$$this.etiquetas"] } } } }
  } }
])


// [Q13] conversaciones: mensajes embebidos; hilos abiertos con mensajes sin leer en recepcion
db.conversaciones.find({ estado: "ABIERTA", "no_leidos.recepcion": { $gt: 0 } }, { nombre_huesped: 1, asunto: 1, _id: 0 })
db.conversaciones.aggregate([
  { $group: { _id: "$asunto", hilos: { $sum: 1 }, mensajes: { $sum: { $size: "$mensajes" } } } },
  { $sort: { hilos: -1 } }
])
