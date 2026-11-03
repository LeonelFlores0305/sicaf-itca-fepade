const PERMISOS = require('./permisos');

// Orden y textos del menú. Quién ve cada opción lo decide solo la matriz de permisos.
const GRUPOS = [
  {
    grupo: null,
    modulos: [
      {
        id: 'dashboard',
        etiqueta: 'Panel',
        disponible: true,
        sprint: 4,
        requisitos: 'RF-14',
        descripcion: 'Producción del día, insumos en stock crítico y mermas del período.',
      },
    ],
  },
  {
    grupo: 'Bodega',
    modulos: [
      {
        id: 'productos',
        etiqueta: 'Insumos',
        disponible: true,
        sprint: 1,
        requisitos: 'RF-03',
        descripcion: 'Catálogo de insumos con unidad de medida y stock mínimo.',
      },
      {
        id: 'inventario',
        etiqueta: 'Kardex',
        disponible: true,
        sprint: 2,
        requisitos: 'RF-04, RF-05',
        descripcion: 'Entradas, salidas y saldo por insumo, con alerta de stock mínimo.',
      },
    ],
  },
  {
    grupo: 'Cocina',
    modulos: [
      {
        id: 'recetas',
        etiqueta: 'Recetas',
        disponible: true,
        sprint: 2,
        requisitos: 'RF-06',
        descripcion: 'Ingredientes de cada receta y sus cantidades por porción.',
      },
      {
        id: 'produccion',
        etiqueta: 'Producción',
        disponible: true,
        sprint: 2,
        requisitos: 'RF-07, RF-08',
        descripcion: 'Producción diaria con descuento automático y consumo real contra teórico.',
      },
      {
        id: 'mermas',
        etiqueta: 'Mermas',
        disponible: true,
        sprint: 3,
        requisitos: 'RF-09, RF-10',
        descripcion: 'Mermas técnicas y por factor humano, con historial por rango de fechas.',
      },
    ],
  },
  {
    grupo: 'Gestión',
    modulos: [
      {
        id: 'reportes',
        etiqueta: 'Reportes',
        disponible: true,
        sprint: 3,
        requisitos: 'RF-11, RF-12',
        descripcion: 'Inventario, kardex, producción y mermas por fecha, exportables a PDF y Excel.',
      },
      {
        id: 'compras',
        etiqueta: 'Compras',
        disponible: true,
        sprint: 4,
        requisitos: 'RF-13',
        descripcion: 'Requisiciones por familia o por producto, con proveedor y número de orden.',
      },
      {
        id: 'usuarios',
        etiqueta: 'Usuarios',
        disponible: true,
        sprint: 1,
        requisitos: 'RF-01, RF-02',
        descripcion: 'Cuentas del personal y el rol asignado a cada una.',
      },
    ],
  },
];

function nivelDeAcceso(permiso, rol) {
  if (permiso.escritura?.includes(rol)) return 'escritura';
  if (permiso.parcial?.includes(rol)) return 'parcial';
  return 'lectura';
}

// Un módulo sin permiso de lectura no sale del servidor: el navegador nunca sabe que existe.
function construirMenu(rol) {
  return GRUPOS.map(({ grupo, modulos }) => ({
    grupo,
    elementos: modulos
      .filter(({ id }) => PERMISOS[id].lectura.includes(rol))
      .map((modulo) => ({ ...modulo, acceso: nivelDeAcceso(PERMISOS[modulo.id], rol) })),
  })).filter(({ elementos }) => elementos.length > 0);
}

module.exports = { GRUPOS, construirMenu };
