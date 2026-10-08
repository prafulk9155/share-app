import { AlertCircle, Check, CheckCheck, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageStatus } from "@/types";

const LABELS: Record<MessageStatus, string> = {
  pending: "Sending…",
  failed: "Not sent",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
};

/** ✓ sent · ✓✓ delivered · ✓✓ (coloured) read */
export function MessageStatusIcon({ status, className, onBubble = false }: { status: MessageStatus; className?: string; onBubble?: boolean }) {
  const base = cn("size-3.5 shrink-0", className);
  const label = LABELS[status];
  switch (status) {
    case "pending":
      return <Clock className={cn(base, "opacity-70")} aria-label={label} />;
    case "failed":
      return <AlertCircle className={cn(base, "text-destructive")} aria-label={label} />;
    case "sent":
      return <Check className={cn(base, "opacity-80")} aria-label={label} />;
    case "delivered":
      return <CheckCheck className={cn(base, "opacity-80")} aria-label={label} />;
    case "read":
      return <CheckCheck className={cn(base, onBubble ? "text-read-receipt" : "text-primary")} aria-label={label} />;
  }
}
