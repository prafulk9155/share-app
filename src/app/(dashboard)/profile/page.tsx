import type { Metadata } from "next";
import { ProfileSettings } from "@/components/settings/ProfileSettings";
import { SettingsFrame } from "@/components/settings/SettingsNav";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <SettingsFrame title="Profile" description="How people see you on Pulse.">
      <ProfileSettings />
    </SettingsFrame>
  );
}
