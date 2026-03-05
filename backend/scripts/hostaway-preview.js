require('dotenv').config();

const fs = require('fs');
const path = require('path');

const db = require('../services/database');
const { parseHostawayEmail } = require('../services/parser');
const { createBuildingCheckinEmail } = require('../services/mailer');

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

  const email = createBuildingCheckinEmail({
    propertyCode: parsed.property,
    guestName: parsed.guestName,
    arrivalDate: parsed.arrivalDate,
    departureDate: parsed.departureDate,
    clientEmail,
  });

  const outDir = path.join(__dirname, '..', 'out');
  fs.mkdirSync(outDir, { recursive: true });

  const outPath = path.join(outDir, 'building-checkin-email-preview.txt');
  const fileContents = [
    '=== Building Check-in Email Preview ===',
    '',
    `To: ${email.to}`,
    `Cc: ${email.cc || '(none - property not mapped in DB)'}`,
    `Subject: ${email.subject}`,
    '',
    '--- Text body ---',
    email.text,
    '',
    '--- Parsed values ---',
    `Property: ${parsed.property || 'N/A'}`,
    `Guest name: ${parsed.guestName || 'N/A'}`,
    `Arrival date: ${parsed.arrivalDate || 'N/A'}`,
    `Departure date: ${parsed.departureDate || 'N/A'}`,
    '',
  ].join('\n');

  fs.writeFileSync(outPath, fileContents, 'utf8');
  console.log(`Wrote preview to: ${outPath}`);
}

main();
