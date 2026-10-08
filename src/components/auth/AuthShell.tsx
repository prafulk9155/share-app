import { CheckCheck } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { DesktopBeams } from "./DesktopBeams";

function PreviewBubble({ mine, children }: { mine?: boolean; children: React.ReactNode }) {
  return (
    <div className={mine ? "flex justify-end" : "flex justify-start"}>
      <div
        className={
          mine
            ? "rounded-2xl rounded-br-md bg-indigo-500/90 px-3.5 py-2 text-sm text-white shadow-lg"
            : "rounded-2xl rounded-bl-md bg-white/10 px-3.5 py-2 text-sm text-white/90 backdrop-blur"
        }
      >
        {children}
      </div>
    </div>
  );
}

export function AuthShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-neutral-950 p-10 text-white lg:flex">
        <DesktopBeams className="opacity-60" />
        <Logo className="relative z-10 text-white" />
        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="text-3xl font-semibold tracking-tight">Talk to anyone. Instantly.</h2>
          <p className="text-white/70">Find people by username and start a conversation instantly. No requests. No waiting.</p>
          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
            <PreviewBubble>Hey! Found you by @username 👋</PreviewBubble>
            <PreviewBubble mine>
              <span className="inline-flex items-center gap-1.5">
                That was quick! <CheckCheck className="size-3.5 text-sky-300" />
              </span>
            </PreviewBubble>
            <p className="pl-1 text-xs text-white/50">Rahul is typing…</p>
          </div>
        </div>
        <p className="relative z-10 text-xs text-white/40">Real-time · Private · Built for conversation</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Logo className="mb-8 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
