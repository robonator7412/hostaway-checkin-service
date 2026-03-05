/**
 * Airbnb Email Parser
 * Extracts guest name, check-in, check-out from Airbnb confirmation emails.
 * Airbnb sends from: automated@airbnb.com
 * Subject patterns: "Reservation confirmed", "New booking from..."
 */

function parseAirbnbEmail(subject, textBody, htmlBody) {
  const body = textBody || stripHtml(htmlBody || '');
  const result = {
    guestName: null,
    checkIn: null,
    checkOut: null,
    guestsCount: null,
    confirmationCode: null,
    propertyName: null,
  };

  // ── Guest Name ──────────────────────────────────────────────────────────────
  const namePatterns = [
    /(?:reservation confirmed[^\n]*\n+|new booking from\s+)([A-Z][a-z]+(?: [A-Z][a-z.]+)+)/i,
    /([A-Z][a-z]+(?: [A-Z][a-z.]+)+) (?:has reserved|just booked|will be staying)/i,
    /Guest(?:\s+name)?:\s*([A-Z][a-z]+(?: [A-Z][a-z.]+)+)/i,
    /Hi,?\s+([A-Z][a-z]+(?: [A-Z][a-z.]+)+) has reserved/i,
    /from\s+([A-Z][a-z]+(?: [A-Z][a-z.]+)+)\s*[\r\n]/i,
  ];

  for (const pattern of namePatterns) {
    const match = body.match(pattern);
    if (match) {
      result.guestName = match[1].trim();
      break;
    }
  }

  // Fallback: try subject line
  if (!result.guestName) {
    const subjectMatch = subject.match(/from\s+([A-Z][a-z]+(?: [A-Z][a-z.]+)+)/i);
    if (subjectMatch) result.guestName = subjectMatch[1].trim();
  }

  // ── Dates ────────────────────────────────────────────────────────────────────
  // Airbnb uses formats like: "Dec 24, 2024", "December 24, 2024", "24/12/2024"
  const monthNames = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
  const datePattern = `((?:${monthNames})\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\/\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}-\\d{2})`;

  // Look for check-in / check-out labels
  const checkinPatterns = [
    new RegExp(`(?:check(?:-|\\s*)in|arrival|from)\\s*:?\\s*${datePattern}`, 'i'),
    new RegExp(`${datePattern}\\s*[–\\-—to]+\\s*${datePattern}`, 'i'),
  ];

  const checkoutPatterns = [
    new RegExp(`(?:check(?:-|\\s*)out|departure|to|until)\\s*:?\\s*${datePattern}`, 'i'),
  ];

  for (const pattern of checkinPatterns) {
    const match = body.match(pattern);
    if (match) {
      if (match[2]) {
        // Range pattern matched — both dates
        result.checkIn = normalizeDate(match[1]);
        result.checkOut = normalizeDate(match[2]);
      } else {
        result.checkIn = normalizeDate(match[1]);
      }
      break;
    }
  }

  if (!result.checkOut) {
    for (const pattern of checkoutPatterns) {
      const match = body.match(pattern);
      if (match) {
        result.checkOut = normalizeDate(match[1]);
        break;
      }
    }
  }

  // ── Guests count ─────────────────────────────────────────────────────────────
  const guestsMatch = body.match(/(\d+)\s+guest(?:s)?/i);
  if (guestsMatch) result.guestsCount = guestsMatch[1];

  // ── Confirmation code ────────────────────────────────────────────────────────
  const codeMatch = body.match(/[Cc]onfirmation\s+[Cc]ode:?\s*([A-Z0-9]{8,12})/);
  if (codeMatch) result.confirmationCode = codeMatch[1];

  // ── Property name ────────────────────────────────────────────────────────────
  const propMatch = body.match(/(?:at|for)\s+"([^"]+)"/);
  if (propMatch) result.propertyName = propMatch[1];

  return result;
}

/**
 * Hostaway reservation email parser
 * Source: Hostaway "reservation status notification" HTML emails.
 * We only care about a few fields needed for building notifications.
 */
function parseHostawayEmail(htmlBody) {
  const html = htmlBody || '';

  const extractCellText = (label) => {
    const re = new RegExp(
      `<td[^>]*>\\s*${label}\\s*<\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`,
      'i'
    );
    const match = html.match(re);
    if (!match) return null;
    const text = stripHtml(match[1] || '');
    return text ? text.trim() : null;
  };

  return {
    reservationId: extractCellText('Reservation ID'),
    property: extractCellText('Property'),
    guestName: extractCellText('Guest Name'),
    arrivalDate: extractCellText('Arrival Date'),
    departureDate: extractCellText('Departure Date'),
  };
}

function normalizeDate(dateStr) {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr; // Return as-is if can't parse
    return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

function stripHtml(html) {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isAirbnbEmail(from, subject) {
  const airbnbSenders = [
    'automated@airbnb.com',
    'express@airbnb.com',
    'noreply@airbnb.com',
  ];
  const fromLower = (from || '').toLowerCase();
  const isAirbnbSender = airbnbSenders.some(s => fromLower.includes(s)) || fromLower.includes('airbnb.com');

  const bookingSubjectPatterns = [
    /reservation confirmed/i,
    /new booking/i,
    /booking confirmed/i,
    /you have a new reservation/i,
    /has reserved/i,
    /just booked/i,
  ];
  const isBookingEmail = bookingSubjectPatterns.some(p => p.test(subject || ''));

  return isAirbnbSender && isBookingEmail;
}

function isHostawayEmail(subject, htmlBody) {
  const s = (subject || '').toLowerCase();
  const htmlLower = (htmlBody || '').toLowerCase();

  if (s.includes('hostaway reservation status')) return true;
  if (htmlLower.includes('hostaway reservation status notification email')) return true;
  if (htmlLower.includes('dashboard.hostaway.com')) return true;

  return false;
}

module.exports = {
  parseAirbnbEmail,
  isAirbnbEmail,
  stripHtml,
  parseHostawayEmail,
  isHostawayEmail,
};
