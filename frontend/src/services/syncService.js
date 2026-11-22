import { localDb } from "../db/localDb";
import { getAuthHeaders } from "./authService";
import { apiUrl } from "./apiConfig";

export async function syncPendingReceipts(restaurantId = "rest-1") {
  const headers = { "Content-Type": "application/json", ...getAuthHeaders() };
  const pending = await localDb.receipts.where("syncStatus").equals("PENDING").toArray();
  let synced = 0;

  if (pending.length > 0) {
    const res = await fetch(apiUrl("/api/sync/sales"), {
      method: "POST",
      headers,
      body: JSON.stringify({ receipts: pending })
    });
    if (!res.ok) throw new Error("Sync failed — sign in online first");
    const data = await res.json();
    await localDb.receipts.where("id").anyOf(data.syncedIds).modify({ syncStatus: "SYNCED" });
    synced = data.count;
  }

  const [menuRes, stRes] = await Promise.all([
    fetch(apiUrl("/api/menu"), { headers }),
    fetch(apiUrl("/api/stations"), { headers })
  ]);
  if (menuRes.ok) {
    const items = await menuRes.json();
    if (items.length > 0) {
      await localDb.menuItems.where("restaurantId").equals(restaurantId).delete();
      await localDb.menuItems.bulkAdd(items);
    }
  }
  if (stRes.ok) {
    const sts = await stRes.json();
    if (sts.length > 0) {
      await localDb.stations.where("restaurantId").equals(restaurantId).delete();
      await localDb.stations.bulkAdd(sts);
    }
  }
  return { synced };
}
