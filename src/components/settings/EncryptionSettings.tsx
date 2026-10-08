"use client";

import { useState } from "react";
import Link from "next/link";
import { Fingerprint, KeyRound, Loader2, Lock, LockKeyhole, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/Field";
import { RecoveryCodeStep } from "@/components/e2ee/E2EEGate";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useE2EEState } from "@/hooks/useE2EE";
import { ApiError, errorMessage } from "@/lib/client/api";
import { clearE2EECaches } from "@/lib/e2ee/client";
import { addPasskey, commitKeys, initE2EE, lockDevice, prepareKeys, removeUnlockMethod, type PreparedKeys } from "@/lib/e2ee/keystore";
import { PasskeyUnsupportedError, passkeysAvailable } from "@/lib/e2ee/passkey";
import { formatRelative } from "@/lib/format";
import type { OwnKeysDTO } from "@/types/e2ee";

function friendlyError(err: unknown): string {
  if (err instanceof PasskeyUnsupportedError) return "This browser or device can't use passkeys for encryption.";
  if (err instanceof DOMException && err.name === "NotAllowedError") return "The passkey request was cancelled or timed out.";
  if (err instanceof DOMException && err.name === "InvalidStateError") return "This device already has a passkey for your account.";
  return errorMessage(err);
}

/** The key ID in short groups, so it's easy to compare between devices. */
function KeyFingerprint({ keyId }: { keyId: string }) {
  return <span className="font-mono text-xs tracking-wider break-all">{keyId.match(/.{1,4}/g)?.join(" ")}</span>;
}

function AddPasskeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const user = useCurrentUser();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = (next: boolean) => {
    if (!next) {
      setCode("");
      setError(null);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a passkey</DialogTitle>
          <DialogDescription>Enter your recovery code to let a passkey on this device unlock your encrypted chats.</DialogDescription>
        </DialogHeader>
        <form
          method="post"
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await addPasskey(user, code);
              toast.success("Passkey added");
              close(false);
            } catch (err) {
              setError(friendlyError(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-label="Recovery code"
            autoComplete="off"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            className="h-11 w-full rounded-lg border border-border bg-background px-3 font-mono tracking-wider uppercase outline-none focus:ring-2 focus:ring-ring/40"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy || code.replace(/[^a-z0-9]/gi, "").length < 24}>
            {busy ? <Loader2 className="animate-spin" /> : <Fingerprint />} Create passkey
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** New keys, protected by the account password. Old messages become unreadable. */
function ResetKeysDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const user = useCurrentUser();
  const [password, setPassword] = useState("");
  const [withPasskey, setWithPasskey] = useState(passkeysAvailable());
  const [prepared, setPrepared] = useState<PreparedKeys | null>(null);
  const [step, setStep] = useState<"confirm" | "code">("confirm");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = (next: boolean) => {
    if (!next) {
      setPassword("");
      setPrepared(null);
      setStep("confirm");
      setError(null);
    }
    onOpenChange(next);
  };

  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      setPrepared(prepared ?? (await prepareKeys({ user, withPasskey })));
      setStep("code");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!prepared) return;
    setBusy(true);
    try {
      clearE2EECaches();
      await commitKeys(prepared, { resetPassword: password });
      toast.success("New encryption keys are ready");
      close(false);
    } catch (err) {
      // Wrong password: go back, keeping the generated keys and recovery code.
      setError(err instanceof ApiError && err.code === "INVALID_CREDENTIALS" ? "Your password is incorrect" : friendlyError(err));
      setStep("confirm");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        {step === "code" && prepared ? (
          <>
            <DialogHeader className="sr-only">
              <DialogTitle>Save your new recovery code</DialogTitle>
              <DialogDescription>This code replaces your old one.</DialogDescription>
            </DialogHeader>
            <RecoveryCodeStep prepared={prepared} busy={busy} onDone={() => void commit()} action="Reset encryption keys" />
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Reset encryption keys?</DialogTitle>
              <DialogDescription>
                Use this only if you&apos;ve lost every passkey and your recovery code. You&apos;ll get new keys and a new recovery code.
              </DialogDescription>
            </DialogHeader>
            <p className="flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              Messages and files sent before the reset can&apos;t be decrypted anymore — by you or anyone. Your contacts will see that your security code changed.
            </p>
            <form
              method="post"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void prepare();
              }}
            >
              <label htmlFor="reset-password" className="text-sm font-medium">
                Account password
              </label>
              <PasswordInput id="reset-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              {passkeysAvailable() && !prepared && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={withPasskey} onChange={(e) => setWithPasskey(e.target.checked)} className="size-4 accent-[var(--primary)]" />
                  Also create a passkey on this device
                </label>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" variant="destructive" className="w-full" disabled={busy || !password}>
                {busy && <Loader2 className="animate-spin" />} Continue
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function UnlockMethods({ keys }: { keys: OwnKeysDTO }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const recoveryCount = keys.wrappedKeys.filter((w) => w.type === "recovery").length;
  return (
    <ul className="space-y-2">
      {keys.wrappedKeys.map((method) => {
        const lastRecovery = method.type === "recovery" && recoveryCount <= 1;
        return (
          <li key={method.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              {method.type === "passkey" ? <Fingerprint className="size-4" /> : <KeyRound className="size-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{method.label}</span>
              <span className="block text-xs text-muted-foreground">Added {formatRelative(method.createdAt)}</span>
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${method.label}`}
              title={lastRecovery ? "Your recovery code can't be removed" : `Remove ${method.label}`}
              disabled={lastRecovery || removing !== null}
              onClick={async () => {
                if (!window.confirm(`Remove "${method.label}"? It won't unlock your chats anymore.`)) return;
                setRemoving(method.id);
                try {
                  await removeUnlockMethod(method.id);
                  toast.success("Removed");
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setRemoving(null);
                }
              }}
            >
              {removing === method.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function EncryptionSettings() {
  const state = useE2EEState();
  const user = useCurrentUser();
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState(false);

  if (state.status === "loading") {
    return (
      <div className="flex justify-center py-6 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="py-4 text-sm">
        <p className="text-destructive">{state.message}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void initE2EE(user.id)}>
          Try again
        </Button>
      </div>
    );
  }
  if (state.status === "needs-setup") {
    return (
      <div className="flex flex-col gap-3 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">End-to-end encryption isn&apos;t set up yet. You&apos;ll need it to send messages.</p>
        <Button asChild size="sm">
          <Link href="/chat">
            <ShieldCheck /> Set up
          </Link>
        </Button>
      </div>
    );
  }

  const { keys } = state;
  const unlocked = state.status === "unlocked";
  return (
    <>
      <div className="flex items-start gap-3 py-4">
        <span className={unlocked ? "text-success" : "text-warning"}>{unlocked ? <ShieldCheck className="size-5" /> : <LockKeyhole className="size-5" />}</span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">{unlocked ? "Unlocked on this device" : "Locked on this device"}</p>
          <p className="text-muted-foreground">
            Your messages and files are encrypted before they leave this device. Key <KeyFingerprint keyId={keys.keyId} />
          </p>
        </div>
        {unlocked ? (
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await lockDevice();
              clearE2EECaches();
              toast.success("Locked. You'll need a passkey or your recovery code to open chats here.");
            }}
          >
            <Lock /> Lock
          </Button>
        ) : (
          <Button asChild size="sm">
            <Link href="/chat">Unlock</Link>
          </Button>
        )}
      </div>

      <div className="space-y-3 py-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Ways to unlock</p>
            <p className="text-xs text-muted-foreground">Passkeys and your recovery code can unlock your chats on a new device.</p>
          </div>
          {passkeysAvailable() && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Fingerprint /> Add passkey
            </Button>
          )}
        </div>
        <UnlockMethods keys={keys} />
      </div>

      <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <p className="font-medium">Lost access?</p>
          <p className="text-muted-foreground">Reset your keys with your password. Old messages stay unreadable.</p>
        </div>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setResetting(true)}>
          Reset keys
        </Button>
      </div>

      <AddPasskeyDialog open={adding} onOpenChange={setAdding} />
      <ResetKeysDialog key={String(resetting)} open={resetting} onOpenChange={setResetting} />
    </>
  );
}
