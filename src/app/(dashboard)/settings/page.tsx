import type { Metadata } from "next";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { SettingsFrame } from "@/components/settings/SettingsNav";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <SettingsFrame title="General" description="Appearance and notifications.">
      <GeneralSettings />
    </SettingsFrame>
  );
}
