import { localDb } from "../db/localDb";

export async function syncPendingReceipts(roleHeader = "WAITRESS", restaurantId = "rest-1") {
  const pending = await localDb.receipts.where("syncStatus").equals("PENDING").toArray();
  let synced = 0;
  if (pending.length > 0) {
    const res = await fetch("/api/sync/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": roleHeader },
      body: JSON.stringify({ receipts: pending })
    });
    if (!res.ok) throw new Error("Sync failed");
    const data = await res.json();
    await localDb.receipts.where("id").anyOf(data.syncedIds).modify({ syncStatus: "SYNCED" });
    synced = data.count;
  }
  const menuRes = await fetch(`/api/menu?restaurantId=${encodeURIComponent(restaurantId)}`);
  if (menuRes.ok) {
    const items = await menuRes.json();
    if (items.length > 0) {
      await localDb.menuItems.where("restaurantId").equals(restaurantId).delete();
      await localDb.menuItems.bulkAdd(items);
    }
  }
  return { synced };
}
