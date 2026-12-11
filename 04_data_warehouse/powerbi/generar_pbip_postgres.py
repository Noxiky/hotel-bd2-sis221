# Genera un proyecto Power BI (.pbip) conectado a PostgreSQL (hotel_dw) a partir del reporte
# PBIR que ya viene dentro de hotel_dw.pbix. El modelo semantico se escribe en TMDL.
import json, os, shutil, sys, uuid, zipfile

BASE = os.path.dirname(os.path.abspath(__file__))
PBIX = os.path.join(BASE, 'hotel_dw.pbix')
SERVIDOR = sys.argv[1] if len(sys.argv) > 1 else 'localhost'
BASEDATOS = 'hotel_dw'
NOMBRE = 'hotel'
OUT = os.path.join(BASE, 'pbip')

def gid():
    return str(uuid.uuid4())

TABLAS = {
    'dim_tiempo': [('id_dim_tiempo', 'int64'), ('fecha', 'dateTime'), ('anio', 'int64'), ('trimestre', 'int64'), ('mes', 'int64'),
                   ('nombre_mes', 'string'), ('anio_mes', 'string'), ('dia', 'int64'), ('dia_semana', 'int64'),
                   ('nombre_dia', 'string'), ('es_fin_de_semana', 'boolean'), ('temporada', 'string')],
    'dim_huesped': [('id_dim_huesped', 'int64'), ('id_huesped', 'int64'), ('nombre_completo', 'string'), ('documento', 'string'),
                    ('correo', 'string'), ('dominio_correo', 'string'), ('telefono', 'string'), ('estado_cuenta', 'string'),
                    ('fecha_registro', 'dateTime'), ('estancias', 'int64'), ('segmento', 'string')],
    'dim_habitacion': [('id_dim_habitacion', 'int64'), ('id_habitacion', 'int64'), ('numero', 'string'), ('piso', 'int64'),
                       ('id_tipo', 'int64'), ('tipo', 'string'), ('capacidad', 'int64')],
    'dim_tipo_habitacion': [('id_dim_tipo', 'int64'), ('id_tipo', 'int64'), ('nombre', 'string'), ('capacidad', 'int64'),
                            ('tarifa_noche', 'double'), ('categoria_precio', 'string')],
    'dim_estado_reserva': [('id_dim_estado', 'int64'), ('estado', 'string'), ('descripcion', 'string'), ('grupo', 'string')],
    'fact_reservas': [('id_fact_reserva', 'int64'), ('id_dim_tiempo', 'int64'), ('id_dim_tiempo_reserva', 'int64'),
                      ('id_dim_huesped', 'int64'), ('id_dim_habitacion', 'int64'), ('id_dim_tipo', 'int64'), ('id_dim_estado', 'int64'),
                      ('id_reserva', 'int64'), ('canal', 'string'), ('noches', 'int64'), ('cantidad_personas', 'int64'),
                      ('dias_anticipacion', 'int64'), ('tarifa_aplicada', 'double'), ('total', 'double'), ('monto_pagado', 'double'),
                      ('monto_reembolsado', 'double'), ('ingreso_neto', 'double'), ('noches_ocupadas', 'int64'),
                      ('es_cancelada', 'int64'), ('es_no_presentada', 'int64'), ('fecha_carga', 'dateTime')],
    'fact_ocupacion_diaria': [('id_fact_ocupacion', 'int64'), ('id_dim_tiempo', 'int64'), ('id_dim_habitacion', 'int64'),
                              ('id_dim_tipo', 'int64'), ('id_reserva', 'int64'), ('estado_dia', 'string'),
                              ('noche_disponible', 'int64'), ('noche_ocupada', 'int64'), ('noche_mantenimiento', 'int64'),
                              ('ingreso_noche', 'double'), ('fecha_carga', 'dateTime')],
}
ORDEN = {('dim_tiempo', 'nombre_mes'): 'mes', ('dim_tiempo', 'nombre_dia'): 'dia_semana'}
FORMATOS = {'dateTime': 'Short Date', 'double': '#,0.00', 'int64': '0'}

