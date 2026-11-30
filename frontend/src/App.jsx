import React, { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { localDb, ensureDefaultData } from "./db/localDb";
import { calculateTotal } from "./utils/taxMath";
import { playOrderAlarm } from "./utils/alarmSound";
import { syncPendingData, checkForSoftwareUpdate } from "./services/syncService";
import { DEMO_PROFILES, getSavedSession, loginDemoProfile, getAuthHeaders } from "./services/authService";
import { apiUrl, CURRENT_APP_VERSION } from "./services/apiConfig";
import { isTelegramMiniApp, initTelegramMiniApp, triggerTelegramHaptic } from "./services/telegramBridge";
import { STRINGS } from "./i18n/strings";

const TODAY = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const [lang, setLang] = useState("am");
  const t = STRINGS[lang];

  const [session, setSession] = useState(() => getSavedSession());
  const [showRolePicker, setShowRolePicker] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [updateInfo, setUpdateInfo] = useState(null);

  const [selectedTableNo, setSelectedTableNo] = useState("1");
  const [selectedItemId, setSelectedItemId] = useState("m-5");
  const [saleQty, setSaleQty] = useState("1");
  const [orderNote, setOrderNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [includesService, setIncludesService] = useState(false);
  const [reqItemId, setReqItemId] = useState("m-5");
  const [reqQty, setReqQty] = useState("15");
  const [statusMsg, setStatusMsg] = useState("");

  const [alarmEnabled, setAlarmEnabled] = useState(true);
  const prevPendingStationRef = useRef(0);
  const prevReadyWaiterRef = useRef(0);

  const [stockStationCode, setStockStationCode] = useState("BARISTA");
  const [stockItemId, setStockItemId] = useState("m-5");
  const [stockQty, setStockQty] = useState("24");
  const [newStationAm, setNewStationAm] = useState("");
  const [newDish, setNewDish] = useState("");
  const [newDishStation, setNewDishStation] = useState("KITCHEN");
  const [newPrice, setNewPrice] = useState("");
  const [editPrices, setEditPrices] = useState({});
  const [waiterTarget, setWaiterTarget] = useState("ትግስት");
  const [allocItemId, setAllocItemId] = useState("m-5");
  const [allocQty, setAllocQty] = useState("10");
  const [newRestName, setNewRestName] = useState("");
  const [newRestTin, setNewRestTin] = useState("");

  const user = session?.user || DEMO_PROFILES[0];
  const role = user.role;
  const restaurantId = user.restaurantId || "rest-1";

  useEffect(() => {
    initTelegramMiniApp();
    ensureDefaultData();
    loginDemoProfile(user).then(setSession).catch(() => {});
    checkForSoftwareUpdate().then(setUpdateInfo);
    const onOnline = () => {
      setIsOnline(true);
      syncPendingData(restaurantId).catch(() => {});
      checkForSoftwareUpdate().then(setUpdateInfo);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const stations = useLiveQuery(() => localDb.stations.toArray(), []) || [];
  const menuItems = useLiveQuery(() => localDb.menuItems.toArray(), []) || [];
  const stationStock = useLiveQuery(() => localDb.stationStock.toArray(), []) || [];
  const allocations = useLiveQuery(() => localDb.bonoAllocations.toArray(), []) || [];
  const bonoRequests = useLiveQuery(() => localDb.bonoRequests.reverse().toArray(), []) || [];
  const tableSessions = useLiveQuery(() => localDb.tableSessions.toArray(), []) || [];
  const receipts = useLiveQuery(() => localDb.receipts.reverse().toArray(), []) || [];
  const restaurants = useLiveQuery(() => localDb.restaurants.toArray(), []) || [];

  const stationQueue = receipts.filter((r) => r.stationCode === user?.stationCode);
  const pendingStationCount = stationQueue.filter((r) => r.stationStatus === "PENDING").length;
  useEffect(() => {
    if (role === "STATION" && alarmEnabled && pendingStationCount > prevPendingStationRef.current) playOrderAlarm();
    prevPendingStationRef.current = pendingStationCount;
  }, [role, alarmEnabled, pendingStationCount]);

  const myReceipts = receipts.filter((r) => r.waiterName === user.name);
  const readyForWaiter = myReceipts.filter((r) => r.stationStatus === "DONE");
  useEffect(() => {
    if (role === "WAITRESS" && readyForWaiter.length > prevReadyWaiterRef.current) playOrderAlarm();
    prevReadyWaiterRef.current = readyForWaiter.length;
  }, [role, readyForWaiter.length]);

  const stationLabel = (code) => {
    const f = stations.find((s) => s.code === code);
    return f ? (lang === "am" ? f.nameAm : f.nameEn) : code;
  };

  const activeTableObj = tableSessions.find((tb) => tb.tableNo === selectedTableNo) || { tableNo: selectedTableNo, turnoverNo: 1, status: "FREE" };
  const selectedItem = menuItems.find((m) => m.id === selectedItemId) || menuItems[0];
  const calc = calculateTotal({ unitPrice: selectedItem?.unitPrice || 0, quantity: Number(saleQty || 1), includesService });
  const pendingCount = receipts.filter((r) => r.syncStatus === "PENDING").length + bonoRequests.filter((q) => q.syncStatus === "PENDING").length;

  async function switchDemoProfile(profile) {
    const auth = await loginDemoProfile(profile);
    setSession(auth);
    setShowRolePicker(false);
    setStatusMsg("");
  }

  async function saveOfflineSale(e) {
    e.preventDefault();
    if (!selectedItem || Number(saleQty) <= 0) return;
    await localDb.receipts.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterId: user.id,
      waiterName: user.name,
      tableNumber: selectedTableNo,
      turnoverNo: activeTableObj.turnoverNo || 1,
      menuItemId: selectedItem.id,
      itemLabel: lang === "am" ? selectedItem.nameAm : selectedItem.nameEn,
      orderNote: orderNote.trim(),
      quantity: Number(saleQty),
      unitPrice: selectedItem.unitPrice,
      stationCode: selectedItem.stationCode,
      stationStatus: "PENDING",
      paymentMethod,
      channel: isTelegramMiniApp() ? "TELEGRAM" : "WEB",
      ...calc,
      syncStatus: "PENDING",
      createdAtMs: Date.now()
    });
    if (activeTableObj.id) await localDb.tableSessions.update(activeTableObj.id, { status: "OCCUPIED" });
    setSaleQty("1");
    setOrderNote("");
    setStatusMsg(t.savedOffline);
    triggerTelegramHaptic("success");
  }

  async function closeTableTurnover() {
    if (!activeTableObj.id) return;
    const nextTurn = (activeTableObj.turnoverNo || 1) + 1;
    await localDb.tableSessions.update(activeTableObj.id, { status: "FREE", turnoverNo: nextTurn });
    setStatusMsg(`${t.tableLabel} ${selectedTableNo} → ${t.turnoverLabel} #${nextTurn}`);
  }

  async function handleRequestMoreBono(e) {
    e.preventDefault();
    const item = menuItems.find((m) => m.id === reqItemId) || menuItems[0];
    if (!item || Number(reqQty) <= 0) return;
    await localDb.bonoRequests.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterName: user.name,
      menuItemId: item.id,
      itemName: lang === "am" ? item.nameAm : item.nameEn,
      quantityRequested: Number(reqQty),
      status: "PENDING",
      syncStatus: "PENDING",
      createdAtMs: Date.now()
    });
    setStatusMsg(`${t.requestBonoTitle}: ${lang === "am" ? item.nameAm : item.nameEn} (+${reqQty})`);
  }

  async function approveBonoRequest(req) {
    await localDb.bonoAllocations.add({
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterName: req.waiterName,
      menuItemId: req.menuItemId,
      itemName: req.itemName,
      quantityIssued: Number(req.quantityRequested),
      isExtra: true
    });
    await localDb.bonoRequests.update(req.id, { status: "APPROVED", syncStatus: "SYNCED" });
    fetch(apiUrl(`/api/bono/requests/${req.id}/approve`), { method: "POST", headers: getAuthHeaders() }).catch(() => {});
  }

  async function markStationDone(id) {
    await localDb.receipts.update(id, { stationStatus: "DONE", syncStatus: "PENDING" });
    triggerTelegramHaptic("success");
  }

  async function handleSync() {
    try {
      const res = await syncPendingData(restaurantId);
      setStatusMsg(`${t.statusSynced}: ${res.synced}`);
    } catch (err) {
      setStatusMsg(err.message);
    }
  }

  async function handleGiveStationStock(e) {
    e.preventDefault();
    const item = menuItems.find((m) => m.id === stockItemId) || menuItems[0];
    if (!item || Number(stockQty) <= 0) return;
    const payload = {
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      stationCode: stockStationCode,
      menuItemId: item.id,
      itemName: lang === "am" ? item.nameAm : item.nameEn,
      quantityGiven: Number(stockQty)
    };
    await localDb.stationStock.add(payload);
    fetch(apiUrl("/api/station-stock"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify(payload)
    }).catch(() => {});
    setStatusMsg(`${stationLabel(stockStationCode)}: +${stockQty} ${payload.itemName}`);
  }

  async function handleUpdateMenuPrice(item) {
    const newVal = Number(editPrices[item.id] ?? item.unitPrice);
    if (newVal <= 0) return;
    await localDb.menuItems.update(item.id, { unitPrice: newVal });
    fetch(apiUrl(`/api/menu/${item.id}`), {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify({ unitPrice: newVal })
    }).catch(() => {});
    setStatusMsg(`${lang === "am" ? item.nameAm : item.nameEn} → ${newVal} ETB`);
  }

  async function handleAllocateBono(isExtra) {
    const item = menuItems.find((m) => m.id === allocItemId) || menuItems[0];
    if (!item || Number(allocQty) <= 0) return;
    const payload = {
      id: crypto.randomUUID(),
      restaurantId,
      shiftDate: TODAY(),
      waiterName: waiterTarget.trim(),
      menuItemId: item.id,
      itemName: lang === "am" ? item.nameAm : item.nameEn,
      quantityIssued: Number(allocQty),
      isExtra
    };
    await localDb.bonoAllocations.add(payload);
    fetch(apiUrl("/api/bono/allocate"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify(payload)
    }).catch(() => {});
    setStatusMsg(`${payload.itemName} (+${payload.quantityIssued})`);
  }

  async function handleAddStation(e) {
    e.preventDefault();
    if (!newStationAm.trim()) return;
    const cleanName = newStationAm.trim();
    const code = `ST_${Date.now()}`;
    await localDb.stations.add({ id: crypto.randomUUID(), restaurantId, code, nameAm: cleanName, nameEn: cleanName, active: true });
    setNewStationAm("");
  }

  async function handleAddMenuItem(e) {
    e.preventDefault();
    if (!newDish || Number(newPrice) <= 0) return;
    const item = { id: crypto.randomUUID(), restaurantId, nameEn: newDish, nameAm: newDish, stationCode: newDishStation, unitPrice: Number(newPrice), active: true };
    await localDb.menuItems.add(item);
    setNewDish("");
    setNewPrice("");
  }

  async function handleAddRestaurant(e) {
    e.preventDefault();
    if (!newRestName) return;
    await localDb.restaurants.add({ id: crypto.randomUUID(), name: newRestName, tinNumber: newRestTin, status: "ACTIVE" });
    setNewRestName("");
    setNewRestTin("");
  }

  const totalGivenAll = allocations.reduce((s, a) => s + Number(a.quantityIssued), 0);
  const totalSoldAll = receipts.reduce((s, r) => s + Number(r.quantity || 1), 0);
  const waiterDailyTotal = myReceipts.reduce((s, r) => s + r.totalAmount, 0);
  const activeTableOrders = myReceipts.filter((r) => r.tableNumber === selectedTableNo && (r.turnoverNo || 1) === (activeTableObj.turnoverNo || 1));

  return (
    <>
      <header className="app-header">
        <div className="container row space-between" style={{ padding: 0 }}>
          <div className="row">
            <img src="./logo.png" alt="Bono Addis" className="logo-img" />
            <div>
              <h2 style={{ margin: 0, fontSize: "18px" }}>{t.appTitle} <small style={{ fontSize: "11px", color: "var(--text-secondary)" }}>v{CURRENT_APP_VERSION}</small></h2>
              <small style={{ color: "var(--text-secondary)" }}>{user.name} • {t.roles[role]} • {isOnline ? t.onlineLabel : t.offlineLabel}</small>
            </div>
          </div>
          <div className="row">
            <button className="btn-chip" onClick={() => setShowRolePicker(!showRolePicker)}>{lang === "am" ? "ሚና ቀይር" : "Switch Role"}</button>
            <button className="btn-chip" onClick={() => setLang(lang === "am" ? "en" : "am")}>{lang === "am" ? "EN" : "አማ"}</button>
            <button className="btn-accent" onClick={handleSync}>{t.syncNow} ({pendingCount})</button>
          </div>
        </div>
      </header>

      <main className="container">
        {updateInfo && (
          <div className="update-banner row space-between">
            <div>
              <strong>{t.updateAvailable} (v{updateInfo.version})</strong>
              <div style={{ fontSize: "12.5px" }}>{updateInfo.notes}</div>
            </div>
            {isTelegramMiniApp() ? (
              <button className="btn-primary" onClick={() => window.location.reload()}>{t.updateNowBtn}</button>
            ) : (
              <a href={updateInfo.apkUrl} target="_blank" rel="noreferrer" className="btn-primary" style={{ textDecoration: "none", padding: "8px 12px", borderRadius: "10px" }}>{t.updateNowBtn}</a>
            )}
          </div>
        )}

        {showRolePicker && (
          <div className="card" style={{ borderColor: "var(--primary)" }}>
            <div className="row">
              {DEMO_PROFILES.map((p) => (
                <button key={p.id} className={user.id === p.id ? "btn-primary" : "btn-chip"} onClick={() => switchDemoProfile(p)}>
                  {lang === "am" ? p.labelAm : p.labelEn}
                </button>
              ))}
            </div>
          </div>
        )}

        {statusMsg && <div className="card" style={{ padding: "10px 14px" }}>{statusMsg}</div>}

        {role === "WAITRESS" && (
          <>
            {readyForWaiter.length > 0 && (
              <div className="card" style={{ borderColor: "var(--secondary)", background: "var(--secondary-container)" }}>
                <strong style={{ color: "var(--secondary)" }}>🔔 {t.readyOrdersTitle} ({readyForWaiter.length})</strong>
                {readyForWaiter.slice(0, 3).map((r) => (
                  <div key={r.id} style={{ fontSize: "13.5px" }}>{t.tableLabel} {r.tableNumber} — {r.itemLabel} ({r.quantity})</div>
                ))}
              </div>
            )}

            <div className="card">
              <div className="row space-between">
                <h3 style={{ margin: 0 }}>{t.tablesTitle}</h3>
                {activeTableObj.status === "OCCUPIED" && <button className="btn-danger" onClick={closeTableTurnover}>{t.closeTableBtn}</button>}
              </div>
              <div className="table-grid">
                {tableSessions.map((tb) => {
                  const tblSum = myReceipts.filter((r) => r.tableNumber === tb.tableNo && (r.turnoverNo || 1) === (tb.turnoverNo || 1)).reduce((s, r) => s + r.totalAmount, 0);
                  return (
                    <button key={tb.id} type="button" className={`table-tile ${tb.status === "OCCUPIED" ? "occupied" : ""} ${selectedTableNo === tb.tableNo ? "selected" : ""}`} onClick={() => setSelectedTableNo(tb.tableNo)}>
                      <div><strong>{t.tableLabel} {tb.tableNo}</strong></div>
                      <small style={{ color: "var(--text-secondary)" }}>{t.turnoverLabel} #{tb.turnoverNo || 1}</small>
                      <div style={{ fontSize: "12.5px", color: tb.status === "OCCUPIED" ? "var(--primary)" : "var(--secondary)" }}>{tb.status === "OCCUPIED" ? `${tblSum.toFixed(0)} ETB` : t.freeLabel}</div>
                    </button>
                  );
                })}
              </div>
              {activeTableOrders.length > 0 && (
                <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                  {activeTableOrders.map((o) => `${o.itemLabel} x${o.quantity} (${o.totalAmount} ETB)`).join(" • ")}
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>{t.waiterPos} — {t.tableLabel} {selectedTableNo}</h3>
              <form onSubmit={saveOfflineSale} className="row">
                <select value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)}>
                  {menuItems.filter((m) => m.active).map((m) => (
                    <option key={m.id} value={m.id}>{lang === "am" ? m.nameAm : m.nameEn} ({m.unitPrice} ETB)</option>
                  ))}
                </select>
                <input type="number" min="1" placeholder={t.qtyLabel} value={saleQty} onChange={(e) => setSaleQty(e.target.value)} />
                <input placeholder={t.orderNotePlaceholder} value={orderNote} onChange={(e) => setOrderNote(e.target.value)} style={{ flex: "1 1 100%" }} />
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="CASH">{t.payments.CASH}</option>
                  <option value="TELEBIRR">{t.payments.TELEBIRR}</option>
                  <option value="CBE_BIRR">{t.payments.CBE_BIRR}</option>
                </select>
                <label className="row" style={{ fontSize: "13.5px" }}>
                  <input type="checkbox" checked={includesService} onChange={(e) => setIncludesService(e.target.checked)} style={{ flex: "none" }} /> {t.serviceCharge}
                </label>
                <button type="submit" className="btn-primary" style={{ width: "100%" }}>{t.saveSale} — {calc.totalAmount.toFixed(2)} ETB</button>
              </form>
            </div>

            <div className="card">
              <div className="row space-between">
                <h3 style={{ margin: 0 }}>{t.myBonoBalance}</h3>
                <strong style={{ color: "var(--primary)" }}>{t.waiterDailyTotalTitle}: {waiterDailyTotal.toFixed(2)} ETB</strong>
              </div>
              <table>
                <thead><tr><th>{t.dishName}</th><th>{t.issuedCol}</th><th>{t.soldCol}</th><th>{t.remainingCol}</th></tr></thead>
                <tbody>
                  {menuItems.map((m) => {
                    const issued = allocations.filter((a) => a.waiterName === user.name && a.menuItemId === m.id).reduce((s, a) => s + Number(a.quantityIssued), 0);
                    const sold = myReceipts.filter((r) => r.menuItemId === m.id).reduce((s, r) => s + Number(r.quantity || 1), 0);
                    if (issued === 0 && sold === 0) return null;
                    return (
                      <tr key={m.id}>
                        <td>{lang === "am" ? m.nameAm : m.nameEn}</td>
                        <td>{issued}</td>
                        <td>{sold}</td>
                        <td><strong>{issued - sold}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <form onSubmit={handleRequestMoreBono} className="row" style={{ marginTop: 10 }}>
                <select value={reqItemId} onChange={(e) => setReqItemId(e.target.value)}>
                  {menuItems.map((m) => <option key={m.id} value={m.id}>{lang === "am" ? m.nameAm : m.nameEn}</option>)}
                </select>
                <input type="number" min="1" value={reqQty} onChange={(e) => setReqQty(e.target.value)} />
                <button type="submit" className="btn-accent">{t.requestBonoTitle}</button>
              </form>
            </div>
          </>
        )}

        {role === "STATION" && (
          <>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>{stationLabel(user.stationCode)} — {t.stationStoreTitle}</h3>
              <table>
                <thead><tr><th>{t.dishName}</th><th>{t.givenCol}</th><th>{t.servedCol}</th><th>{t.leftCol}</th></tr></thead>
                <tbody>
                  {menuItems.filter((m) => m.stationCode === user.stationCode).map((m) => {
                    const given = stationStock.filter((s) => s.stationCode === user.stationCode && s.menuItemId === m.id).reduce((sum, s) => sum + Number(s.quantityGiven), 0);
                    const served = stationQueue.filter((r) => r.menuItemId === m.id && r.stationStatus === "DONE").reduce((sum, r) => sum + Number(r.quantity || 1), 0);
                    return (
                      <tr key={m.id}>
                        <td>{lang === "am" ? m.nameAm : m.nameEn}</td>
                        <td>{given}</td>
                        <td>{served}</td>
                        <td><strong style={{ color: given - served <= 3 ? "var(--tertiary)" : "var(--secondary)" }}>{given - served}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="card">
              <div className="row space-between">
                <h3 style={{ margin: 0 }}>{t.stationQueueTitle}</h3>
                <button className="btn-chip" onClick={() => setAlarmEnabled(!alarmEnabled)}>{alarmEnabled ? t.soundOn : t.soundOff}</button>
              </div>
              <table>
                <thead><tr><th>{t.tableLabel}</th><th>{t.dishName}</th><th>{t.qtyLabel}</th><th></th></tr></thead>
                <tbody>
                  {stationQueue.map((r) => (
                    <tr key={r.id}>
                      <td>{t.tableLabel} {r.tableNumber} ({r.waiterName})</td>
                      <td><strong>{r.itemLabel}</strong>{r.orderNote && <div style={{ color: "var(--primary)", fontSize: "12.5px" }}>({r.orderNote})</div>}</td>
                      <td><strong>{r.quantity || 1}</strong></td>
                      <td>{r.stationStatus === "DONE" ? <span className="badge-synced">{t.doneLabel}</span> : <button className="btn-primary" onClick={() => markStationDone(r.id)}>{t.markDone}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {(role === "CASHIER" || role === "OWNER") && (
          <>
            {bonoRequests.filter((q) => q.status === "PENDING").length > 0 && (
              <div className="card" style={{ borderColor: "var(--primary)" }}>
                <h3 style={{ marginTop: 0, color: "var(--primary)" }}>{t.pendingRequestsTitle}</h3>
                {bonoRequests.filter((q) => q.status === "PENDING").map((rq) => (
                  <div key={rq.id} className="row space-between" style={{ padding: "6px 0" }}>
                    <span><strong>{rq.waiterName}</strong> → {rq.itemName} (+{rq.quantityRequested})</span>
                    <button className="btn-primary" onClick={() => approveBonoRequest(rq)}>{t.approveIssueBtn}</button>
                  </div>
                ))}
              </div>
            )}

            <div className="card">
              <div className="row space-between">
                <h3 style={{ margin: 0 }}>{t.issueBonoTitle}</h3>
                <small>{t.totalBonoGiven}: <strong>{totalGivenAll}</strong> | {t.totalBonoSold}: <strong>{totalSoldAll}</strong></small>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <input placeholder={t.roles.WAITRESS} value={waiterTarget} onChange={(e) => setWaiterTarget(e.target.value)} />
                <select value={allocItemId} onChange={(e) => setAllocItemId(e.target.value)}>
                  {menuItems.map((m) => <option key={m.id} value={m.id}>{lang === "am" ? m.nameAm : m.nameEn}</option>)}
                </select>
                <input type="number" min="1" placeholder={t.bonoQty} value={allocQty} onChange={(e) => setAllocQty(e.target.value)} />
                <button type="button" className="btn-primary" onClick={() => handleAllocateBono(false)}>{t.issueBonoBtn}</button>
                <button type="button" className="btn-accent" onClick={() => handleAllocateBono(true)}>{t.addExtraBonoBtn}</button>
              </div>
            </div>
          </>
        )}

        {role === "OWNER" && (
          <>
            <div className="card">
              <h3>{t.ownerStoreTitle}</h3>
              <form onSubmit={handleGiveStationStock} className="row">
                <select value={stockStationCode} onChange={(e) => setStockStationCode(e.target.value)}>
                  {stations.map((s) => <option key={s.code} value={s.code}>{lang === "am" ? s.nameAm : s.nameEn}</option>)}
                </select>
                <select value={stockItemId} onChange={(e) => setStockItemId(e.target.value)}>
                  {menuItems.map((m) => <option key={m.id} value={m.id}>{lang === "am" ? m.nameAm : m.nameEn}</option>)}
                </select>
                <input type="number" min="1" value={stockQty} onChange={(e) => setStockQty(e.target.value)} />
                <button type="submit" className="btn-primary">{t.giveStoreBtn}</button>
              </form>
            </div>

            <div className="card">
              <h3>{t.ownerMenuTitle}</h3>
              <form onSubmit={handleAddMenuItem} className="row" style={{ marginBottom: 12 }}>
                <input placeholder={t.dishName} value={newDish} onChange={(e) => setNewDish(e.target.value)} />
                <select value={newDishStation} onChange={(e) => setNewDishStation(e.target.value)}>
                  {stations.map((s) => <option key={s.code} value={s.code}>{lang === "am" ? s.nameAm : s.nameEn}</option>)}
                </select>
                <input type="number" step="0.01" placeholder={t.priceBirr} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                <button type="submit" className="btn-accent">{t.addMenuBtn}</button>
              </form>
              {menuItems.map((m) => (
                <div key={m.id} className="row space-between" style={{ padding: "5px 0", borderBottom: "1px dashed var(--receipt-dotted)" }}>
                  <span>{lang === "am" ? m.nameAm : m.nameEn} ({stationLabel(m.stationCode)})</span>
                  <div className="row">
                    <input type="number" step="0.01" style={{ width: 90, flex: "none" }} value={editPrices[m.id] ?? m.unitPrice} onChange={(e) => setEditPrices({ ...editPrices, [m.id]: e.target.value })} />
                    <button type="button" className="btn-chip" onClick={() => handleUpdateMenuPrice(m)}>{t.updatePriceBtn}</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <h3>{t.ownerStationsTitle}</h3>
              <form onSubmit={handleAddStation} className="row">
                <input placeholder={t.stationNameAm} value={newStationAm} onChange={(e) => setNewStationAm(e.target.value)} />
                <button type="submit" className="btn-primary">{t.addStationBtn}</button>
              </form>
            </div>
          </>
        )}

        {role === "ADMIN" && (
          <div className="card">
            <h3>{t.adminTitle}</h3>
            <form onSubmit={handleAddRestaurant} className="row">
              <input placeholder={t.restaurantName} value={newRestName} onChange={(e) => setNewRestName(e.target.value)} />
              <input placeholder={t.tinNo} value={newRestTin} onChange={(e) => setNewRestTin(e.target.value)} />
              <button type="submit" className="btn-primary">{t.addRestaurantBtn}</button>
            </form>
            <ul>{restaurants.map((r) => <li key={r.id}><strong>{r.name}</strong> — {r.status}</li>)}</ul>
          </div>
        )}
      </main>
    </>
  );
}
