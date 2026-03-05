require('dotenv').config();

const fs = require('fs');
const path = require('path');

const db = require('../services/database');
const { parseHostawayEmail } = require('../services/parser');
const { upsertHostawayCheckin } = require('../services/hostaway-checkins');

function resolveClientEmailForProperty(propertyId) {
  if (!propertyId) return null;
  try {
    const row = db
      .prepare(
        `
        SELECT c.email AS client_email, c.notify_email
        FROM properties p
        JOIN clients c ON p.client_id = c.id
        WHERE p.id = ?
      `
      )
      .get(propertyId);
    return row?.client_email || row?.notify_email || null;
  } catch {
    return null;
  }
}

function main() {
  const samplePath = path.join(__dirname, '..', '..', 'samples', 'hostaway sample.html');
  const html = fs.readFileSync(samplePath, 'utf8');
  const parsed = parseHostawayEmail(html);

  const clientEmail = resolveClientEmailForProperty(parsed.property);

  const row = upsertHostawayCheckin({
    reservationId: parsed.reservationId,
    clientId: null,
    propertyCode: parsed.property,
    guestName: parsed.guestName,
    arrivalDate: parsed.arrivalDate,
    departureDate: parsed.departureDate,
    clientEmail,
  });

  console.log('Seeded hostaway_checkins row:');
  console.log(row);
}

main();