MEDIDAS = [
    ('Reservas', 'COUNTROWS(fact_reservas)', '#,0'),
    ('Monto Reservado', 'SUM(fact_reservas[total])', '#,0.00'),
    ('Monto Reembolsado', 'SUM(fact_reservas[monto_reembolsado])', '#,0.00'),
    ('Ingreso Neto', 'SUM(fact_reservas[ingreso_neto])', '#,0.00'),
    ('Ticket Promedio', 'DIVIDE([Ingreso Neto], [Reservas])', '#,0.00'),
    ('Tasa de Cancelacion', 'DIVIDE(SUM(fact_reservas[es_cancelada]), [Reservas])', '0.0%'),
    ('Tasa de No Presentacion', 'DIVIDE(SUM(fact_reservas[es_no_presentada]), [Reservas])', '0.0%'),
    ('Noches Ocupadas', 'SUM(fact_ocupacion_diaria[noche_ocupada])', '#,0'),
    ('Noches Disponibles', 'SUM(fact_ocupacion_diaria[noche_disponible])', '#,0'),
    ('Noches en Mantenimiento', 'SUM(fact_ocupacion_diaria[noche_mantenimiento])', '#,0'),
    ('Ocupacion', 'DIVIDE([Noches Ocupadas], [Noches Disponibles])', '0.0%'),
    ('Ingreso Alojamiento', 'SUM(fact_ocupacion_diaria[ingreso_noche])', '#,0.00'),
    ('ADR', 'DIVIDE([Ingreso Alojamiento], [Noches Ocupadas])', '#,0.00'),
    ('RevPAR', 'DIVIDE([Ingreso Alojamiento], [Noches Disponibles])', '#,0.00'),
    ('Reservas por Fecha de Reserva', 'CALCULATE([Reservas], USERELATIONSHIP(fact_reservas[id_dim_tiempo_reserva], dim_tiempo[id_dim_tiempo]))', '#,0'),
]

RELACIONES = [
    ('fact_reservas', 'id_dim_tiempo', 'dim_tiempo', 'id_dim_tiempo', True),
    ('fact_reservas', 'id_dim_tiempo_reserva', 'dim_tiempo', 'id_dim_tiempo', False),
    ('fact_reservas', 'id_dim_huesped', 'dim_huesped', 'id_dim_huesped', True),
    ('fact_reservas', 'id_dim_habitacion', 'dim_habitacion', 'id_dim_habitacion', True),
    ('fact_reservas', 'id_dim_tipo', 'dim_tipo_habitacion', 'id_dim_tipo', True),
    ('fact_reservas', 'id_dim_estado', 'dim_estado_reserva', 'id_dim_estado', True),
    ('fact_ocupacion_diaria', 'id_dim_tiempo', 'dim_tiempo', 'id_dim_tiempo', True),
    ('fact_ocupacion_diaria', 'id_dim_habitacion', 'dim_habitacion', 'id_dim_habitacion', True),
    ('fact_ocupacion_diaria', 'id_dim_tipo', 'dim_tipo_habitacion', 'id_dim_tipo', True),
]

def q(nombre):
    return f"'{nombre}'" if any(c in nombre for c in " -.'") else nombre

def escribir(ruta, texto):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, 'w', encoding='utf-8', newline='\n') as f:
        f.write(texto)

if os.path.isdir(OUT):
    shutil.rmtree(OUT)

# ---------- modelo semantico (TMDL) ----------
SM = os.path.join(OUT, f'{NOMBRE}.SemanticModel')
escribir(os.path.join(SM, '.platform'), json.dumps({
    '$schema': 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json',
    'metadata': {'type': 'SemanticModel', 'displayName': NOMBRE},
    'config': {'version': '2.0', 'logicalId': gid()}}, indent=2))
escribir(os.path.join(SM, 'definition.pbism'), json.dumps({
    '$schema': 'https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json',
    'version': '4.2', 'settings': {}}, indent=2))
D = os.path.join(SM, 'definition')
escribir(os.path.join(D, 'database.tmdl'), 'database\n\tcompatibilityLevel: 1567\n\n')

modelo = ['model Model', '\tculture: es-ES', '\tdefaultPowerBIDataSourceVersion: powerBI_V3', '\tsourceQueryCulture: es-ES',
          '\tdataAccessOptions', '\t\tlegacyRedirects', '\t\treturnErrorValuesAsNull', '',
          'annotation __PBI_TimeIntelligenceEnabled = 0', '',
          'annotation PBI_QueryOrder = ' + json.dumps(['Servidor', 'BaseDatos'] + list(TABLAS) + ['Medidas']), '']
modelo += [f'ref table {t}' for t in list(TABLAS) + ['Medidas']]
escribir(os.path.join(D, 'model.tmdl'), '\n'.join(modelo) + '\n\n')

