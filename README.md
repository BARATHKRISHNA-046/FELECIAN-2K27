# FELECIAN-2K27 Registration and Payment Portal

Online registration, Direct UPI payment (PhonePe, Paytm, GPay & UPI QR) with UTR verification, admin approval workflow, automatic registration ID & food token generation, admin analytics, and food counter distribution portal for **FELECIAN-2K27** (Department of Electronics and Communication Engineering, Annapoorana Engineering College, Salem).

## Quick Start (Local)

1. Ensure **Node.js 18+** is installed.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and fill in your values:
   ```bash
   cp .env.example .env
   ```
   - `UPI_ID` (your PhonePe / Paytm / GPay / Bank UPI ID, e.g. `9876543210@ybl`)
   - `UPI_NAME` (payee display name, e.g. `FELECIAN-2K27 ECE`)
   - `ADMIN_KEY` (use a long random secret)
   - `GMAIL_USER` and `GMAIL_APP_PASSWORD` (optional for local testing; confirmation emails log a skip notice if omitted)
4. Start the server:
   ```bash
   npm start
   ```
5. Open:
   - Participant portal: `http://localhost:3000`
   - Admin dashboard: `http://localhost:3000/admin.html`
   - Food counter: `http://localhost:3000/food.html`

## Files to Edit Before Launch

- `public/index.html`: `EVENT_DATE` (countdown), `VENUE`, `STUDENT_COORDINATORS` phone numbers, and `MEAL_SCHEDULE` (snacks/lunch time, menu, and counter location).
- `server.js`: `PER_HEAD` (default `250`) and `EVENTS`.
- `.env`: `UPI_ID`, `UPI_NAME`, `ADMIN_KEY`, and Gmail credentials.

## Direct UPI Payment Flow (UPI QR)

1. Participant fills out the registration form and clicks **Proceed to UPI Payment**.
2. Portal generates a dynamic UPI QR code pre-filled with the exact amount.
3. After paying, participant submits their **12-digit UTR / UPI Reference Number**.
4. The submission is automatically approved, immediately issuing the Registration ID (`FEL27-XXXX`) and Food Tokens, sending the light-themed ticket greeting email, and updating `admin.html` live.

## Free Deployment (Vercel + Firebase Firestore)

1. Create a free Firebase project (Spark plan, no card) and enable **Firestore Database**.
2. In Firebase **Project Settings → Service Accounts**, generate a private key JSON and set it as `FIREBASE_SERVICE_ACCOUNT` in Vercel Environment Variables (along with `UPI_ID`, `UPI_NAME`, `ADMIN_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `WHATSAPP_GROUP_LINK`).
3. Import this GitHub repository in **Vercel** (Hobby plan, no card) and deploy.
