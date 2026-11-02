const dashboardService = require('../services/dashboardService');

// El rango ya viene validado (por defecto, el mes en curso hasta hoy).
function resumen(req, res) {
  const { desde, hasta } = req.query;
  res.json({ panel: dashboardService.resumen({ desde, hasta }, req.user.rol) });
}

module.exports = { resumen };
