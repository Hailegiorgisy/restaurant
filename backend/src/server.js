import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { pool } from "./db.js";
import { hashPin, verifyPin, signUserToken, requireAuth, requireRole, verifyTelegramInitData } from "./auth.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// 1. AUTHENTICATION: PIN Login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { name, pin } = req.body;
    if (!name || !pin) return res.status(400).json({ error: "Name and PIN are required" });

    const [rows] = await pool.query(
      "SELECT id, restaurant_id, name, role, pin_hash, active FROM users WHERE name = ? LIMIT 1",
      [name.trim()]
    );
    const user = rows[0];
    if (!user || !user.active || !verifyPin(pin, user.pin_hash)) {
      return res.status(401).json({ error: "Invalid name or PIN" });
    }

    if (user.role !== "ADMIN" && user.restaurant_id) {
      const [restRows] = await pool.query("SELECT status FROM restaurants WHERE id = ?", [user.restaurant_id]);
      if (restRows[0]?.status !== "ACTIVE") {
        return res.status(403).json({ error: "Restaurant account is suspended" });
      }
    }

    const token = signUserToken(user);
    res.json({
      token,
      user: { id: user.id, restaurantId: user.restaurant_id, name: user.name, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Optional Telegram Mini App auto-login (if user.telegram_id is linked)
app.post("/api/auth/telegram", async (req, res) => {
  try {
    const tgUser = verifyTelegramInitData(req.body.initData, process.env.TELEGRAM_BOT_TOKEN);
    if (!tgUser) return res.status(401).json({ error: "Invalid Telegram initData" });

    const [rows] = await pool.query(
      "SELECT id, restaurant_id, name, role, active FROM users WHERE telegram_id = ? LIMIT 1",
      [String(tgUser.id)]
    );
    const user = rows[0];
    if (!user || !user.active) return res.status(404).json({ error: "Telegram account not linked to a staff user" });
    const token = signUserToken(user);
    res.json({ token, user: { id: user.id, restaurantId: user.restaurant_id, name: user.name, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. PLATFORM ADMIN (YOU): Manage restaurants & create Owner accounts
app.get("/api/admin/restaurants", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM restaurants ORDER BY created_at DESC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/restaurants", requireAuth, requireRole("ADMIN"), async (req, res) => {
  try {
    const { name, tinNumber = "", phone = "", ownerName = "Owner", ownerPin = "1234" } = req.body;
    const restId = crypto.randomUUID();
    const ownerId = crypto.randomUUID();
    await pool.query(
      "INSERT INTO restaurants (id, name, tin_number, phone, status) VALUES (?, ?, ?, ?, 'ACTIVE')",
      [restId, name, tinNumber, phone]
    );
    await pool.query(
      "INSERT INTO users (id, restaurant_id, name, role, pin_hash, active) VALUES (?, ?, ?, 'OWNER', ?, TRUE)",
      [ownerId, restId, ownerName, hashPin(ownerPin)]
    );
    res.status(201).json({ id: restId, name, tinNumber, phone, status: "ACTIVE", ownerName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. OWNER STAFF MANAGEMENT: Create Cashier or Waitress for own restaurant
app.post("/api/staff", requireAuth, requireRole("OWNER"), async (req, res) => {
  try {
    const { name, role, pin } = req.body;
    if (!["CASHIER", "WAITRESS"].includes(role)) {
      return res.status(400).json({ error: "Role must be CASHIER or WAITRESS" });
    }
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO users (id, restaurant_id, name, role, pin_hash, active) VALUES (?, ?, ?, ?, ?, TRUE)",
      [id, req.user.restaurantId, name, role, hashPin(pin)]
    );
    res.status(201).json({ id, restaurantId: req.user.restaurantId, name, role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. MENU: Authenticated staff read own restaurant menu; ONLY OWNER edits
app.get("/api/menu", requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, restaurant_id AS restaurantId, name_en AS nameEn, name_am AS nameAm, category, unit_price AS unitPrice, active FROM menu_items WHERE restaurant_id = ? ORDER BY category, name_am",
      [req.user.restaurantId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/menu", requireAuth, requireRole("OWNER"), async (req, res) => {
  try {
    const { nameEn = "", nameAm, category = "Food", unitPrice } = req.body;
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO menu_items (id, restaurant_id, name_en, name_am, category, unit_price, active) VALUES (?, ?, ?, ?, ?, ?, TRUE)",
      [id, req.user.restaurantId, nameEn || nameAm, nameAm, category, Number(unitPrice).toFixed(2)]
    );
    res.status(201).json({ id, restaurantId: req.user.restaurantId, nameEn: nameEn || nameAm, nameAm, category, unitPrice: Number(unitPrice), active: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. ቦኖ (BONO) & OFFLINE SYNC (ላክ): Scoped strictly to req.user.restaurantId
app.post("/api/bono/issue", requireAuth, requireRole("OWNER", "CASHIER"), async (req, res) => {
  try {
    const { shiftDate, waiterId, waiterName, startNumber, endNumber, issuedValue } = req.body;
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO bono_batches (id, restaurant_id, shift_date, waiter_id, waiter_name, start_number, end_number, issued_value, issued_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [id, req.user.restaurantId, shiftDate, waiterId, waiterName, Number(startNumber), Number(endNumber), Number(issuedValue || 0).toFixed(2), req.user.name]
    );
    res.status(201).json({ id, restaurantId: req.user.restaurantId, shiftDate, waiterId, waiterName, startNumber, endNumber, issuedValue });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/sync/sales", requireAuth, requireRole("WAITRESS", "CASHIER", "OWNER"), async (req, res) => {
  const { receipts = [] } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const syncedIds = [];
    for (const r of receipts) {
      await conn.query(
        `INSERT IGNORE INTO sales_receipts
         (id, restaurant_id, shift_date, waiter_id, waiter_name, table_number, bono_number, payment_method, channel, base_amount, service_amount, vat_amount, total_amount, includes_service, vat_on_service, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.id,
          req.user.restaurantId,
          r.shiftDate,
          req.user.userId,
          req.user.name,
          r.tableNumber || "",
          r.bonoNumber || "",
          r.paymentMethod || "CASH",
          r.channel || "WEB",
          Number(r.baseAmount).toFixed(2),
          Number(r.serviceAmount).toFixed(2),
          Number(r.vatAmount).toFixed(2),
          Number(r.totalAmount).toFixed(2),
          Boolean(r.includesService),
          Boolean(r.vatOnService),
          Number(r.createdAtMs || Date.now())
        ]
      );
      syncedIds.push(r.id);
    }
    await conn.commit();
    res.json({ syncedIds, count: syncedIds.length });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Bono Addis API running on port ${port}`));
