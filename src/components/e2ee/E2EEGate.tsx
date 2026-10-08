"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, Fingerprint, KeyRound, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { CardSpotlight } from "@/components/ui/card-spotlight";
import { LoaderOne } from "@/components/ui/loader";
import { useE2EEState } from "@/hooks/useE2EE";
import { commitKeys, hasPasskey, initE2EE, prepareKeys, unlockWithPasskey, unlockWithRecoveryCode, type PreparedKeys } from "@/lib/e2ee/keystore";
import { PasskeyUnsupportedError, passkeysAvailable } from "@/lib/e2ee/passkey";
import type { OwnKeysDTO } from "@/types/e2ee";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="thin-scrollbar flex min-h-0 flex-1 items-start justify-center overflow-y-auto bg-chat-surface px-4 py-10 sm:items-center">
      <CardSpotlight className="w-full max-w-lg p-6 sm:p-8">{children}</CardSpotlight>
    </div>
  );
}

function passkeyErrorMessage(err: unknown): string {
  if (err instanceof PasskeyUnsupportedError) return "This browser or device can't use passkeys for encryption. Use your recovery code instead.";
  if (err instanceof DOMException && err.name === "NotAllowedError") return "The passkey request was cancelled or timed out.";
  if (err instanceof DOMException && err.name === "InvalidStateError") return "A passkey for this account already exists on this device.";
  return err instanceof Error ? err.message : "Something went wrong";
}

