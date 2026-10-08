import type { Metadata } from "next";
import { SecuritySettings } from "@/components/settings/SecuritySettings";
import { SettingsFrame } from "@/components/settings/SettingsNav";

export const metadata: Metadata = { title: "Security" };

export default function SecurityPage() {
  return (
    <SettingsFrame title="Security" description="Your password and the devices signed in to your account.">
      <SecuritySettings />
    </SettingsFrame>
  );
}
