const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../services/database');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';

// Auth middleware
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.clientId = decoded.clientId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// GET /clients/me — Get current client info
router.get('/me', auth, (req, res) => {
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(req.clientId);
  if (!client) return res.status(404).json({ error: 'Not found' });
  const { password_hash, ...safe } = client;
  res.json(safe);
});

// PATCH /clients/me — Update settings
router.patch('/me', auth, express.json(), (req, res) => {
  const { notifyEmail, customSubject } = req.body;
  const updates = [];
  const params = [];

  if (notifyEmail) { updates.push('notify_email = ?'); params.push(notifyEmail); }
  if (customSubject) { updates.push('custom_subject = ?'); params.push(customSubject); }

  if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

  params.push(req.clientId);
  db.prepare(`UPDATE clients SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(req.clientId);
  const { password_hash, ...safe } = client;
  res.json(safe);
});

// GET /clients/me/bookings — Recent bookings
router.get('/me/bookings', auth, (req, res) => {
  const limit = parseInt(req.query.limit || '20');
  const bookings = db.prepare(
    'SELECT * FROM bookings WHERE client_id = ? ORDER BY notified_at DESC LIMIT ?'
  ).all(req.clientId, limit);
  res.json(bookings);
});

// GET /clients/me/logs — Email processing logs
router.get('/me/logs', auth, (req, res) => {
  const logs = db.prepare(
    'SELECT * FROM email_logs WHERE client_id = ? ORDER BY created_at DESC LIMIT 50'
  ).all(req.clientId);
  res.json(logs);
});

// GET /clients/me/stats — Summary stats
router.get('/me/stats', auth, (req, res) => {
  const total = db.prepare('SELECT COUNT(*) as count FROM bookings WHERE client_id = ?').get(req.clientId);
  const thisMonth = db.prepare(
    "SELECT COUNT(*) as count FROM bookings WHERE client_id = ? AND notified_at >= date('now', 'start of month')"
  ).get(req.clientId);
  const lastBooking = db.prepare(
    'SELECT * FROM bookings WHERE client_id = ? ORDER BY notified_at DESC LIMIT 1'
  ).get(req.clientId);
  res.json({ total: total.count, thisMonth: thisMonth.count, lastBooking });
});

module.exports = router;
