// Fragmentos de SQL compartidos por los modelos.

// PostgreSQL solo tiene ROUND(numeric, n): ROUND(double precision, 4) no existe. Se redondea en
// numeric y se vuelve a double precision para que pg lo entregue como número (como en SQLite).
const redondeoSql = (expresion, decimales = 4) => `ROUND((${expresion})::numeric, ${decimales})::double precision`;

module.exports = { redondeoSql };
