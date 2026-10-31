require('dotenv').config();
const express = require('express');

const app = express();
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`SICAF en puerto ${port}`));