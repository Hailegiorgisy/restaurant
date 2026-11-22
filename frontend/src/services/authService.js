const STORAGE_KEY = "bonoaddis_auth_session_v3";

const OFFLINE_DEMO_USERS = [
  { id: "u-admin-1", restaurantId: null, name: "Admin", role: "ADMIN", pin: "9999" },
  { id: "u-owner-1", restaurantId: "rest-1", name: "Owner", role: "OWNER", pin: "1234" },
  { id: "u-cashier-1", restaurantId: "rest-1", name: "Cashier", role: "CASHIER", pin: "2222" },
  { id: "u-waiter-1", restaurantId: "rest-1", name: "ትግስት", role: "WAITRESS", pin: "0001" },
  { id: "u-kitchen-1", restaurantId: "rest-1", name: "ወጥ ቤት", role: "KITCHEN", pin: "3333" },
  { id: "u-barista-1", restaurantId: "rest-1", name: "ባሪስታ", role: "BARISTA", pin: "4444" },
  { id: "u-coffee-1", restaurantId: "rest-1", name: "ቡና ቤት", role: "COFFEE", pin: "5555" }
];

export function getSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getAuthHeaders() {
  const session = getSavedSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export async function loginWithPin(name, pin) {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), pin: pin.trim() })
    });
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, lastPin: pin.trim() }));
      return data;
    }
    if (res.status === 401 || res.status === 403) throw new Error("AUTH_FAILED");
  } catch (err) {
    if (err.message === "AUTH_FAILED") throw err;
    const cached = getSavedSession();
    if (cached && cached.user?.name === name.trim() && cached.lastPin === pin.trim()) return cached;
    const demo = OFFLINE_DEMO_USERS.find((u) => u.name === name.trim() && u.pin === pin.trim());
    if (demo) {
      const offlineSession = { token: null, user: { id: demo.id, restaurantId: demo.restaurantId, name: demo.name, role: demo.role }, lastPin: pin.trim() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(offlineSession));
      return offlineSession;
    }
    throw new Error("AUTH_FAILED");
  }
  throw new Error("AUTH_FAILED");
}

export function logoutSession() {
  localStorage.removeItem(STORAGE_KEY);
}
