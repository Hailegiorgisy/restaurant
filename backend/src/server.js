import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { pool } from "./db.js";
import { hashPin, verifyPin, signUserToken, requireAuth, requireRole } from "./auth.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/auth/login", async (req, res) => {
  try {
    const { name, pin } = req.body;
    const [rows] = await pool.query(
      "SELECT id, restaurant_id, name, role, station_code, pin_hash, active FROM users WHERE name = ? LIMIT 1",
      [(name || "").trim()]
    );
    const user = rows[0];
    if (!user || !user.active || !verifyPin(pin, user.pin_hash)) {
      return res.status(401).json({ error: "Invalid name or PIN" });
    }
    const token = signUserToken(user);
    res.json({
      token,
      user: { id: user.id, restaurantId: user.restaurant_id, name: user.name, role: user.role, stationCode: user.station_code }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/admin/restaurants", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  const [rows] = await pool.query("SELECT * FROM restaurants ORDER BY created_at DESC");
  res.json(rows);
});

app.post("/api/admin/restaurants", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const { name, tinNumber = "", phone = "", ownerName = "Owner", ownerPin = "1234" } = req.body;
  const restId = crypto.randomUUID();
  await pool.query("INSERT INTO restaurants (id, name, tin_number, phone, status) VALUES (?, ?, ?, ?, 'ACTIVE')", [restId, name, tinNumber, phone]);
  await pool.query("INSERT INTO users (id, restaurant_id, name, role, pin_hash, active) VALUES (?, ?, ?, 'OWNER', ?, TRUE)", [crypto.randomUUID(), restId, ownerName, hashPin(ownerPin)]);
  res.status(201).json({ id: restId, name, status: "ACTIVE" });
});

// DYNAMIC SERVICE STATIONS (Owner can add ስጋ ቤት, ክፍል, ስፓ, etc.)
app.get("/api/stations", requireAuth, async (req, res) => {
  const [rows] = await pool.query(
    "SELECT id, restaurant_id AS restaurantId, code, name_am AS nameAm, name_en AS nameEn, active FROM service_stations WHERE restaurant_id = ? AND active = TRUE",
    [req.user.restaurantId]
  );
  res.json(rows);
});

app.post("/api/stations", requireAuth, requireRole("OWNER"), async (req, res) => {
  const { nameAm, nameEn = "", staffPin = "8888" } = req.body;
  const id = crypto.randomUUID();
  const code = (nameEn || nameAm).toUpperCase().replace(/[^A-Z0-9]+/g, "_") || `ST_${Date.now()}`;
  await pool.query(
    "INSERT INTO service_stations (id, restaurant_id, code, name_am, name_en, active) VALUES (?, ?, ?, ?, ?, TRUE)",
    [id, req.user.restaurantId, code, nameAm, nameEn || nameAm]
  );
  // Automatically create a staff PIN login for the new station
  await pool.query(
    "INSERT INTO users (id, restaurant_id, name, role, station_code, pin_hash, active) VALUES (?, ?, ?, 'STATION', ?, ?, TRUE)",
    [crypto.randomUUID(), req.user.restaurantId, nameAm, code, hashPin(staffPin)]
  );
  res.status(201).json({ id, restaurantId: req.user.restaurantId, code, nameAm, nameEn: nameEn || nameAm, active: true });
});

app.get("/api/menu", requireAuth, async (req, res) => {
  const [rows] = await pool.query(
    "SELECT id, restaurant_id AS restaurantId, name_en AS nameEn, name_am AS nameAm, station_code AS stationCode, unit_price AS unitPrice, active FROM menu_items WHERE restaurant_id = ? ORDER BY station_code, name_am",
    [req.user.restaurantId]
  );
  res.json(rows);
});

app.post("/api/menu", requireAuth, requireRole("OWNER"), async (req, res) => {
  const { nameEn = "", nameAm, stationCode = "KITCHEN", unitPrice } = req.body;
  const id = crypto.randomUUID();
  await pool.query(
    "INSERT INTO menu_items (id, restaurant_id, name_en, name_am, station_code, unit_price, active) VALUES (?, ?, ?, ?, ?, ?, TRUE)",
    [id, req.user.restaurantId, nameEn || nameAm, nameAm, stationCode, Number(unitPrice).toFixed(2)]
  );
  res.status(201).json({ id, restaurantId: req.user.restaurantId, nameEn: nameEn || nameAm, nameAm, stationCode, unitPrice: Number(unitPrice), active: true });
});

app.post("/api/sync/sales", requireAuth, async (req, res) => {
  const { receipts = [] } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const syncedIds = [];
    for (const r of receipts) {
      await conn.query(
        `INSERT INTO sales_receipts
         (id, restaurant_id, shift_date, waiter_id, waiter_name, table_number, bono_number, station_code, station_status, item_label, payment_method, channel, base_amount, service_amount, vat_amount, total_amount, includes_service, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE station_status = VALUES(station_status)`,
        [
          r.id, req.user.restaurantId, r.shiftDate, r.waiterId || req.user.userId, r.waiterName || req.user.name,
          r.tableNumber || "", r.bonoNumber || "", r.stationCode || "KITCHEN", r.stationStatus || "PENDING", r.itemLabel || "",
          r.paymentMethod || "CASH", r.channel || "WEB", Number(r.baseAmount).toFixed(2), Number(r.serviceAmount).toFixed(2),
          Number(r.vatAmount).toFixed(2), Number(r.totalAmount).toFixed(2), Boolean(r.includesService), Number(r.createdAtMs || Date.now())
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
