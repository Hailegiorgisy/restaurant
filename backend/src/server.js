import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { pool } from "./db.js";

const app = express();
app.use(cors());
app.use(express.json());

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const role = (req.headers["x-user-role"] || "").toUpperCase();
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ error: `Forbidden: requires [${allowedRoles.join(", ")}]` });
    }
    next();
  };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/admin/restaurants", requireRole("ADMIN"), async (_req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM restaurants ORDER BY created_at DESC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/restaurants", requireRole("ADMIN"), async (req, res) => {
  try {
    const { name, tinNumber = "", phone = "" } = req.body;
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO restaurants (id, name, tin_number, phone, status) VALUES (?, ?, ?, ?, 'ACTIVE')",
      [id, name, tinNumber, phone]
    );
    res.status(201).json({ id, name, tinNumber, phone, status: "ACTIVE" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/menu", async (req, res) => {
  try {
    const restaurantId = req.query.restaurantId || "rest-1";
    const [rows] = await pool.query(
      "SELECT id, restaurant_id AS restaurantId, name_en AS nameEn, name_am AS nameAm, category, unit_price AS unitPrice, active FROM menu_items WHERE restaurant_id = ? ORDER BY category, name_am",
      [restaurantId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/menu", requireRole("OWNER"), async (req, res) => {
  try {
    const { restaurantId = "rest-1", nameEn = "", nameAm, category = "Food", unitPrice } = req.body;
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO menu_items (id, restaurant_id, name_en, name_am, category, unit_price, active) VALUES (?, ?, ?, ?, ?, ?, TRUE)",
      [id, restaurantId, nameEn || nameAm, nameAm, category, Number(unitPrice).toFixed(2)]
    );
    res.status(201).json({ id, restaurantId, nameEn: nameEn || nameAm, nameAm, category, unitPrice: Number(unitPrice), active: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/bono/issue", requireRole("OWNER", "CASHIER"), async (req, res) => {
  try {
    const { restaurantId = "rest-1", shiftDate, waiterId, waiterName, startNumber, endNumber, issuedValue, issuedBy } = req.body;
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO bono_batches (id, restaurant_id, shift_date, waiter_id, waiter_name, start_number, end_number, issued_value, issued_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [id, restaurantId, shiftDate, waiterId, waiterName, Number(startNumber), Number(endNumber), Number(issuedValue || 0).toFixed(2), issuedBy || "Owner"]
    );
    res.status(201).json({ id, restaurantId, shiftDate, waiterId, waiterName, startNumber, endNumber, issuedValue });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/sync/sales", async (req, res) => {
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
          r.restaurantId || "rest-1",
          r.shiftDate,
          r.waiterId,
          r.waiterName,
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
app.listen(port, () => console.log(`EthioVAT API running on port ${port}`));
