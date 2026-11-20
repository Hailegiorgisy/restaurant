# ኢትዮ ቫት POS (EthioVAT POS) — Android APK, Telegram Mini App & Plesk MySQL

Offline-first, Amharic-first multi-tenant restaurant POS built with **React + IndexedDB (Dexie.js)** and **Node.js + Express + Plesk MySQL**.

## Distribution Channels (Zero Platform Fees)
1. **Android APK (Direct / Future Play Store):** Push to GitHub, open the **Actions** tab, and download `ethiovat-pos-debug-apk` (`app-debug.apk`) to share directly or host on your own website.
2. **Telegram Mini App:** Host `frontend/dist/` on your Plesk HTTPS domain and link it in `@BotFather` (`/newapp` or Menu Button).

## Roles & Key Features
* **ዋና አስተዳዳሪ (Platform Admin):** Onboards and activates/suspends restaurants (`restaurant_id`).
* **ባለቤት (Owner):** **Only role that can edit the menu**, issues `ቦኖ` batches, reviews 15% VAT & 10% service-charge reports.
* **ገንዘብ ተቀባይ (Cashier):** Issues `ቦኖ`, reconciles Cash / telebirr / CBE Birr totals, settles shifts.
* **አስተናጋጅ (Waitress):** Records sales offline with **auto-issued `የቦኖ ቁጥር` (`B-001`, `B-002`...)** and syncs via **`ላክ`**.

## Plesk Deployment
1. **Plesk → Databases → Add Database:** Create `ethiovat_db` (MySQL/MariaDB) and import `backend/sql/schema.sql`.
2. **Backend:** Upload `backend/`, copy `.env.example` to `.env`, and start `src/server.js` via Plesk's Node.js extension.
3. **Frontend:** Run `cd frontend && npm install && npm run build` and upload `frontend/dist/` to your Plesk HTTPS web root.
