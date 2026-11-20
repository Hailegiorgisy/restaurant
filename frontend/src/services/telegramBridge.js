export function isTelegramMiniApp() {
  return typeof window !== "undefined" && Boolean(window.Telegram?.WebApp?.initData);
}

export function initTelegramMiniApp() {
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
    return tg.initDataUnsafe?.user || null;
  }
  return null;
}
