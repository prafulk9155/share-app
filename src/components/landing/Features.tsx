import { AtSign, BellRing, CheckCheck, FileText, ShieldCheck, Zap } from "lucide-react";
import { BentoGrid, BentoGridItem } from "@/components/ui/bento-grid";

function Visual({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[6rem] flex-1 items-center justify-center rounded-xl border border-border bg-gradient-to-br from-muted to-background">
      {children}
    </div>
  );
}

const FEATURES = [
  {
    title: "Find anyone by @username",
    description: "Every account has a unique username. Search it and the conversation opens — no requests to accept.",
    icon: <AtSign className="size-4 text-primary" />,
    header: (
      <Visual>
        <span className="rounded-full border border-border bg-background px-4 py-2 font-mono text-sm shadow-sm">@rahul</span>
      </Visual>
    ),
    className: "md:col-span-2",
  },
  {
    title: "Truly real-time",
    description: "Messages, typing and presence arrive over WebSockets the moment they happen.",
    icon: <Zap className="size-4 text-primary" />,
    header: (
      <Visual>
        <span className="text-sm font-medium text-primary">Rahul is typing…</span>
      </Visual>
    ),
  },
  {
    title: "Delivery & read receipts",
    description: "✓ sent, ✓✓ delivered, and ✓✓ read — updated live.",
    icon: <CheckCheck className="size-4 text-primary" />,
    header: (
      <Visual>
        <CheckCheck className="size-8 text-primary" />
      </Visual>
    ),
  },
  {
    title: "Share photos and files",
    description: "Drag, drop or paste. Images get previews; PDFs, docs and archives get a download card.",
    icon: <FileText className="size-4 text-primary" />,
    header: (
      <Visual>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs shadow-sm">
          <FileText className="size-4 text-primary" /> report.pdf · 1.2 MB
        </div>
      </Visual>
    ),
  },
  {
    title: "Private by design",
    description: "Block, report and control who can find or message you. Files are only reachable through short-lived signed links.",
    icon: <ShieldCheck className="size-4 text-primary" />,
    header: (
      <Visual>
        <ShieldCheck className="size-8 text-primary" />
      </Visual>
    ),
  },
  {
    title: "Never miss a message",
    description: "Unread badges, live notifications and optional desktop alerts.",
    icon: <BellRing className="size-4 text-primary" />,
    header: (
      <Visual>
        <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">3 new</span>
      </Visual>
    ),
    className: "md:col-span-2",
  },
];

export function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Everything a conversation needs</h2>
        <p className="mt-3 text-muted-foreground">Fast, focused messaging — the essentials done properly.</p>
      </div>
      <BentoGrid className="md:auto-rows-[17rem]">
        {FEATURES.map((f) => (
          <BentoGridItem
            key={f.title}
            title={f.title}
            description={f.description}
            header={f.header}
            icon={f.icon}
            className={`border-border bg-panel dark:border-border dark:bg-panel ${f.className ?? ""}`}
          />
        ))}
      </BentoGrid>
    </section>
  );
}
