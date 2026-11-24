require('dotenv').config({ quiet: true });
const createApp = require('./app');
const { cerrar } = require('./db/connection');

const app = createApp();

const port = process.env.PORT || 3000;
const servidor = app.listen(port, () => console.log(`SICAF en puerto ${port}`));

// La plataforma (Northflank, Docker) envía SIGTERM al redesplegar: se dejan de aceptar conexiones,
// se terminan las peticiones en curso y se cierra el pool de PostgreSQL. Si tarda, se corta igual.
const ESPERA_MAXIMA_MS = 10_000;
function apagar(senal) {
  console.log(`${senal} recibido: cerrando SICAF`);
  setTimeout(() => process.exit(1), ESPERA_MAXIMA_MS).unref();
  servidor.close(() => {
    cerrar()
      .catch((error) => console.error('Error al cerrar PostgreSQL:', error.message))
      .finally(() => process.exit(0));
  });
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
