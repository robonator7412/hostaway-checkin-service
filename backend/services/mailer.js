const nodemailer = require('nodemailer');
require('dotenv').config();

let transporter;

function getTransporter() {
  if (transporter) return transporter;

  if (process.env.EMAIL_PROVIDER === 'mailgun') {
    transporter = nodemailer.createTransport({
      host: 'smtp.mailgun.org',
      port: 587,
      auth: {
        user: `postmaster@${process.env.MAILGUN_DOMAIN}`,
        pass: process.env.MAILGUN_API_KEY,
      },
    });
  } else {
    // Default: SMTP (Gmail, etc.)
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  return transporter;
}

async function sendBookingNotification(client, booking) {
  const { guestName, checkIn, checkOut, guestsCount, confirmationCode, propertyName } = booking;

  const subject = client.custom_subject || 'New Airbnb Booking!';

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f5f5f5; margin: 0; padding: 20px; }
    .card { background: white; border-radius: 12px; max-width: 520px; margin: 0 auto; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #FF5A5F 0%, #FF385C 100%); padding: 32px; text-align: center; }
    .header h1 { color: white; margin: 0; font-size: 22px; font-weight: 700; }
    .header p { color: rgba(255,255,255,0.85); margin: 6px 0 0; font-size: 14px; }
    .body { padding: 28px 32px; }
    .row { display: flex; justify-content: space-between; padding: 14px 0; border-bottom: 1px solid #f0f0f0; }
    .row:last-child { border-bottom: none; }
    .label { color: #888; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
    .value { color: #1a1a1a; font-size: 16px; font-weight: 600; }
    .footer { background: #fafafa; padding: 16px 32px; text-align: center; color: #aaa; font-size: 12px; border-top: 1px solid #f0f0f0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>🏠 New Booking!</h1>
      <p>You have a new reservation</p>
    </div>
    <div class="body">
      <div class="row">
        <div>
          <div class="label">Guest</div>
          <div class="value">${guestName || 'Unknown Guest'}</div>
        </div>
        ${guestsCount ? `<div><div class="label">Guests</div><div class="value">${guestsCount}</div></div>` : ''}
      </div>
      <div class="row">
        <div>
          <div class="label">Check-in</div>
          <div class="value">${checkIn || 'See Airbnb'}</div>
        </div>
      </div>
      <div class="row">
        <div>
          <div class="label">Check-out</div>
          <div class="value">${checkOut || 'See Airbnb'}</div>
        </div>
      </div>
      ${propertyName ? `
      <div class="row">
        <div>
          <div class="label">Property</div>
          <div class="value">${propertyName}</div>
        </div>
      </div>` : ''}
      ${confirmationCode ? `
      <div class="row">
        <div>
          <div class="label">Confirmation Code</div>
          <div class="value">${confirmationCode}</div>
        </div>
      </div>` : ''}
    </div>
    <div class="footer">
      Sent by AirNotify · <a href="#" style="color:#FF385C;">Manage settings</a>
    </div>
  </div>
</body>
</html>`;

  const text = `
New Airbnb Booking!
===================
Guest: ${guestName || 'Unknown'}
Check-in: ${checkIn || 'See Airbnb'}
Check-out: ${checkOut || 'See Airbnb'}
${guestsCount ? `Guests: ${guestsCount}` : ''}
${confirmationCode ? `Confirmation: ${confirmationCode}` : ''}
`.trim();

  await getTransporter().sendMail({
    from: `AirNotify <notifications@${process.env.APP_DOMAIN || 'yourapp.com'}>`,
    to: client.notify_email,
    subject,
    html,
    text,
  });
}

/**
 * Simple building notification email for Hostaway reservations.
 * Sends to fixed building address and CCs the client email for the property.
 */
function createBuildingCheckinEmail({
  propertyCode,
  guestName,
  arrivalDate,
  departureDate,
  clientEmail,
}) {
  const safeProperty = propertyCode || 'N/A';
  const safeGuest = guestName || 'N/A';
  const safeArrival = arrivalDate || 'N/A';
  const safeDeparture = departureDate || 'N/A';

  const subject = `Upcoming guest check-in – ${safeGuest}`;

  const text = [
    'Please note the following upcoming guest check-in:',
    '',
    `Property: ${safeProperty}`,
    `Guest name: ${safeGuest}`,
    `Arrival date: ${safeArrival}`,
    `Departure date: ${safeDeparture}`,
    '',
    'If you have any questions, please let us know.',
  ].join('\n');

  const html = `
<p>Please note the following upcoming guest check-in:</p>
<p>
  <strong>Property:</strong> ${safeProperty}<br/>
  <strong>Guest name:</strong> ${safeGuest}<br/>
  <strong>Arrival date:</strong> ${safeArrival}<br/>
  <strong>Departure date:</strong> ${safeDeparture}
</p>
<p>If you have any questions, please let us know.</p>
`;

  return {
    from: `Reservations <notifications@${process.env.APP_DOMAIN || 'yourapp.com'}>`,
    to: 'galemiamifd@galehotels.com',
    cc: clientEmail || undefined,
    subject,
    text,
    html,
  };
}

async function sendBuildingCheckinEmail({
  propertyCode,
  guestName,
  arrivalDate,
  departureDate,
  clientEmail,
}) {
  const email = createBuildingCheckinEmail({
    propertyCode,
    guestName,
    arrivalDate,
    departureDate,
    clientEmail,
  });

  await getTransporter().sendMail({
    from: email.from,
    to: email.to,
    cc: email.cc,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
}

async function sendWelcomeEmail(client, inboundAddress) {
  const html = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: -apple-system, sans-serif; background: #f5f5f5; padding: 20px; }
    .card { background: white; border-radius: 12px; max-width: 520px; margin: 0 auto; overflow: hidden; }
    .header { background: linear-gradient(135deg, #FF5A5F, #FF385C); padding: 32px; text-align: center; color: white; }
    .body { padding: 32px; color: #333; line-height: 1.6; }
    .step { background: #fff9f9; border-left: 3px solid #FF385C; padding: 12px 16px; margin: 12px 0; border-radius: 0 8px 8px 0; }
    .code { background: #f5f5f5; padding: 10px 16px; border-radius: 6px; font-family: monospace; font-size: 14px; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header"><h1>Welcome to AirNotify!</h1></div>
    <div class="body">
      <p>Hi ${client.name}, you're all set! Here's how to connect your Airbnb:</p>
      <div class="step"><strong>Step 1:</strong> Go to Gmail → Settings → Forwarding</div>
      <div class="step"><strong>Step 2:</strong> Add this forwarding address:</div>
      <div class="code">${inboundAddress}</div>
      <div class="step"><strong>Step 3:</strong> Set a filter: From <code>automated@airbnb.com</code> → Forward to above</div>
      <p>That's it! You'll get a clean notification email every time a booking comes in.</p>
    </div>
  </div>
</body>
</html>`;

  await getTransporter().sendMail({
    from: `AirNotify <hello@${process.env.APP_DOMAIN || 'yourapp.com'}>`,
    to: client.email,
    subject: 'Welcome to AirNotify — Setup Instructions',
    html,
  });
}

module.exports = {
  sendBookingNotification,
  sendWelcomeEmail,
  sendBuildingCheckinEmail,
  createBuildingCheckinEmail,
};
