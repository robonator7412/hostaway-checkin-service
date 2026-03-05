const { v4: uuidv4 } = require('uuid');
const db = require('./database');

function upsertHostawayCheckin({
  reservationId,
  clientId,
  propertyCode,
  guestName,
  arrivalDate,
  departureDate,
  clientEmail,
}) {
  const safeProperty = (propertyCode || '').trim();
  const safeGuest = (guestName || '').trim();
  const safeArrival = (arrivalDate || '').trim();

  if (!safeProperty || !safeGuest || !safeArrival) {
    throw new Error('Hostaway check-in missing property, guest name, or arrival date');
  }

  const now = new Date().toISOString();

  // Prefer reservationId matching for updates (when available)
  if (reservationId) {
    const existingByRes = db
      .prepare('SELECT * FROM hostaway_checkins WHERE reservation_id = ?')
      .get(reservationId);

    if (existingByRes) {
      const arrivalChanged = existingByRes.arrival_date !== safeArrival;

      db.prepare(
        `
        UPDATE hostaway_checkins
        SET client_id = COALESCE(?, client_id),
            property_code = ?,
            guest_name = ?,
            arrival_date = ?,
            departure_date = ?,
            client_email = COALESCE(?, client_email),
            status = 'active',
            updated_at = datetime('now'),
            last_seen_at = datetime('now'),
            notified_at = CASE WHEN ? THEN NULL ELSE notified_at END
        WHERE reservation_id = ?
      `
      ).run(
        clientId || null,
        safeProperty,
        safeGuest,
        safeArrival,
        departureDate || null,
        clientEmail || null,
        arrivalChanged ? 1 : 0,
        reservationId
      );

      return db
        .prepare('SELECT * FROM hostaway_checkins WHERE reservation_id = ?')
        .get(reservationId);
    }
  }

  // Fallback: unique key on (property_code, guest_name, arrival_date)
  const existing = db
    .prepare(
      `
      SELECT *
      FROM hostaway_checkins
      WHERE property_code = ? AND guest_name = ? AND arrival_date = ?
    `
    )
    .get(safeProperty, safeGuest, safeArrival);

  if (existing) {
    db.prepare(
      `
      UPDATE hostaway_checkins
      SET reservation_id = COALESCE(?, reservation_id),
          client_id = COALESCE(?, client_id),
          departure_date = ?,
          client_email = COALESCE(?, client_email),
          status = 'active',
          updated_at = datetime('now'),
          last_seen_at = datetime('now')
      WHERE id = ?
    `
    ).run(
      reservationId || null,
      clientId || null,
      departureDate || null,
      clientEmail || null,
      existing.id
    );

    return db.prepare('SELECT * FROM hostaway_checkins WHERE id = ?').get(existing.id);
  }

  const id = uuidv4();
  db.prepare(
    `
    INSERT INTO hostaway_checkins
      (id, reservation_id, client_id, property_code, guest_name, arrival_date, departure_date, client_email, status, created_at, updated_at, last_seen_at)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'), datetime('now'), datetime('now'))
  `
  ).run(
    id,
    reservationId || null,
    clientId || null,
    safeProperty,
    safeGuest,
    safeArrival,
    departureDate || null,
    clientEmail || null
  );

  return db.prepare('SELECT * FROM hostaway_checkins WHERE id = ?').get(id);
}

function getDueHostawayCheckins(arrivalDate) {
  return db
    .prepare(
      `
      SELECT *
      FROM hostaway_checkins
      WHERE status = 'active'
        AND arrival_date = ?
        AND notified_at IS NULL
      ORDER BY created_at ASC
    `
    )
    .all(arrivalDate);
}

function markHostawayCheckinAttempt(id, { error } = {}) {
  db.prepare(
    `
    UPDATE hostaway_checkins
    SET last_attempt_at = datetime('now'),
        last_error = ?
    WHERE id = ?
  `
  ).run(error || null, id);
}

function markHostawayCheckinNotified(id) {
  db.prepare(
    `
    UPDATE hostaway_checkins
    SET notified_at = datetime('now'),
        last_error = NULL,
        last_attempt_at = datetime('now')
    WHERE id = ?
  `
  ).run(id);
}

module.exports = {
  upsertHostawayCheckin,
  getDueHostawayCheckins,
  markHostawayCheckinAttempt,
  markHostawayCheckinNotified,
};

