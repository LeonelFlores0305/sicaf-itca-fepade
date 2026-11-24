// Matriz RF-02: única fuente de permisos para las rutas de la API y para el menú.
const ADMINISTRADOR = 'ADMINISTRADOR';
const BODEGUERO = 'BODEGUERO';
const COCINERO = 'COCINERO';
const CAJERO = 'CAJERO';

const PERMISOS = {
  dashboard: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO, CAJERO],
    // Estos roles ven solo una parte del contenido (RF-14).
    parcial: [COCINERO, CAJERO],
    // Qué bloque del panel ve cada rol (supuesto de diseño, a validar con la encargada): la
    // producción del día la ven todos (caja sabe qué hay para vender); el stock crítico, quien
    // trabaja con insumos; las mermas del período, quien las supervisa. El backend no envía el resto.
    secciones: {
      produccion: [ADMINISTRADOR, BODEGUERO, COCINERO, CAJERO],
      stock_critico: [ADMINISTRADOR, BODEGUERO, COCINERO],
      mermas: [ADMINISTRADOR, BODEGUERO],
      // Tendencias de 14 días (movimientos, producción, cobertura): quien trabaja con insumos.
      tendencias: [ADMINISTRADOR, BODEGUERO, COCINERO],
    },
  },
  productos: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO, CAJERO],
    escritura: [ADMINISTRADOR, BODEGUERO],
  },
  inventario: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO],
    escritura: [ADMINISTRADOR, BODEGUERO],
  },
  recetas: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO],
    escritura: [ADMINISTRADOR, COCINERO],
  },
  produccion: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO],
    escritura: [ADMINISTRADOR, COCINERO],
  },
  mermas: {
    lectura: [ADMINISTRADOR, BODEGUERO, COCINERO],
    escritura: [ADMINISTRADOR, BODEGUERO, COCINERO],
  },
  reportes: {
    lectura: [ADMINISTRADOR, BODEGUERO],
  },
  compras: {
    lectura: [ADMINISTRADOR],
    escritura: [ADMINISTRADOR],
  },
  usuarios: {
    lectura: [ADMINISTRADOR],
    escritura: [ADMINISTRADOR],
  },
};

module.exports = PERMISOS;
