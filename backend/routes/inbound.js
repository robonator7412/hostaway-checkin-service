const express = require('express');
const { simpleParser } = require('mailparser');
const { v4: uuidv4 } = require('uuid');
const db = require('../services/database');
const {
  parseAirbnbEmail,
  isAirbnbEmail,
  parseHostawayEmail,
  isHostawayEmail,
} = require('../services/parser');
const {
  sendBookingNotification,
} = require('../services/mailer');
const { upsertHostawayCheckin } = require('../services/hostaway-checkins');

const router = express.Router();

/**
 * POST /inbound
 * Called by Mailgun (or any inbound email service) when an email arrives.
 * Mailgun sends multipart/form-data with fields: recipient, sender, subject, body-plain, body-html
 *
 * For Mailgun: Configure route expression: match_recipient(".*@mg.yourapp.com")
 * For Postmark: Set inbound webhook URL to this endpoint
 */
router.post('/', express.urlencoded({ extended: true }), async (req, res) => {
  // Respond immediately so the mail provider doesn't retry
  res.status(200).json({ status: 'ok' });

  try {
    let from, to, subject, textBody, htmlBody;

    // Handle both Mailgun (form data) and raw MIME (Postmark)
    if (req.body['body-plain'] !== undefined) {
      // Mailgun format
      from = req.body.sender || req.body.from;
      to = req.body.recipient;
      subject = req.body.subject;
      textBody = req.body['body-plain'];
      htmlBody = req.body['body-html'];
    } else if (req.body['TextBody'] !== undefined) {
      // Postmark format
      from = req.body.From;
      to = req.body.To;
      subject = req.body.Subject;
      textBody = req.body.TextBody;
      htmlBody = req.body.HtmlBody;
    } else if (req.body.email) {
      // Raw MIME (Mailgun raw)
      const parsed = await simpleParser(req.body.email);
      from = parsed.from?.text;
      to = req.body.recipient || parsed.to?.text;
      subject = parsed.subject;
      textBody = parsed.text;
      htmlBody = parsed.html;
    }

    console.log(`[inbound] From: ${from} | To: ${to} | Subject: ${subject}`);

    // Find client by inbound address
    const inboundAddress = (to || '').toLowerCase().trim();
    const client = db.prepare(
      'SELECT * FROM clients WHERE lower(inbound_address) = ? AND active = 1'
    ).get(inboundAddress);

    if (!client) {
      console.warn(`[inbound] No client found for address: ${inboundAddress}`);
      logEmail(
        null,
        from,
        to,
        subject,
        null,
        null,
        null,
        'no_client',
        'No client found for this address'
      );
      return;
    }

    const isAirbnb = isAirbnbEmail(from, subject);
    const isHostaway = isHostawayEmail(subject, htmlBody || textBody);

    if (!isAirbnb && !isHostaway) {
      console.log(`[inbound] Not a supported booking email, skipping`);
      logEmail(
        client.id,
        from,
        to,
        subject,
        null,
        null,
        null,
        'skipped',
        'Not a supported booking email'
      );
      return;
    }

    if (isAirbnb) {
      // Airbnb flow: parse and send standard booking notification
      const booking = parseAirbnbEmail(subject, textBody, htmlBody);
      console.log(`[inbound] Parsed Airbnb booking:`, booking);

      const bookingId = uuidv4();
      db.prepare(`
        INSERT INTO bookings (id, client_id, guest_name, check_in, check_out, guests_count, raw_email)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        bookingId,
        client.id,
        booking.guestName,
        booking.checkIn,
        booking.checkOut,
        booking.guestsCount,
        textBody?.substring(0, 5000)
      );

      await sendBookingNotification(client, booking);
      console.log(`[inbound] Notification sent to ${client.notify_email}`);

      logEmail(
        client.id,
        from,
        to,
        subject,
        booking.guestName,
        booking.checkIn,
        booking.checkOut,
        'sent',
        null
      );
      return;
    }

    if (isHostaway) {
      // Hostaway flow: parse details and store for scheduled email on check-in day
      const data = parseHostawayEmail(htmlBody || textBody || '');
      console.log('[inbound] Parsed Hostaway reservation:', data);

      // Try to resolve client email via properties table for this property
      let propertyRow = null;
      if (data.property) {
        try {
          propertyRow = db
            .prepare(
              `
              SELECT p.*, c.email AS client_email, c.notify_email
              FROM properties p
              JOIN clients c ON p.client_id = c.id
              WHERE p.id = ?
            `
            )
            .get(data.property);
        } catch (e) {
          console.error('Failed to resolve property/client for Hostaway email:', e);
        }
      }

      const clientEmail =
        propertyRow?.client_email || client.email || client.notify_email;

      upsertHostawayCheckin({
        reservationId: data.reservationId,
        clientId: propertyRow?.client_id || client.id,
        propertyCode: data.property,
        guestName: data.guestName,
        arrivalDate: data.arrivalDate,
        departureDate: data.departureDate,
        clientEmail,
      });

      logEmail(
        client.id,
        from,
        to,
        subject,
        data.guestName,
        data.arrivalDate,
        data.departureDate,
        'stored',
        null
      );
      return;
    }
  } catch (err) {
    console.error('[inbound] Error processing email:', err);
    logEmail(null, null, null, null, null, null, null, 'error', err.message);
  }
});

/**
 * POST /inbound/test
 * Simulate a booking email for testing without real Airbnb email
 */
router.post('/test', express.json(), async (req, res) => {
  const { clientId, guestName, checkIn, checkOut, guestsCount } = req.body;

  const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
  if (!client) return res.status(404).json({ error: 'Client not found' });

  const fakeBooking = {
    guestName: guestName || 'John Doe',
    checkIn: checkIn || 'January 15, 2025',
    checkOut: checkOut || 'January 20, 2025',
    guestsCount: guestsCount || '2',
    confirmationCode: 'HMTEST123',
    propertyName: 'Test Property',
  };

  try {
    await sendBookingNotification(client, fakeBooking);
    res.json({ success: true, booking: fakeBooking, sentTo: client.notify_email });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function logEmail(clientId, from, to, subject, guest, checkin, checkout, status, error) {
  try {
    db.prepare(`
      INSERT INTO email_logs (id, client_id, inbound_from, inbound_to, parsed_guest, parsed_checkin, parsed_checkout, status, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(uuidv4(), clientId, from, to, guest, checkin, checkout, status, error);
  } catch (e) {
    console.error('Failed to log email:', e);
  }
}

module.exports = router;