/** Shows the recovery code once and makes the user confirm they saved it. */
export function RecoveryCodeStep({ prepared, onDone, busy, action = "Turn on encryption" }: { prepared: PreparedKeys; onDone: () => void; busy: boolean; action?: string }) {
  const [saved, setSaved] = useState(false);
  const user = useCurrentUser();
  const download = () => {
    const blob = new Blob(
      [`Pulse recovery code for @${user.username}\n\n${prepared.recoveryCode}\n\nKeep this somewhere safe. It unlocks your encrypted chats on a new device.\n`],
      { type: "text/plain" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pulse-recovery-code-${user.username}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound className="size-5 text-primary" /> Save your recovery code
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          If you lose your device{prepared.wrappedKeys.some((w) => w.type === "passkey") ? " or passkey" : ""}, this code is the only way to read your encrypted messages. We can&apos;t recover it for you.
        </p>
      </div>
      <div className="rounded-xl border border-border bg-muted px-4 py-5 text-center font-mono text-lg font-semibold tracking-widest break-all select-all sm:text-xl">
        {prepared.recoveryCode}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => void navigator.clipboard.writeText(prepared.recoveryCode).then(() => toast.success("Recovery code copied"))}
        >
          <Copy /> Copy
        </Button>
        <Button variant="outline" className="flex-1" onClick={download}>
          <Download /> Download
        </Button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
        I&apos;ve saved my recovery code somewhere safe (a password manager or written down).
      </label>
      <Button className="w-full" disabled={!saved || busy} onClick={onDone}>
        {busy && <Loader2 className="animate-spin" />} {action}
      </Button>
    </div>
  );
}

function SetupE2EE() {
  const user = useCurrentUser();
  const [prepared, setPrepared] = useState<PreparedKeys | null>(null);
  const [busy, setBusy] = useState<"passkey" | "code" | "commit" | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const canUsePasskeys = passkeysAvailable();

  const prepare = async (withPasskey: boolean) => {
    setBusy(withPasskey ? "passkey" : "code");
    setPasskeyError(null);
    try {
      setPrepared(await prepareKeys({ user, withPasskey }));
    } catch (err) {
      if (withPasskey) setPasskeyError(passkeyErrorMessage(err));
      else toast.error(err instanceof Error ? err.message : "Couldn't create keys");
    } finally {
      setBusy(null);
    }
  };

  const finish = async () => {
    if (!prepared) return;
    setBusy("commit");
    try {
      await commitKeys(prepared);
      toast.success("End-to-end encryption is on");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save your keys");
      setBusy(null);
    }
  };

  if (prepared) {
    return (
      <Frame>
        <RecoveryCodeStep prepared={prepared} onDone={() => void finish()} busy={busy === "commit"} />
      </Frame>
    );
  }

  return (
    <Frame>
      <div className="space-y-5">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <ShieldCheck className="size-6" />
        </span>
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Turn on end-to-end encryption</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Your messages and files are encrypted on this device before they&apos;re sent. Only you and the person you&apos;re talking to can read them — not Pulse, not our servers.
          </p>
        </div>
        <ul className="space-y-2 text-sm">
          <li className="flex gap-2">
            <Fingerprint className="mt-0.5 size-4 shrink-0 text-primary" /> A passkey (fingerprint, face or device PIN) unlocks your chats on your devices.
          </li>
          <li className="flex gap-2">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-primary" /> A recovery code lets you get back in if you lose a device.
          </li>
        </ul>
        {passkeyError && <p className="rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">{passkeyError}</p>}
        <div className="space-y-2">
          {canUsePasskeys && (
            <Button className="w-full" size="lg" onClick={() => void prepare(true)} disabled={busy !== null}>
              {busy === "passkey" ? <Loader2 className="animate-spin" /> : <Fingerprint />} Create a passkey
            </Button>
          )}
          <Button variant="outline" className="w-full" onClick={() => void prepare(false)} disabled={busy !== null}>
            {busy === "code" && <Loader2 className="animate-spin" />} Use a recovery code only
          </Button>
        </div>
      </div>
    </Frame>
  );
}

function UnlockE2EE({ keys }: { keys: OwnKeysDTO }) {
  const withPasskey = hasPasskey(keys) && passkeysAvailable();
  const [showCode, setShowCode] = useState(!withPasskey);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (unlock: () => Promise<void>, fallbackToCode = false) => {
    setBusy(true);
    setError(null);
    try {
      await unlock();
    } catch (err) {
      setError(fallbackToCode ? passkeyErrorMessage(err) : err instanceof Error ? err.message : "Couldn't unlock");
      if (fallbackToCode) setShowCode(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame>
      <div className="space-y-5">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <LockKeyhole className="size-6" />
        </span>
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Unlock your encrypted chats</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">Your messages are end-to-end encrypted. Unlock them on this device to continue.</p>
        </div>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {withPasskey && (
          <Button className="w-full" size="lg" onClick={() => void run(unlockWithPasskey, true)} disabled={busy}>
            {busy && !showCode ? <Loader2 className="animate-spin" /> : <Fingerprint />} Unlock with passkey
          </Button>
        )}
        {showCode ? (
          <form
            method="post"
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => unlockWithRecoveryCode(code));
            }}
          >
            <label htmlFor="recovery-code" className="text-sm font-medium">
              Recovery code
            </label>
            <input
              id="recovery-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              className="h-11 w-full rounded-lg border border-border bg-background px-3 font-mono tracking-wider uppercase outline-none focus:ring-2 focus:ring-ring/40"
            />
            <Button type="submit" variant={withPasskey ? "outline" : "default"} className="w-full" disabled={busy || code.replace(/[^a-z0-9]/gi, "").length < 24}>
              {busy && <Loader2 className="animate-spin" />} Unlock with recovery code
            </Button>
          </form>
        ) : (
          <button type="button" className="w-full text-center text-sm text-primary hover:underline" onClick={() => setShowCode(true)}>
            Use your recovery code instead
          </button>
        )}
        <p className="text-center text-xs text-muted-foreground">
          Lost both? You can{" "}
          <Link href="/settings/security" className="text-primary hover:underline">
            reset your encryption keys
          </Link>
          , but messages sent before the reset can&apos;t be recovered.
        </p>
      </div>
    </Frame>
  );
}

/** Chats are only shown once this device holds the unlocked encryption key. */
export function E2EEGate({ children }: { children: React.ReactNode }) {
  const state = useE2EEState();
  const user = useCurrentUser();

  switch (state.status) {
    case "unlocked":
      return <>{children}</>;
    case "loading":
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 bg-chat-surface" role="status">
          <LoaderOne />
          <p className="text-sm text-muted-foreground">Loading encryption keys…</p>
        </div>
      );
    case "error":
      return (
        <Frame>
          <p className="font-semibold">Couldn&apos;t load your encryption keys</p>
          <p className="mt-1 text-sm text-muted-foreground">{state.message}</p>
          <Button className="mt-4" onClick={() => void initE2EE(user.id)}>
            <Check /> Try again
          </Button>
        </Frame>
      );
    case "needs-setup":
      return <SetupE2EE />;
    case "locked":
      return <UnlockE2EE keys={state.keys} />;
  }
}
