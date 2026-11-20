import React, { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { localDb, ensureDefaultData, getNextBonoNumber } from "./db/localDb";
import { calculateForward } from "./utils/taxMath";
import { syncPendingReceipts } from "./services/syncService";
import { isTelegramMiniApp, initTelegramMiniApp } from "./services/telegramBridge";
import { STRINGS } from "./i18n/strings";

const TODAY = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const [lang, setLang] = useState("am");
  const t = STRINGS[lang];

  const [role, setRole] = useState("WAITRESS");
  const [restaurantId] = useState("rest-1");
  const [waiterName, setWaiterName] = useState("ትግስት");
  const [tableNo, setTableNo] = useState("");
  const [bonoNo, setBonoNo] = useState("B-001");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [baseAmount, setBaseAmount] = useState("");
  const [includesService, setIncludesService] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");

  const [newDish, setNewDish] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [startBono, setStartBono] = useState("1");
  const [endBono, setEndBono] = useState("50");
  const [bonoValue, setBonoValue] = useState("5000");
  const [newRestName, setNewRestName] = useState("");
  const [newRestTin, setNewRestTin] = useState("");

  useEffect(() => {
    const tgUser = initTelegramMiniApp();
    if (tgUser?.first_name) setWaiterName(tgUser.first_name);
    ensureDefaultData().then(() =>
      getNextBonoNumber(restaurantId, TODAY(), waiterName.toLowerCase()).then(setBonoNo)
    );
  }, [restaurantId]);

  const menuItems = useLiveQuery(() => localDb.menuItems.toArray(), []) || [];
  const receipts = useLiveQuery(() => localDb.receipts.reverse().toArray(), []) || [];
  const bonoBatches = useLiveQuery(() => localDb.bonoBatches.toArray(), []) || [];
  const restaurants = useLiveQuery(() => localDb.restaurants.toArray(), []) || [];

  const calc = calculateForward({ baseAmount: Number(baseAmount || 0), includesService });
  const pendingCount = receipts.filter((r) => r.syncStatus === "PENDING").length;
  const activeChannel = isTelegramMiniApp() ? "TELEGRAM" : "WEB";

  async function saveOfflineSale(e) {
    e.preventDefault();
    if (calc.baseAmount <= 0) return;
    await localDb.receipts.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterId: waiterName.toLowerCase(),
      waiterName,
      tableNumber: tableNo,
      bonoNumber: bonoNo,
      paymentMethod,
      channel: activeChannel,
      ...calc,
      syncStatus: "PENDING",
      createdAtMs: Date.now()
    });
    setBaseAmount("");
    setStatusMsg(t.savedOffline);
    setBonoNo(await getNextBonoNumber(restaurantId, TODAY(), waiterName.toLowerCase()));
  }

  async function handleSync() {
    try {
      const res = await syncPendingReceipts(role, restaurantId);
      setStatusMsg(`${t.statusSynced}: ${res.synced}`);
    } catch (err) {
      setStatusMsg(err.message);
    }
  }

  async function copyReceiptSummary() {
    const text = `${t.appTitle} | ${t.bonoNo}: ${bonoNo}\n${t.basePrice}: ${calc.baseAmount.toFixed(2)}\n${t.serviceCharge}: ${calc.serviceAmount.toFixed(2)}\n${t.vat15}: ${calc.vatAmount.toFixed(2)}\n${t.totalBill}: ${calc.totalAmount.toFixed(2)} ETB`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    setStatusMsg(lang === "am" ? "ደረሰኙ ተቀድቷል።" : "Receipt copied.");
  }

  async function handleAddMenuItem(e) {
    e.preventDefault();
    if (role !== "OWNER" || !newDish || Number(newPrice) <= 0) return;
    const item = { id: crypto.randomUUID(), restaurantId, nameEn: newDish, nameAm: newDish, category: "Food", unitPrice: Number(newPrice), active: true };
    await localDb.menuItems.add(item);
    fetch("/api/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "OWNER" },
      body: JSON.stringify(item)
    }).catch(() => {});
    setNewDish("");
    setNewPrice("");
  }

  async function handleIssueBono(e) {
    e.preventDefault();
    if (role !== "OWNER" && role !== "CASHIER") return;
    await localDb.bonoBatches.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterId: waiterName.toLowerCase(),
      waiterName,
      startNumber: Number(startBono),
      endNumber: Number(endBono),
      issuedValue: Number(bonoValue)
    });
    setBonoNo(await getNextBonoNumber(restaurantId, TODAY(), waiterName.toLowerCase()));
  }

  async function handleAddRestaurant(e) {
    e.preventDefault();
    if (role !== "ADMIN" || !newRestName) return;
    await localDb.restaurants.add({ id: crypto.randomUUID(), name: newRestName, tinNumber: newRestTin, status: "ACTIVE" });
    setNewRestName("");
    setNewRestTin("");
  }

  const issuedForWaiter = bonoBatches.filter((b) => b.waiterName === waiterName).reduce((s, b) => s + b.issuedValue, 0);
  const soldForWaiter = receipts.filter((r) => r.waiterName === waiterName).reduce((s, r) => s + r.totalAmount, 0);

  return (
    <>
      <header className="app-header">
        <div className="container row space-between" style={{ padding: 0 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "19px" }}>{t.appTitle}</h2>
            <small style={{ color: "var(--text-secondary)" }}>{t.subtitle}</small>
          </div>
          <div className="row">
            <button className="btn-chip" onClick={() => setLang(lang === "am" ? "en" : "am")}>
              {lang === "am" ? "English" : "አማርኛ"}
            </button>
            <button className="btn-accent" onClick={handleSync}>
              {t.syncNow} ({pendingCount})
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {statusMsg && <div className="card" style={{ padding: "10px 14px" }}>{statusMsg}</div>}

        {role === "ADMIN" && (
          <div className="card">
            <h3>{t.adminTitle}</h3>
            <form onSubmit={handleAddRestaurant} className="row">
              <input placeholder={t.restaurantName} value={newRestName} onChange={(e) => setNewRestName(e.target.value)} />
              <input placeholder={t.tinNo} value={newRestTin} onChange={(e) => setNewRestTin(e.target.value)} />
              <button type="submit" className="btn-primary">{t.addRestaurantBtn}</button>
            </form>
            <ul>
              {restaurants.map((r) => <li key={r.id}><strong>{r.name}</strong> (TIN: {r.tinNumber || "-"}) — {r.status}</li>)}
            </ul>
          </div>
        )}

        {role === "WAITRESS" && (
          <>
            <div className="card">
              <div className="row space-between">
                <h3 style={{ margin: 0 }}>{t.waiterPos} ({waiterName})</h3>
                <small style={{ color: "var(--text-secondary)" }}>{t.remainingBono}: <strong>{Math.max(0, issuedForWaiter - soldForWaiter).toFixed(2)}</strong></small>
              </div>
              <div className="row" style={{ margin: "12px 0" }}>
                {menuItems.filter((m) => m.active).map((m) => (
                  <button key={m.id} className="btn-chip" onClick={() => setBaseAmount(String((Number(baseAmount || 0) + m.unitPrice).toFixed(2)))}>
                    + {lang === "am" ? m.nameAm : m.nameEn} ({m.unitPrice})
                  </button>
                ))}
              </div>
              <form onSubmit={saveOfflineSale} className="row">
                <input placeholder={t.tableNo} value={tableNo} onChange={(e) => setTableNo(e.target.value)} />
                <input placeholder={t.bonoNo} value={bonoNo} onChange={(e) => setBonoNo(e.target.value)} />
                <input type="number" step="0.01" placeholder={t.basePrice} value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} />
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="CASH">{t.payments.CASH}</option>
                  <option value="TELEBIRR">{t.payments.TELEBIRR}</option>
                  <option value="CBE_BIRR">{t.payments.CBE_BIRR}</option>
                </select>
                <label className="row" style={{ fontSize: "13.5px" }}>
                  <input type="checkbox" checked={includesService} onChange={(e) => setIncludesService(e.target.checked)} style={{ flex: "none" }} /> {t.serviceCharge}
                </label>
                <button type="submit" className="btn-primary" style={{ width: "100%" }}>
                  {t.saveSale} — {calc.totalAmount.toFixed(2)} ETB
                </button>
              </form>
            </div>

            <div className="receipt-card">
              <div className="row space-between">
                <strong>{t.bonoNo}: {bonoNo}</strong>
                <button className="btn-chip" onClick={copyReceiptSummary}>{lang === "am" ? "ቅዳ" : "Copy"}</button>
              </div>
              <hr className="receipt-divider" />
              <div className="row space-between"><span>{t.basePrice}</span><span>{calc.baseAmount.toFixed(2)}</span></div>
              <div className="row space-between"><span>{t.serviceCharge}</span><span>{calc.serviceAmount.toFixed(2)}</span></div>
              <div className="row space-between"><span>{t.vat15}</span><span>{calc.vatAmount.toFixed(2)}</span></div>
              <hr className="receipt-divider" />
              <div className="row space-between" style={{ fontSize: "17px" }}>
                <strong>{t.totalBill}</strong>
                <strong style={{ color: "var(--primary)" }}>{calc.totalAmount.toFixed(2)} ETB</strong>
              </div>
            </div>
          </>
        )}

        {(role === "CASHIER" || role === "OWNER") && (
          <div className="card">
            <h3>{t.issueBonoTitle}</h3>
            <form onSubmit={handleIssueBono} className="row">
              <input placeholder={t.roles.WAITRESS} value={waiterName} onChange={(e) => setWaiterName(e.target.value)} />
              <input type="number" placeholder={t.startBono} value={startBono} onChange={(e) => setStartBono(e.target.value)} />
              <input type="number" placeholder={t.endBono} value={endBono} onChange={(e) => setEndBono(e.target.value)} />
              <input type="number" placeholder={t.bonoValue} value={bonoValue} onChange={(e) => setBonoValue(e.target.value)} />
              <button type="submit" className="btn-primary">{t.issueBonoBtn}</button>
            </form>
          </div>
        )}

        {role === "OWNER" && (
          <div className="card">
            <h3>{t.ownerMenuTitle}</h3>
            <form onSubmit={handleAddMenuItem} className="row">
              <input placeholder={t.dishName} value={newDish} onChange={(e) => setNewDish(e.target.value)} />
              <input type="number" step="0.01" placeholder={t.priceBirr} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
              <button type="submit" className="btn-accent">{t.addMenuBtn}</button>
            </form>
          </div>
        )}

        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t.receiptsLog}</h3>
          <table>
            <thead>
              <tr><th>{t.roles.WAITRESS}</th><th>{t.bonoNo}</th><th>{t.paymentMethod}</th><th>{t.totalBill}</th><th>{t.syncNow}</th></tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td>{r.waiterName}</td>
                  <td>{r.bonoNumber}</td>
                  <td>{t.payments[r.paymentMethod] || r.paymentMethod}</td>
                  <td><strong>{r.totalAmount.toFixed(2)}</strong></td>
                  <td><span className={r.syncStatus === "PENDING" ? "badge-pending" : "badge-synced"}>{r.syncStatus === "PENDING" ? t.statusPending : t.statusSynced}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>

      <nav className="bottom-nav">
        {["WAITRESS", "CASHIER", "OWNER", "ADMIN"].map((r) => (
          <button key={r} className={`nav-btn ${role === r ? "active" : ""}`} onClick={() => setRole(r)}>
            {t.roles[r]}
          </button>
        ))}
      </nav>
    </>
  );
}
