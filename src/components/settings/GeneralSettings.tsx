"use client";

import { useState, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { desktopNotificationsEnabled, desktopNotificationsSupported, setDesktopNotifications } from "@/lib/client/notify";
import { cn } from "@/lib/utils";
import { SettingRow, SettingsCard } from "./SettingsNav";

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function GeneralSettings() {
  const { theme, setTheme } = useTheme();
  // true on the client, false during SSR (theme and permissions are browser-only).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [desktopChoice, setDesktop] = useState<boolean | null>(null);
  const supported = mounted && desktopNotificationsSupported();
  const desktop = desktopChoice ?? (mounted && desktopNotificationsEnabled());

  return (
    <div className="space-y-6">
      <SettingsCard title="Appearance">
        <div className="grid grid-cols-3 gap-3 py-4" role="radiogroup" aria-label="Theme">
          {THEMES.map(({ value, label, icon: Icon }) => {
            const active = mounted && (theme ?? "system") === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition",
                  active ? "border-primary bg-primary-soft text-foreground" : "border-border text-muted-foreground hover:bg-accent",
                )}
              >
                <Icon className="size-5" />
                {label}
              </button>
            );
          })}
        </div>
      </SettingsCard>

      <SettingsCard title="Notifications">
        <SettingRow
          title="Desktop notifications"
          description={
            supported
              ? "Show a system notification for new messages while Pulse is in the background."
              : "Your browser doesn't support desktop notifications."
          }
        >
          <Switch
            checked={desktop}
            disabled={!supported}
            aria-label="Desktop notifications"
            onCheckedChange={async (checked) => {
              const enabled = await setDesktopNotifications(checked);
              setDesktop(enabled);
              if (checked && !enabled) toast.error("Notifications are blocked in your browser settings.");
            }}
          />
        </SettingRow>
        <SettingRow title="In-app notifications" description="A toast appears when a message arrives in another conversation. Always on.">
          <Switch checked disabled aria-label="In-app notifications" />
        </SettingRow>
      </SettingsCard>
    </div>
  );
}
