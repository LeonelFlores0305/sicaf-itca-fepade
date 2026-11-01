require('dotenv').config({ quiet: true });
const createApp = require('./app');

const app = createApp();

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`SICAF en puerto ${port}`));
