import Dexie from "dexie";

export const localDb = new Dexie("BonoAddisDB_v3");

localDb.version(1).stores({
  restaurants: "id, status",
  menuItems: "id, restaurantId, station, active",
  bonoBatches: "id, restaurantId, shiftDate, waiterId",
  receipts: "id, restaurantId, shiftDate, waiterId, station, stationStatus, syncStatus, createdAtMs"
});

export async function ensureDefaultData() {
  if ((await localDb.restaurants.count()) === 0) {
    await localDb.restaurants.add({ id: "rest-1", name: "Addis Taste Restaurant", tinNumber: "0012345678", status: "ACTIVE" });
  }
  if ((await localDb.menuItems.count()) === 0) {
    await localDb.menuItems.bulkAdd([
      { id: "m-1", restaurantId: "rest-1", nameEn: "Special Kitfo", nameAm: "ስፔሻል ክትፎ", station: "KITCHEN", unitPrice: 650, active: true },
      { id: "m-2", restaurantId: "rest-1", nameEn: "Doro Wat", nameAm: "ዶሮ ወጥ", station: "KITCHEN", unitPrice: 700, active: true },
      { id: "m-3", restaurantId: "rest-1", nameEn: "Draft Beer", nameAm: "ድራፍት ቢራ", station: "BARISTA", unitPrice: 120, active: true },
      { id: "m-4", restaurantId: "rest-1", nameEn: "Bottle Beer", nameAm: "ቢራ", station: "BARISTA", unitPrice: 130, active: true },
      { id: "m-5", restaurantId: "rest-1", nameEn: "Macchiato", nameAm: "ማኪያቶ", station: "COFFEE", unitPrice: 75, active: true },
      { id: "m-6", restaurantId: "rest-1", nameEn: "Buna", nameAm: "ቡና", station: "COFFEE", unitPrice: 50, active: true }
    ]);
  }
}

export async function getNextBonoNumber(restaurantId, shiftDate, waiterId) {
  const batches = await localDb.bonoBatches.where({ restaurantId, shiftDate, waiterId }).toArray();
  const startNum = batches.length > 0 ? batches[0].startNumber : 1;
  const usedCount = await localDb.receipts.where({ restaurantId, shiftDate, waiterId }).count();
  return `B-${String(startNum + usedCount).padStart(3, "0")}`;
}
