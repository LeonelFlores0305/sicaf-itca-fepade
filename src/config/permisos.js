const PERMISOS = {
  productos: {
    lectura: ['ADMINISTRADOR', 'BODEGUERO', 'COCINERO', 'CAJERO'],
    escritura: ['ADMINISTRADOR', 'BODEGUERO'],
  },
  usuarios: {
    lectura: ['ADMINISTRADOR'],
  },
};

module.exports = PERMISOS;
