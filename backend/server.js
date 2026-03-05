require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Start scheduler (daily 5:00 AM ET building emails)
require('./services/scheduler').startScheduler();

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/inbound', require('./routes/inbound'));
app.use('/auth', require('./routes/auth'));
app.use('/clients', require('./routes/clients'));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`\n🏠 AirNotify backend running on port ${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health`);
  console.log(`   Inbound webhook: http://localhost:${PORT}/inbound`);
  console.log(`   Test endpoint: POST http://localhost:${PORT}/inbound/test\n`);
});
