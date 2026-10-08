"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/client/api";
import { REPORT_REASONS } from "@/lib/validation/user";
import { cn } from "@/lib/utils";
import type { PublicUser } from "@/types";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive,
  pending,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideClose>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant={destructive ? "destructive" : "default"} onClick={onConfirm} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const REASON_LABELS: Record<(typeof REPORT_REASONS)[number], string> = {
  spam: "Spam or scam",
  harassment: "Harassment or bullying",
  inappropriate: "Inappropriate content",
  impersonation: "Pretending to be someone else",
  other: "Something else",
};

export function ReportDialog({
  user,
  open,
  onOpenChange,
  onReported,
}: {
  user: PublicUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReported: (alsoBlock: boolean) => void;
}) {
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>("spam");
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);

  const report = useMutation({
    mutationFn: () => api(`/api/users/${user.id}/report`, { body: { reason, details: details.trim() || undefined } }),
    onSuccess: () => {
      toast.success("Thanks — our team will review this report.");
      onReported(alsoBlock);
      onOpenChange(false);
      setDetails("");
    },
    onError: (err) => toast.error(errorMessage(err, "Couldn't send the report")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report @{user.username}</DialogTitle>
          <DialogDescription>Reports are confidential. {user.name} won&apos;t be told who reported them.</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-1.5">
          <legend className="mb-2 text-sm font-medium">What&apos;s going on?</legend>
          {REPORT_REASONS.map((value) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition",
                reason === value ? "border-primary bg-primary-soft" : "border-border hover:bg-accent",
              )}
            >
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="accent-[var(--primary)]" />
              {REASON_LABELS[value]}
            </label>
          ))}
        </fieldset>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder="Add details (optional)" aria-label="Details" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="size-4 accent-[var(--primary)]" />
          Also block @{user.username}
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => report.mutate()} disabled={report.isPending}>
            {report.isPending && <Loader2 className="animate-spin" />} Send report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
