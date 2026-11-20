import { localDb } from "../db/localDb";
import { getAuthHeaders } from "./authService";

export async function syncPendingReceipts(restaurantId = "rest-1") {
  const headers = { "Content-Type": "application/json", ...getAuthHeaders() };
  const pending = await localDb.receipts.where("syncStatus").equals("PENDING").toArray();
  let synced = 0;

  if (pending.length > 0) {
    const res = await fetch("/api/sync/sales", {
      method: "POST",
      headers,
      body: JSON.stringify({ receipts: pending })
    });
    if (!res.ok) throw new Error("Sync failed — sign in online first");
    const data = await res.json();
    await localDb.receipts.where("id").anyOf(data.syncedIds).modify({ syncStatus: "SYNCED" });
    synced = data.count;
  }

  const menuRes = await fetch("/api/menu", { headers });
  if (menuRes.ok) {
    const items = await menuRes.json();
    if (items.length > 0) {
      await localDb.menuItems.where("restaurantId").equals(restaurantId).delete();
      await localDb.menuItems.bulkAdd(items);
    }
  }
  return { synced };
}
