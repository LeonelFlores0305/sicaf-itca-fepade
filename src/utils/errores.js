class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class ValidationError extends AppError {
  constructor(details) {
    super(422, 'VALIDACION', 'Los datos enviados no son válidos', details);
  }
}

class UnauthorizedError extends AppError {
  constructor(code = 'NO_AUTENTICADO', message = 'Debes iniciar sesión') {
    super(401, code, message);
  }
}

class ForbiddenError extends AppError {
  constructor() {
    super(403, 'SIN_PERMISO', 'No tienes permiso para esta acción');
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Recurso no encontrado') {
    super(404, 'NO_ENCONTRADO', message);
  }
}

class ConflictError extends AppError {
  constructor(message, details) {
    super(409, 'CONFLICTO', message, details);
  }
}

// RNF-03: el inventario nunca queda negativo. details lista cada insumo que no alcanza.
class StockInsuficienteError extends AppError {
  constructor(faltantes) {
    const mensaje =
      faltantes.length === 1
        ? `Stock insuficiente de ${faltantes[0].insumo}: se necesitan ${faltantes[0].requerido} y hay ${faltantes[0].disponible}`
        : 'Stock insuficiente en varios insumos';
    super(409, 'STOCK_INSUFICIENTE', mensaje, faltantes);
  }
}

module.exports = {
  StockInsuficienteError,
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
};
