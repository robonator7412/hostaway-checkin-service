const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db = require('../services/database');
const { sendWelcomeEmail } = require('../services/mailer');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';

// POST /auth/register — Create a new client account
router.post('/register', express.json(), async (req, res) => {
  try {
    const { name, email, password, notifyEmail } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required' });
    }

    const existing = db.prepare('SELECT id FROM clients WHERE email = ?').get(email.toLowerCase());
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await bcrypt.hash(password, 10);
    const id = uuidv4();

    // Generate unique inbound address from name
    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 20);
    const domain = process.env.APP_DOMAIN || 'yourapp.com';
    let inboundAddress = `${slug}@${domain}`;

    // Ensure uniqueness
    let suffix = 1;
    while (db.prepare('SELECT id FROM clients WHERE inbound_address = ?').get(inboundAddress)) {
      inboundAddress = `${slug}${suffix}@${domain}`;
      suffix++;
    }

    db.prepare(`
      INSERT INTO clients (id, name, email, password_hash, inbound_address, notify_email)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, email.toLowerCase(), passwordHash, inboundAddress, notifyEmail || email);

    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);

    // Send welcome email (non-blocking)
    sendWelcomeEmail(client, inboundAddress).catch(err =>
      console.error('Failed to send welcome email:', err)
    );

    const token = jwt.sign({ clientId: id }, JWT_SECRET, { expiresIn: '30d' });
    res.status(201).json({
      token,
      client: sanitizeClient(client),
    });
  } catch (err) {
    console.error('[auth/register]', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /auth/login
router.post('/login', express.json(), async (req, res) => {
  try {
    const { email, password } = req.body;
    const client = db.prepare('SELECT * FROM clients WHERE email = ?').get((email || '').toLowerCase());
    if (!client) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, client.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ clientId: client.id }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, client: sanitizeClient(client) });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

function sanitizeClient(c) {
  const { password_hash, ...safe } = c;
  return safe;
}

module.exports = router;
