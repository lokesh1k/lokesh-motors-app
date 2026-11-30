# Lokesh Motors — Two-Wheeler Service Management App

Production-ready, installable Progressive Web App (PWA) with a centralized real-time backend database for managing daily two-wheeler mechanic shop operations across phones, tablets, and desktop computers.

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons, jsPDF, ExcelJS
- **Backend:** Node.js, Express 5, WebSockets (`ws`), Zod validation, Helmet, scrypt password hashing, DB-backed HttpOnly sessions
- **Database:** Unified async adapter supporting built-in **SQLite (`node:sqlite` WAL mode)** out of the box and **PostgreSQL (`DATABASE_URL`)** for cloud deployments
- **Real-Time Sync:** Authenticated WebSockets (`/ws`) broadcast permission-filtered changes (`customer:changed`, `vehicle:changed`, `service:changed`, `invoice:changed`, `payment:changed`, `settings:updated`, `staff:changed`, `auth:revoked`) across all connected devices
- **Installable App:** PWA manifest + Service Worker (`/sw.js`) + offline detection + Capacitor configuration (`capacitor.config.ts`) for Android APK packaging

## Initial Setup

1. Copy `.env.example` to `.env` and set a strong `SESSION_SECRET` (at least 32 characters).
2. Install dependencies:
   ```bash
   npm install
   npm --prefix client install
   ```
3. Build and run in production:
   ```bash
   npm run build
   npm start
   ```
4. Create your private Administrator account (zero demo accounts or default passwords exist):
   - Open the app in your browser and complete the one-time **Initial Setup** screen (locks permanently once the first Admin is created; optionally set `SETUP_KEY` in `.env` for cloud deployments), **or**
   - Run the private terminal setup command:
     ```bash
     npm run setup-admin
     ```

## Development Mode

```bash
npm run dev
```

Runs the Express/WebSocket API server on port `3000` and the Vite dev server on port `5173`.

## Testing & Verification

```bash
npm run typecheck
npm run build
npm test
```

## Cloud Hosting & Centralized Access

To access Lokesh Motors from both the shop computer and mobile phones over mobile data:

1. Deploy this repository to any Node.js host (Railway, Render, Fly.io, DigitalOcean, or a VPS with HTTPS).
2. Provision a persistent **PostgreSQL** database and set `DATABASE_URL` in environment variables (or mount a persistent volume for `SQLITE_PATH`).
3. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `SESSION_SECRET=<random-64-hex>`, and optionally `SETUP_KEY=<private-key>` before first boot.

## Optional External Services

- **Email Password Reset (Optional):** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `APP_BASE_URL` in `.env`. Without SMTP, Admins reset staff passwords directly or issue 30-minute one-time reset codes, and Admins recover access using their private Recovery Key or `npm run reset-admin`.
- **WhatsApp Integration:** Opens `wa.me` with an editable pre-filled message for staff review before sending (no paid Meta Business API key required).
- **UPI QR Payments:** Displays the shop's uploaded UPI QR image and UPI ID; authorized staff confirm payments manually after verifying receipt.

## Android APK Packaging (Capacitor)

```bash
npm run build:client
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
```
Set `VITE_API_BASE_URL=https://your-hosted-api-domain` and `CORS_ORIGINS=capacitor://localhost,https://localhost` when building the native wrapper.
