"use client";

const STORAGE_KEY = "pulse:desktop-notifications";

/** Desktop notifications are opt-in and permission based. */
export function desktopNotificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function desktopNotificationsEnabled(): boolean {
  if (!desktopNotificationsSupported()) return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

export async function setDesktopNotifications(enabled: boolean): Promise<boolean> {
  if (!desktopNotificationsSupported()) return false;
  if (enabled && Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // storage unavailable (private mode) — preference just won't persist
  }
  return enabled;
}

export function showDesktopNotification(title: string, options: { body: string; tag: string; icon?: string | null; onClick: () => void }) {
  if (!desktopNotificationsEnabled()) return;
  try {
    const notification = new Notification(title, { body: options.body, tag: options.tag, icon: options.icon ?? undefined });
    notification.onclick = () => {
      window.focus();
      options.onClick();
      notification.close();
    };
  } catch {
    // Some platforms (e.g. Android Chrome) only allow notifications from a service worker.
  }
}
