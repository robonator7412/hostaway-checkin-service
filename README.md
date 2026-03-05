# AirNotify 🏠

Multi-tenant Airbnb booking notification service. Parses Airbnb confirmation emails and sends clean booking alerts to your clients.

## How It Works

```
Airbnb sends booking email to host
  → Host forwards to client@yourapp.com (auto-filter in Gmail)
  → Mailgun/Postmark receives it, calls your /inbound webhook
  → Server parses guest name + dates from email
  → Sends formatted notification to client's notify_email
```

---

## Stack

- **Backend**: Node.js + Express
- **Database**: SQLite (via better-sqlite3) — zero config, scales to 1000s of clients
- **Inbound email**: Mailgun or Postmark (both free tier)
- **Outbound email**: Nodemailer (SMTP/Gmail/Mailgun)
- **Frontend**: Plain HTML/CSS/JS — no framework needed

---

## Local Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your values
npm run dev
```

---

## Environment Variables

```env
PORT=3000
JWT_SECRET=your_random_secret_here

APP_DOMAIN=yourapp.com          # Your domain for inbound addresses

# Option A: Gmail SMTP (easiest to start)
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your@gmail.com
SMTP_PASS=your_gmail_app_password   # Not your real password — use App Password

# Option B: Mailgun
EMAIL_PROVIDER=mailgun
MAILGUN_API_KEY=key-xxxxx
MAILGUN_DOMAIN=mg.yourapp.com
```

---

## Inbound Email Setup (Mailgun)

1. Create account at mailgun.com
2. Add and verify your domain (e.g. `mg.yourapp.com`)
3. Go to **Receiving** → **Create Route**
4. Expression: `match_recipient(".*@mg.yourapp.com")`
5. Action: **Forward** to `https://yourapp.com/inbound`
6. Done — every email to any address @mg.yourapp.com hits your webhook

### Postmark Alternative

1. Create Inbound stream in Postmark
2. Set webhook URL to `https://yourapp.com/inbound`
3. Use the Postmark inbound email address as the forwarding destination

---

## Client Onboarding Flow

1. Client signs up at your frontend (`index.html`)
2. They get assigned `theirname@yourapp.com`
3. They set up Gmail filter:
   - From: `automated@airbnb.com`
   - Action: Forward to their AirNotify address
4. Done — every new booking triggers a notification

---

## API Endpoints

```
POST /auth/register          Create client account
POST /auth/login             Get JWT token

GET  /clients/me             Get client info + inbound address
PATCH /clients/me            Update notify email, subject line
GET  /clients/me/bookings    Recent bookings history
GET  /clients/me/stats       Total bookings, this month count
GET  /clients/me/logs        Email processing logs (debug)

POST /inbound                Webhook for inbound email (Mailgun/Postmark)
POST /inbound/test           Test notification without real email
```

---

## Testing Without Real Emails

Use the test endpoint to simulate a booking:

```bash
# First register/login to get a clientId and token
curl -X POST http://localhost:3000/inbound/test \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "your-client-id-here",
    "guestName": "Sarah Johnson",
    "checkIn": "March 15, 2025",
    "checkOut": "March 20, 2025",
    "guestsCount": "2"
  }'
```

---

## Deployment (Railway — recommended)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Deploy
railway login
railway init
railway up

# Set environment variables in Railway dashboard
# Add custom domain pointing to your Railway deployment
```

Cost: **Free tier** handles 30 properties easily. ~$5/mo if you exceed free limits.

---

## Scaling

| Properties | Monthly cost | Notes |
|---|---|---|
| 1–50 | ~$0 | Free tiers on everything |
| 50–500 | ~$10–20 | Mailgun + Railway hobby plan |
| 500+ | ~$50–100 | Scale Railway + Mailgun volume pricing |

---

## Email Parser

The parser (`services/parser.js`) handles Airbnb's email formats:

- Extracts guest name from subject and body
- Parses check-in/check-out dates (multiple formats)
- Detects confirmation codes
- Identifies property name when present

Airbnb occasionally changes email templates. If parsing breaks, check `email_logs` table for raw email bodies and update the regex patterns in `parser.js`.

---

## File Structure

```
backend/
  server.js              Entry point
  routes/
    inbound.js           Webhook for inbound emails
    auth.js              Register/login
    clients.js           Dashboard API
  services/
    database.js          SQLite setup + schema
    parser.js            Airbnb email parser
    mailer.js            Send notification emails
  .env.example           Environment variable template
  package.json

frontend/
  index.html             Full dashboard (auth + bookings + settings)
```
