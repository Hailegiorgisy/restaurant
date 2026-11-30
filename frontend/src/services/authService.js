import { apiUrl } from "./apiConfig";

const STORAGE_KEY = "bonoaddis_demo_session_v6";

export const DEMO_PROFILES = [
  { id: "u-waiter-1", restaurantId: "rest-1", name: "ትግስት", role: "WAITRESS", stationCode: null, labelAm: "አስተናጋጅ (ትግስት)", labelEn: "Waitress (Tigist)" },
  { id: "u-st-kitchen", restaurantId: "rest-1", name: "ወጥ ቤት", role: "STATION", stationCode: "KITCHEN", labelAm: "ወጥ ቤት", labelEn: "Kitchen" },
  { id: "u-st-barista", restaurantId: "rest-1", name: "ባሪስታ", role: "STATION", stationCode: "BARISTA", labelAm: "ባሪስታ", labelEn: "Barista" },
  { id: "u-st-coffee", restaurantId: "rest-1", name: "ቡና ቤት", role: "STATION", stationCode: "COFFEE", labelAm: "ቡና ቤት", labelEn: "Coffee" },
  { id: "u-st-siga", restaurantId: "rest-1", name: "ስጋ ቤት", role: "STATION", stationCode: "SIGA_BET", labelAm: "ስጋ ቤት", labelEn: "Siga Bet" },
  { id: "u-st-rooms", restaurantId: "rest-1", name: "ክፍል", role: "STATION", stationCode: "ROOMS", labelAm: "ክፍል / ሆቴል", labelEn: "Hotel Rooms" },
  { id: "u-cashier-1", restaurantId: "rest-1", name: "Cashier", role: "CASHIER", stationCode: null, labelAm: "ገንዘብ ተቀባይ", labelEn: "Cashier" },
  { id: "u-owner-1", restaurantId: "rest-1", name: "Owner", role: "OWNER", stationCode: null, labelAm: "ባለቤት", labelEn: "Owner" },
  { id: "u-admin-1", restaurantId: null, name: "Admin", role: "ADMIN", stationCode: null, labelAm: "ዋና አስተዳዳሪ", labelEn: "Admin" }
];

export function getSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { token: null, user: DEMO_PROFILES[0] };
  } catch {
    return { token: null, user: DEMO_PROFILES[0] };
  }
}

export function getAuthHeaders() {
  const session = getSavedSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export async function loginDemoProfile(profile) {
  const localSession = { token: null, user: profile };
  try {
    const res = await fetch(apiUrl("/api/auth/demo-login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: profile.name, role: profile.role, stationCode: profile.stationCode })
    });
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return data;
    }
  } catch {
    // Offline fallback
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(localSession));
  return localSession;
}

export function logoutSession() {
  localStorage.removeItem(STORAGE_KEY);
}
