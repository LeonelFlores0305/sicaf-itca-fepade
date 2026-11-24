const dashboardService = require('../services/dashboardService');

// El rango ya viene validado (por defecto, el mes en curso hasta hoy); periodo, si llega, manda.
async function resumen(req, res) {
  const { desde, hasta, periodo } = req.query;
  res.json({ panel: await dashboardService.resumen({ desde, hasta, periodo }, req.user.rol) });
}

module.exports = { resumen };
