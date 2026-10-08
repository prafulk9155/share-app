"use client";

import { MonitorPlay, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function IncomingScreenShareDialog({
  open,
  callerName,
  onAccept,
  onDecline,
}: {
  open: boolean;
  callerName: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onDecline()}>
      <DialogContent hideClose className="max-w-md border-border bg-popover/95 p-6 backdrop-blur-md">
        <DialogHeader className="items-center text-center">
          <div className="mb-2 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-8 ring-primary/5 animate-pulse">
            <MonitorPlay className="size-7" />
          </div>
          <DialogTitle className="text-xl font-bold">Incoming Screen Share</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{callerName}</span> wants to share their screen with you.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-4 flex flex-row items-center justify-center gap-3 sm:justify-center">
          <Button variant="outline" onClick={onDecline} className="flex-1 border-border/80 hover:bg-destructive/10 hover:text-destructive">
            <PhoneOff className="size-4 mr-2" /> Decline
          </Button>
          <Button variant="default" onClick={onAccept} className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md">
            <MonitorPlay className="size-4 mr-2" /> Accept & View
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
