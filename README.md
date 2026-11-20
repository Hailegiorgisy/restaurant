# ቦኖ አዲስ (Bono Addis) — Restaurant Sales & Bono Tracker

Offline-first, Amharic-first multi-tenant restaurant POS built with **React + IndexedDB (Dexie.js)** and **Node.js + Express + Plesk MySQL**.

## Distribution Channels
1. **Android APK:** Push to GitHub, open the **Actions** tab, and download `bono-addis-debug-apk` (`app-debug.apk`).
2. **Telegram Mini App:** Host `frontend/dist/` on your Plesk HTTPS domain and link it in `@BotFather`.

## Roles & Key Features
* **ዋና አስተዳዳሪ (Platform Admin):** Onboards and activates/suspends restaurants.
* **ባለቤት (Owner):** **Only role that can edit the menu**, issues `ቦኖ` batches, and reviews shift summaries.
* **ገንዘብ ተቀባይ (Cashier):** Issues `ቦኖ`, reconciles Cash / telebirr / CBE Birr totals, and settles shifts.
* **አስተናጋጅ (Waitress):** Records sales offline with **auto-issued `የቦኖ ቁጥር` (`B-001`, `B-002`...)** and syncs via **`ላክ`**.
