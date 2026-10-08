"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import type { CurrentUser } from "@/types";

type State = { kind: "verifying" } | { kind: "done"; name: string } | { kind: "error"; message: string };

export function VerifyEmail() {
  const token = useSearchParams().get("token");
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>(token ? { kind: "verifying" } : { kind: "error", message: "This verification link is incomplete." });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ user: CurrentUser }>("/api/auth/verify-email", { body: { token } })
      .then(({ user }) => {
        queryClient.setQueryData(queryKeys.me, (current: CurrentUser | undefined) => (current?.id === user.id ? user : current));
        setState({ kind: "done", name: user.name.split(" ")[0]! });
      })
      .catch((err) => setState({ kind: "error", message: errorMessage(err) }));
  }, [queryClient, token]);

  if (state.kind === "verifying") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-panel p-6 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-5 animate-spin" /> Verifying your email…
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="rounded-2xl border border-border bg-panel p-6 text-center">
        <CircleAlert className="mx-auto mb-3 size-8 text-destructive" />
        <p className="font-semibold">We couldn&apos;t verify your email</p>
        <p className="mt-2 text-sm text-muted-foreground">{state.message} You can request a new link from the Feed page.</p>
        <Button asChild className="mt-5">
          <Link href="/feed">Go to Feed</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-border bg-panel p-6 text-center">
      <MailCheck className="mx-auto mb-3 size-8 text-success" />
      <p className="font-semibold">Thanks, {state.name} — your email is verified</p>
      <p className="mt-2 text-sm text-muted-foreground">You can now publish posts on the Feed.</p>
      <Button asChild className="mt-5">
        <Link href="/feed">Write your first post</Link>
      </Button>
    </div>
  );
}
