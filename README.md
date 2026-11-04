# Vaadi · Lovelyresorts booking assistant

A working booking-enquiry app for **Lovelyresorts**, with resorts, hotels, and huts in **Pahalgam and Daksum**, and booking contact **+91 95963 27355**. Includes a responsive owner dashboard, a customer chat simulator, local SQLite enquiry storage, optional AI answers, and a signed WhatsApp Cloud API webhook.

Lovelyresorts rates, amenities, inventory, property addresses, and policies have **not** been supplied. Its bot uses **quote on request** and routes unanswered property questions to the booking contact. Two clearly marked sample profiles demonstrate houseboat and travel-agent workflows. Their names, facilities, and prices are illustrative.

## Run locally

Requires **Node.js 24+** (uses built-in SQLite) and npm. No database server is required.

```sh
cd /workspace/aichatbot
npm ci
npm run dev
```

The app listens on port **3000**, bound to loopback by default. Use the dashboard to choose Lovelyresorts, click Pahalgam or Daksum, choose accommodation, enter dates, guests, name, and phone, then explicitly save the enquiry. The enquiry appears in the owner inbox. Dates use **Asia/Kolkata**; a stay must be 1–30 nights. Test guest data is enough to try the flow.

```sh
npm test
npm run build
# Supply your own random admin token (24+ characters) via .env or the process environment.
npm start
```

`npm run dev` serves both React/Vite and the API through one Node process. `npm start` serves the built `dist/` app and requires `APP_ADMIN_TOKEN`. In the dashboard settings, enter the same token to unlock the enquiry inbox. The token stays in the current browser tab's session storage. No account service or subscription is needed for the local demo.

Copy `.env.example` to `.env` to supply local configuration. Keep real credentials out of source control. Environment values already supplied by the process take precedence. To bind outside loopback, set `HOST=0.0.0.0` **and** an admin token. Use HTTPS and a private owner-access boundary when deploying. Production deploys need an application host with persistent disk for SQLite; do not use an ephemeral/serverless filesystem as the booking database.

## What works without credentials

- A complete guided Lovelyresorts enquiry, including Pahalgam/Daksum and resort/hotel/hut selection.
- Quote-on-request, booking contact, and factual FAQ replies.
- Houseboat stays and day-trip sample workflows.
- Date, guest count, and contact validation; review and consent before an enquiry is added to the owner inbox.
- Persistent enquiry records and a protected owner API. No fake seed enquiries or invented analytics.
- Explicit restart/cancel; a new enquiry is independent of previous requests.

An enquiry is **not a confirmed booking**. There is no inventory feed, payment collection, automatic notification to Lovelyresorts, or staff assignment. Call the published booking contact to arrange the final quote. Local guided conversations use deterministic logic; the app does not claim an AI provider is connected when none is configured.

## Optional AI answers

Set `OPENAI_API_KEY` and optionally `OPENAI_MODEL` (default `gpt-4.1-mini`). Free-form questions outside the guided booking fields use the OpenAI Chat Completions API at `api.openai.com`. The supplied business profile and the current question are sent to the provider; the full booking history is not sent. Known FAQs and form fields continue to use deterministic validation. The system prompt restricts answers to known property facts, makes missing information explicit, and prohibits invented availability or confirmed reservations. If the provider times out or fails, the guided assistant remains available.

Model access is subject to your account. Do not enter customer identity documents or payment details in chat. AI generation can still make mistakes; review real property information and answers before launch.

## Connect WhatsApp Cloud API

This code is an integration starter, not an already connected WhatsApp service. The phone number provided for Lovelyresorts is used as the booking contact only; it is **not assumed to be enrolled in Meta Cloud API**.

1. In Meta for Developers, create/configure a WhatsApp Business app, add or onboard the intended business number, and obtain its **phone number ID**, business **access token**, and app **secret**. Complete any Meta business/number requirements applicable to the account.
2. Set the following securely in the application environment:

   | Variable | Purpose |
   | --- | --- |
   | `WHATSAPP_ACCESS_TOKEN` | Token allowed to send messages for the business number |
   | `WHATSAPP_PHONE_NUMBER_ID` | Meta phone number ID (not the human phone number) |
   | `WHATSAPP_VERIFY_TOKEN` | Your own random webhook verification token |
   | `WHATSAPP_APP_SECRET` | Raw Meta app secret, used locally to validate webhook HMAC signatures |
   | `WHATSAPP_BUSINESS_ID` | `lovelyresorts` (default) |
   | `WHATSAPP_GRAPH_VERSION` | `v23.0` (default); use a version supported by your Meta app |

3. Deploy behind HTTPS with persistent storage and `APP_ADMIN_TOKEN`, build the frontend, and start production mode. Configure the callback URL as **`https://YOUR_HOST/api/whatsapp/webhook`**, with the same verification token, and subscribe the app to WhatsApp **messages** events.
4. Permit outbound HTTPS to `graph.facebook.com`; allow `api.openai.com` only if enabling AI. Keep TLS verification on. The Meta app secret must be available to the local process for signature validation; an outbound-proxy credential placeholder cannot substitute for it.
5. From an authorized test customer number, send a message to the enrolled business number. Complete an enquiry, check the owner inbox, and verify a retry of the same event does not create a second enquiry. Production onboarding and real message delivery were not verified here because no Meta credentials are configured.

The webhook implements Meta GET verification and POST HMAC-SHA256 signature validation over the raw request body. Only messages for the configured phone number ID are accepted. Replies are triggered by inbound customer messages; this starter does not send unsolicited campaigns or initiate template conversations. Text and interactive replies are supported; unsupported media receive a text-only prompt. A failed Graph send returns a failure so Meta can retry, using the persisted response instead of advancing the booking flow again.

For business-initiated follow-ups outside Meta's customer-service window, implement the required approved templates and opt-in handling as a separate feature. The current inbox provides a manual follow-up contact; it does not send reminders.

## API and storage

| Endpoint | Behavior |
| --- | --- |
| `GET /api/health` | Current process and integration-configuration status; presence does not prove remote credentials are valid |
| `GET /api/businesses` | Customer-facing profile and offerings |
| `POST /api/chat` | `{ businessId, sessionId?, message }`; returns session, replies, quick replies, stage, and an enquiry on consent |
| `GET /api/bookings` | Owner enquiries; bearer admin token required when configured, otherwise loopback-only in development |
| `GET/POST /api/whatsapp/webhook` | Meta verification and signed inbound messages |

Business content lives in `server/catalog.js`. Add only verified rates, amenities, addresses, policies, and availability sources before replacing the quote-on-request behavior. There is no external availability system behind these profiles.

SQLite data is in ignored `.data/vaadi.sqlite` by default; override with `DATABASE_PATH`. It contains personal enquiry details and in-progress sessions. Restrict database/backup access. In-progress sessions are cleaned up after seven inactive days on startup. Cancel/restart deletes the abandoned session, but completed enquiries remain in the owner inbox. Enquiries and WhatsApp deduplication records do not expire automatically; define an appropriate retention/deletion process before handling live customer data. To reset a **test-only** workspace, stop the app and remove the `.data` directory; this irreversibly deletes all local enquiries and sessions. The repository contains no customer data.

## Validation

`npm test` exercises the booking engine, invalid inputs, enquiry consent and duplication, HTTP owner access, and WhatsApp signature/retry behavior with an in-memory database and mocked message sending. It does not call OpenAI or Meta. `npm run build` creates the production frontend. Real AI output, live WhatsApp delivery, deployment, and business availability require their own end-to-end acceptance checks after configuration.
