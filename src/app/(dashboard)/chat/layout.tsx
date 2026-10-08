import { ChatLayout } from "@/components/chat/ChatLayout";
import { E2EEGate } from "@/components/e2ee/E2EEGate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <E2EEGate>
      <ChatLayout>{children}</ChatLayout>
    </E2EEGate>
  );
}
