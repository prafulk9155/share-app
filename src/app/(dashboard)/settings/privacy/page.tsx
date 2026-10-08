import type { Metadata } from "next";
import { PrivacySettings } from "@/components/settings/PrivacySettings";
import { SettingsFrame } from "@/components/settings/SettingsNav";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <SettingsFrame title="Privacy" description="Control who can find you, message you and see your status.">
      <PrivacySettings />
    </SettingsFrame>
  );
}
