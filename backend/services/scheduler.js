const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

const {
  getDueHostawayCheckins,
  markHostawayCheckinAttempt,
  markHostawayCheckinNotified,
} = require('./hostaway-checkins');
const { sendBuildingCheckinEmail, createBuildingCheckinEmail } = require('./mailer');

function getTodayInET() {
  // en-CA gives YYYY-MM-DD formatting
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function runDailyCheckinJob({ arrivalDate } = {}) {
  const date = arrivalDate || getTodayInET();
  const due = getDueHostawayCheckins(date);

  if (due.length === 0) {
    console.log(`[scheduler] No Hostaway check-ins due for ${date}`);
    return { date, processed: 0, sent: 0, errors: 0 };
  }

  console.log(`[scheduler] Processing ${due.length} Hostaway check-ins for ${date}`);

  let sent = 0;
  let errors = 0;

  for (const row of due) {
    try {
      markHostawayCheckinAttempt(row.id, { error: null });

      if (process.env.DRY_RUN_BUILDING_EMAIL === '1') {
        const email = createBuildingCheckinEmail({
          propertyCode: row.property_code,
          guestName: row.guest_name,
          arrivalDate: row.arrival_date,
          departureDate: row.departure_date,
          clientEmail: row.client_email,
        });

        const outDir = path.join(__dirname, '..', 'out');
        fs.mkdirSync(outDir, { recursive: true });
        const outPath = path.join(outDir, `building-checkin-email-${row.id}.txt`);

        const contents = [
          '=== Building Check-in Email (DRY RUN) ===',
          '',
          `To: ${email.to}`,
          `Cc: ${email.cc || '(none)'}`,
          `Subject: ${email.subject}`,
          '',
          '--- Text body ---',
          email.text,
          '',
        ].join('\n');

        fs.writeFileSync(outPath, contents, 'utf8');
        console.log(`[scheduler] DRY RUN wrote ${outPath}`);
      } else {
        await sendBuildingCheckinEmail({
          propertyCode: row.property_code,
          guestName: row.guest_name,
          arrivalDate: row.arrival_date,
          departureDate: row.departure_date,
          clientEmail: row.client_email,
        });
      }

      markHostawayCheckinNotified(row.id);
      sent += 1;
    } catch (e) {
      errors += 1;
      markHostawayCheckinAttempt(row.id, { error: e?.message || String(e) });
      console.error(`[scheduler] Failed sending for checkin ${row.id}:`, e);
    }
  }

  return { date, processed: due.length, sent, errors };
}

function startScheduler() {
  if (process.env.ENABLE_SCHEDULER === '0') {
    console.log('[scheduler] ENABLE_SCHEDULER=0, scheduler disabled');
    return;
  }

  // 5:00 AM America/New_York, every day
  cron.schedule(
    '0 5 * * *',
    () => {
      runDailyCheckinJob().catch((e) => console.error('[scheduler] Job crashed:', e));
    },
    { timezone: 'America/New_York' }
  );

  console.log('[scheduler] Scheduled daily building emails at 5:00 AM ET');
}

module.exports = { startScheduler, runDailyCheckinJob };

