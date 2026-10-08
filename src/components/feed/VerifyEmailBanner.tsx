"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Loader2, MailWarning } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/** Shown to users whose email isn't verified yet (posting requires it). */
export function VerifyEmailBanner({ className, reason = "to start posting" }: { className?: string; reason?: string }) {
  const user = useCurrentUser();
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const resend = useMutation({
    mutationFn: () => api<{ alreadyVerified: boolean; devUrl?: string }>("/api/auth/verify-email/resend", { method: "POST" }),
    onSuccess: (result) => {
      if (result.alreadyVerified) toast.success("Your email is already verified");
      else toast.success(`Verification email sent to ${user.email}`);
      setDevUrl(result.devUrl ?? null);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (user.emailVerified) return null;

  return (
    <div className={cn("rounded-2xl border border-warning/40 bg-warning/10 p-4", className)} role="status">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <MailWarning className="size-5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Verify your email {reason}</p>
          <p className="text-muted-foreground">
            We sent a link to <span className="font-medium text-foreground">{user.email}</span>. Open it to confirm your address.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => resend.mutate()} disabled={resend.isPending}>
          {resend.isPending && <Loader2 className="animate-spin" />} Resend email
        </Button>
      </div>
      {devUrl && (
        <a href={devUrl} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
          <ExternalLink className="size-3.5" /> Development mode: open the verification link
        </a>
      )}
    </div>
  );
}
