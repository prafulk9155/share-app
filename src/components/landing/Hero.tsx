"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MovingBorderButton } from "@/components/ui/moving-border";
import { Spotlight } from "@/components/ui/spotlight-new";
import { TextGenerateEffect } from "@/components/ui/text-generate-effect";
import { AppPreview } from "./AppPreview";

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]"
      />
      <Spotlight />
      <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24">
        <motion.span
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-3 py-1 text-xs font-medium text-muted-foreground"
        >
          <Zap className="size-3.5 text-primary" /> Real-time messaging, no friend requests
        </motion.span>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, duration: 0.5 }}
          className="mx-auto mt-6 max-w-3xl bg-gradient-to-b from-foreground to-foreground/60 bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-6xl"
        >
          Talk to anyone. Instantly.
        </motion.h1>
        <TextGenerateEffect
          words="Find people by username and start a conversation instantly. No requests. No waiting."
          className="mx-auto mt-5 max-w-xl text-base font-normal text-muted-foreground sm:text-lg"
          duration={0.4}
        />
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <MovingBorderButton as={Link} href="/register" borderRadius="0.85rem" duration={3500} className="gap-2 font-medium">
            Start Chatting <ArrowRight className="size-4" />
          </MovingBorderButton>
          <Button asChild variant="outline" size="lg" className="h-12 w-44 rounded-[0.85rem]">
            <Link href="/login">Sign In</Link>
          </Button>
        </motion.div>
        <AppPreview />
      </div>
    </section>
  );
}
