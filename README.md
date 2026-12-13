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

## Direct UPI Payment Flow (PhonePe / Paytm / UPI QR)

1. Participant fills out the registration form and clicks **Proceed to UPI Payment**.
2. Portal generates a dynamic UPI QR code + direct **PhonePe** and **Paytm** app buttons (on mobile) pre-filled with the exact amount.
3. After paying, participant submits their **12-digit UTR / UPI Reference Number**.
4. The submission is automatically approved, immediately issuing the Registration ID (`FEL27-XXXX`) and Food Tokens, sending the **Welcome to FELECIAN-2K27** greeting email, and updating `admin.html` live. Coordinators can monitor all details and UTRs in `admin.html` (and revoke any invalid UTR if needed).