expr = []
for nombre, valor in (('Servidor', SERVIDOR), ('BaseDatos', BASEDATOS)):
    expr += [f'expression {nombre} = "{valor}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]',
             f'\tlineageTag: {gid()}', '', '\tannotation PBI_ResultType = Text', '']
escribir(os.path.join(D, 'expressions.tmdl'), '\n'.join(expr) + '\n')

for t, cols in TABLAS.items():
    L = [f'table {t}', f'\tlineageTag: {gid()}', '']
    for c, tipo in cols:
        L += [f'\tcolumn {c}', f'\t\tdataType: {tipo}']
        if tipo in FORMATOS:
            L.append(f'\t\tformatString: {FORMATOS[tipo]}')
        if c.startswith('id_') or c == 'fecha_carga':
            L.append('\t\tisHidden')
        L += [f'\t\tlineageTag: {gid()}', '\t\tsummarizeBy: none', f'\t\tsourceColumn: {c}']
        if (t, c) in ORDEN:
            L.append(f'\t\tsortByColumn: {ORDEN[(t, c)]}')
        L += ['', '\t\tannotation SummarizationSetBy = Automatic', '']
    L += [f'\tpartition {t} = m', '\t\tmode: import', '\t\tsource =',
          '\t\t\t\tlet',
          '\t\t\t\t    Origen = PostgreSQL.Database(Servidor, BaseDatos),',
          f'\t\t\t\t    tabla = Origen{{[Schema="dw",Item="{t}"]}}[Data]',
          '\t\t\t\tin',
          '\t\t\t\t    tabla', '',
          '\tannotation PBI_ResultType = Table', '']
    escribir(os.path.join(D, 'tables', f'{t}.tmdl'), '\n'.join(L) + '\n')

L = ['table Medidas', f'\tlineageTag: {gid()}', '']
for nombre, dax, fmt in MEDIDAS:
    L += [f'\tmeasure {q(nombre)} = {dax}', f'\t\tformatString: {fmt}', f'\t\tlineageTag: {gid()}', '']
L += ['\tcolumn Columna', '\t\tdataType: string', '\t\tisHidden', f'\t\tlineageTag: {gid()}', '\t\tsummarizeBy: none',
      '\t\tsourceColumn: Columna', '', '\t\tannotation SummarizationSetBy = Automatic', '',
      '\tpartition Medidas = m', '\t\tmode: import', '\t\tsource = #table(type table [Columna = text], {})', '',
      '\tannotation PBI_ResultType = Table', '']
escribir(os.path.join(D, 'tables', 'Medidas.tmdl'), '\n'.join(L) + '\n')

L = []
for ft, fc, tt, tc, activa in RELACIONES:
    L += [f'relationship {gid()}']
    if not activa:
        L.append('\tisActive: false')
    L += [f'\tfromColumn: {ft}.{fc}', f'\ttoColumn: {tt}.{tc}', '']
escribir(os.path.join(D, 'relationships.tmdl'), '\n'.join(L) + '\n')

# ---------- reporte (PBIR copiado del .pbix) ----------
RP = os.path.join(OUT, f'{NOMBRE}.Report')
escribir(os.path.join(RP, '.platform'), json.dumps({
    '$schema': 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json',
    'metadata': {'type': 'Report', 'displayName': NOMBRE},
    'config': {'version': '2.0', 'logicalId': gid()}}, indent=2))
escribir(os.path.join(RP, 'definition.pbir'), json.dumps({
    '$schema': 'https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json',
    'version': '4.0', 'datasetReference': {'byPath': {'path': f'../{NOMBRE}.SemanticModel'}}}, indent=2))
z = zipfile.ZipFile(PBIX)
for n in z.namelist():
    if n.startswith('Report/'):
        destino = os.path.join(RP, *n.split('/')[1:])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, 'wb') as f:
            f.write(z.read(n))

escribir(os.path.join(OUT, f'{NOMBRE}.pbip'), json.dumps({
    '$schema': 'https://developer.microsoft.com/json-schemas/fabric/pbip/pbipProperties/1.0.0/schema.json',
    'version': '1.0', 'artifacts': [{'report': {'path': f'{NOMBRE}.Report'}}], 'settings': {'enableAutoRecovery': True}}, indent=2))
escribir(os.path.join(OUT, '.gitignore'), '**/.pbi/localSettings.json\n**/.pbi/cache.abf\n')
print('PBIP generado en', OUT, '· servidor:', SERVIDOR)
