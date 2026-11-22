import React, { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { localDb, ensureDefaultData, getNextBonoNumber } from "./db/localDb";
import { calculateForward } from "./utils/taxMath";
import { syncPendingReceipts } from "./services/syncService";
import { getSavedSession, loginWithPin, logoutSession, getAuthHeaders } from "./services/authService";
import { isTelegramMiniApp, initTelegramMiniApp } from "./services/telegramBridge";
import { STRINGS } from "./i18n/strings";

const TODAY = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const [lang, setLang] = useState("am");
  const t = STRINGS[lang];

  const [session, setSession] = useState(() => getSavedSession());
  const [loginName, setLoginName] = useState("ትግስት");
  const [loginPin, setLoginPin] = useState("");
  const [loginError, setLoginError] = useState("");

  const [tableNo, setTableNo] = useState("");
  const [bonoNo, setBonoNo] = useState("B-001");
  const [stationCode, setStationCode] = useState("KITCHEN");
  const [itemLabel, setItemLabel] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [baseAmount, setBaseAmount] = useState("");
  const [includesService, setIncludesService] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");

  const [newStationAm, setNewStationAm] = useState("");
  const [newStationPin, setNewStationPin] = useState("8888");
  const [newDish, setNewDish] = useState("");
  const [newDishStation, setNewDishStation] = useState("KITCHEN");
  const [newPrice, setNewPrice] = useState("");
  const [waiterTarget, setWaiterTarget] = useState("ትግስት");
  const [startBono, setStartBono] = useState("1");
  const [endBono, setEndBono] = useState("50");
  const [bonoValue, setBonoValue] = useState("5000");
  const [newRestName, setNewRestName] = useState("");
  const [newRestTin, setNewRestTin] = useState("");

  const user = session?.user;
  const role = user?.role;
  const restaurantId = user?.restaurantId || "rest-1";

  useEffect(() => {
    initTelegramMiniApp();
    ensureDefaultData().then(() => {
      if (user?.name) getNextBonoNumber(restaurantId, TODAY(), user.name.toLowerCase()).then(setBonoNo);
    });
  }, [restaurantId, user?.name]);

  const stations = useLiveQuery(() => localDb.stations.toArray(), []) || [];
  const menuItems = useLiveQuery(() => localDb.menuItems.toArray(), []) || [];
  const receipts = useLiveQuery(() => localDb.receipts.reverse().toArray(), []) || [];
  const bonoBatches = useLiveQuery(() => localDb.bonoBatches.toArray(), []) || [];
  const restaurants = useLiveQuery(() => localDb.restaurants.toArray(), []) || [];

  const stationLabel = (code) => {
    const found = stations.find((s) => s.code === code);
    return found ? (lang === "am" ? found.nameAm : found.nameEn) : code;
  };

  const calc = calculateForward({ baseAmount: Number(baseAmount || 0), includesService });
  const pendingCount = receipts.filter((r) => r.syncStatus === "PENDING").length;
  const activeChannel = isTelegramMiniApp() ? "TELEGRAM" : "WEB";

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    try {
      const auth = await loginWithPin(loginName, loginPin);
      setSession(auth);
      setLoginPin("");
    } catch {
      setLoginError(t.authFailed);
    }
  }

  function handleLogout() {
    logoutSession();
    setSession(null);
    setStatusMsg("");
  }

  function pickMenuItem(m) {
    setBaseAmount(String((Number(baseAmount || 0) + m.unitPrice).toFixed(2)));
    setStationCode(m.stationCode || "KITCHEN");
    setItemLabel((prev) => (prev ? `${prev}, ${lang === "am" ? m.nameAm : m.nameEn}` : lang === "am" ? m.nameAm : m.nameEn));
  }

  async function saveOfflineSale(e) {
    e.preventDefault();
    if (calc.baseAmount <= 0) return;
    await localDb.receipts.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterId: user.id,
      waiterName: user.name,
      tableNumber: tableNo,
      bonoNumber: bonoNo,
      stationCode,
      stationStatus: "PENDING",
      itemLabel,
      paymentMethod,
      channel: activeChannel,
      ...calc,
      syncStatus: "PENDING",
      createdAtMs: Date.now()
    });
    setBaseAmount("");
    setItemLabel("");
    setStatusMsg(t.savedOffline);
    setBonoNo(await getNextBonoNumber(restaurantId, TODAY(), user.name.toLowerCase()));
  }

  async function markStationDone(id) {
    await localDb.receipts.update(id, { stationStatus: "DONE", syncStatus: "PENDING" });
  }

  async function handleSync() {
    try {
      const res = await syncPendingReceipts(restaurantId);
      setStatusMsg(`${t.statusSynced}: ${res.synced}`);
    } catch (err) {
      setStatusMsg(err.message);
    }
  }

  async function handleAddStation(e) {
    e.preventDefault();
    if (role !== "OWNER" || !newStationAm.trim()) return;
    const cleanName = newStationAm.trim();
    const code = `ST_${Date.now()}`;
    await localDb.stations.add({ id: crypto.randomUUID(), restaurantId, code, nameAm: cleanName, nameEn: cleanName, active: true });
    await localDb.staffUsers.add({ id: crypto.randomUUID(), restaurantId, name: cleanName, role: "STATION", stationCode: code, pin: newStationPin || "8888" });
    fetch("/api/stations", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify({ nameAm: cleanName, nameEn: cleanName, staffPin: newStationPin || "8888" })
    }).catch(() => {});
    setNewStationAm("");
  }

  async function handleAddMenuItem(e) {
    e.preventDefault();
    if (role !== "OWNER" || !newDish || Number(newPrice) <= 0) return;
    const item = { id: crypto.randomUUID(), restaurantId, nameEn: newDish, nameAm: newDish, stationCode: newDishStation, unitPrice: Number(newPrice), active: true };
    await localDb.menuItems.add(item);
    fetch("/api/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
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
      waiterId: waiterTarget.toLowerCase(),
      waiterName: waiterTarget,
      startNumber: Number(startBono),
      endNumber: Number(endBono),
      issuedValue: Number(bonoValue)
    });
  }

  async function handleAddRestaurant(e) {
    e.preventDefault();
    if (role !== "ADMIN" || !newRestName) return;
    await localDb.restaurants.add({ id: crypto.randomUUID(), name: newRestName, tinNumber: newRestTin, status: "ACTIVE" });
    setNewRestName("");
    setNewRestTin("");
  }

  if (!user) {
    return (
      <main className="container" style={{ maxWidth: 440, marginTop: 28 }}>
        <div className="card">
          <div className="row space-between" style={{ marginBottom: 12 }}>
            <div className="row">
              <img src="/logo.png" alt="Bono Addis" className="logo-img" />
              <h2 style={{ margin: 0 }}>{t.appTitle}</h2>
            </div>
            <button className="btn-chip" onClick={() => setLang(lang === "am" ? "en" : "am")}>
              {lang === "am" ? "English" : "አማርኛ"}
            </button>
          </div>
          <p style={{ color: "var(--text-secondary)", marginTop: 0 }}>{t.loginTitle}</p>
          <form onSubmit={handleLogin} className="row">
            <input placeholder={t.userName} value={loginName} onChange={(e) => setLoginName(e.target.value)} />
            <input type="password" inputMode="numeric" placeholder={t.pinCode} value={loginPin} onChange={(e) => setLoginPin(e.target.value)} />
            {loginError && <small style={{ color: "var(--tertiary)", width: "100%" }}>{loginError}</small>}
            <button type="submit" className="btn-primary" style={{ width: "100%" }}>{t.loginBtn}</button>
          </form>
          <small style={{ display: "block", marginTop: 12, color: "var(--text-secondary)" }}>
            Demo PINs — ትግስት: 0001 | ወጥ ቤት: 3333 | ባሪስታ: 4444 | ቡና ቤት: 5555 | ስጋ ቤት: 6666 | ክፍል: 7777 | Cashier: 2222 | Owner: 1234 | Admin: 9999
          </small>
        </div>
      </main>
    );
  }

  const isStationRole = role === "STATION";
  const stationQueue = receipts.filter((r) => r.stationCode === user.stationCode);
  const issuedForWaiter = bonoBatches.filter((b) => b.waiterName === user.name).reduce((s, b) => s + b.issuedValue, 0);
  const soldForWaiter = receipts.filter((r) => r.waiterName === user.name).reduce((s, r) => s + r.totalAmount, 0);

  return (
    <>
      <header className="app-header">
        <div className="container row space-between" style={{ padding: 0 }}>
          <div className="row">
            <img src="/logo.png" alt="Bono Addis" className="logo-img" />
            <div>
              <h2 style={{ margin: 0, fontSize: "18px" }}>{t.appTitle}</h2>
              <small style={{ color: "var(--text-secondary)" }}>{user.name} • {t.roles[role]}</small>
            </div>
          </div>
          <div className="row">
            <button className="btn-chip" onClick={() => setLang(lang === "am" ? "en" : "am")}>
              {lang === "am" ? "EN" : "አማ"}
            </button>
            <button className="btn-accent" onClick={handleSync}>
              {t.syncNow} ({pendingCount})
            </button>
            <button className="btn-chip" onClick={handleLogout}>{t.logoutBtn}</button>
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

        {isStationRole && (
          <div className="card">
            <h3>{stationLabel(user.stationCode)} — {t.stationQueueTitle}</h3>
            <table>
              <thead>
                <tr><th>{t.bonoNo}</th><th>{t.roles.WAITRESS}</th><th>{t.dishName}</th><th></th></tr>
              </thead>
              <tbody>
                {stationQueue.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.bonoNumber}</strong></td>
                    <td>{r.waiterName} ({r.tableNumber || "-"})</td>
                    <td>{r.itemLabel || `${r.totalAmount.toFixed(2)} ETB`}</td>
                    <td>
                      {r.stationStatus === "DONE" ? (
                        <span className="badge-synced">{t.doneLabel}</span>
                      ) : (
                        <button className="btn-primary" onClick={() => markStationDone(r.id)}>{t.markDone}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {role === "WAITRESS" && (
          <div className="card">
            <div className="row space-between">
              <h3 style={{ margin: 0 }}>{t.waiterPos}</h3>
              <small style={{ color: "var(--text-secondary)" }}>{t.remainingBono}: <strong>{Math.max(0, issuedForWaiter - soldForWaiter).toFixed(2)}</strong></small>
            </div>
            <div className="row" style={{ margin: "12px 0" }}>
              {menuItems.filter((m) => m.active).map((m) => (
                <button key={m.id} className="btn-chip" onClick={() => pickMenuItem(m)}>
                  + {lang === "am" ? m.nameAm : m.nameEn} ({m.unitPrice})
                </button>
              ))}
            </div>
            <form onSubmit={saveOfflineSale} className="row">
              <input placeholder={t.tableNo} value={tableNo} onChange={(e) => setTableNo(e.target.value)} />
              <input placeholder={t.bonoNo} value={bonoNo} onChange={(e) => setBonoNo(e.target.value)} />
              <select value={stationCode} onChange={(e) => setStationCode(e.target.value)}>
                {stations.filter((s) => s.active).map((s) => (
                  <option key={s.code} value={s.code}>{lang === "am" ? s.nameAm : s.nameEn}</option>
                ))}
              </select>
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
        )}

        {(role === "CASHIER" || role === "OWNER") && (
          <>
            <div className="card">
              <h3>{t.reconcileTitle}</h3>
              <table>
                <thead>
                  <tr><th>{t.roles.STATION}</th><th>{t.bonoNo}</th><th>{t.doneLabel}</th><th>{t.totalBill}</th></tr>
                </thead>
                <tbody>
                  {stations.filter((s) => s.active).map((st) => {
                    const list = receipts.filter((r) => r.stationCode === st.code);
                    const done = list.filter((r) => r.stationStatus === "DONE").length;
                    const sum = list.reduce((s, r) => s + r.totalAmount, 0);
                    return (
                      <tr key={st.code}>
                        <td><strong>{lang === "am" ? st.nameAm : st.nameEn}</strong></td>
                        <td>{list.length}</td>
                        <td>{done} / {list.length}</td>
                        <td><strong>{sum.toFixed(2)} ETB</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="card">
              <h3>{t.issueBonoTitle}</h3>
              <form onSubmit={handleIssueBono} className="row">
                <input placeholder={t.roles.WAITRESS} value={waiterTarget} onChange={(e) => setWaiterTarget(e.target.value)} />
                <input type="number" placeholder={t.startBono} value={startBono} onChange={(e) => setStartBono(e.target.value)} />
                <input type="number" placeholder={t.endBono} value={endBono} onChange={(e) => setEndBono(e.target.value)} />
                <input type="number" placeholder={t.bonoValue} value={bonoValue} onChange={(e) => setBonoValue(e.target.value)} />
                <button type="submit" className="btn-primary">{t.issueBonoBtn}</button>
              </form>
            </div>
          </>
        )}

        {role === "OWNER" && (
          <>
            <div className="card">
              <h3>{t.ownerStationsTitle}</h3>
              <form onSubmit={handleAddStation} className="row">
                <input placeholder={t.stationNameAm} value={newStationAm} onChange={(e) => setNewStationAm(e.target.value)} />
                <input placeholder={t.stationPin} value={newStationPin} onChange={(e) => setNewStationPin(e.target.value)} />
                <button type="submit" className="btn-primary">{t.addStationBtn}</button>
              </form>
            </div>

            <div className="card">
              <h3>{t.ownerMenuTitle}</h3>
              <form onSubmit={handleAddMenuItem} className="row">
                <input placeholder={t.dishName} value={newDish} onChange={(e) => setNewDish(e.target.value)} />
                <select value={newDishStation} onChange={(e) => setNewDishStation(e.target.value)}>
                  {stations.filter((s) => s.active).map((s) => (
                    <option key={s.code} value={s.code}>{lang === "am" ? s.nameAm : s.nameEn}</option>
                  ))}
                </select>
                <input type="number" step="0.01" placeholder={t.priceBirr} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                <button type="submit" className="btn-accent">{t.addMenuBtn}</button>
              </form>
            </div>
          </>
        )}

        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t.receiptsLog}</h3>
          <table>
            <thead>
              <tr><th>{t.roles.WAITRESS}</th><th>{t.bonoNo}</th><th>{t.roles.STATION}</th><th>{t.totalBill}</th><th>{t.syncNow}</th></tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td>{r.waiterName}</td>
                  <td>{r.bonoNumber}</td>
                  <td>{stationLabel(r.stationCode)}</td>
                  <td><strong>{r.totalAmount.toFixed(2)}</strong></td>
                  <td><span className={r.syncStatus === "PENDING" ? "badge-pending" : "badge-synced"}>{r.syncStatus === "PENDING" ? t.statusPending : t.statusSynced}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
