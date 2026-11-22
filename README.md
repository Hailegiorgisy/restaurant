# ቦኖ አዲስ (Bono Addis)

Offline-first, Amharic-first restaurant POS & **ቦኖ (Bono)** control system for **Waitress**, **Kitchen (`ወጥ ቤት`)**, **Barista (`ባሪስታ`)**, **Coffee (`ቡና ቤት`)**, **Cashier (`ገንዘብ ተቀባይ`)**, **Owner (`ባለቤት`)**, and **Platform Admin (`ዋና አስተዳዳሪ`)**.

## Demo PINs (Local Offline & Default Seed)
* **Waitress (`ትግስት`):** `0001`
* **Kitchen (`ወጥ ቤት`):** `3333`
* **Barista (`ባሪስታ`):** `4444`
* **Coffee (`ቡና ቤት`):** `5555`
* **Cashier (`Cashier`):** `2222`
* **Owner (`Owner`):** `1234`
* **Platform Admin (`Admin`):** `9999`

## Plesk & GitHub Actions Setup
1. Import `backend/sql/schema.sql` into your **Plesk MySQL/MariaDB** database and run `backend/src/server.js` via Plesk Node.js.
2. Push to GitHub `main` to download `bono-addis-debug-apk` from **Actions**.
3. Host `frontend/dist/` on Plesk HTTPS for your website and **Telegram Mini App** (`@BotFather`).
