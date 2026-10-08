import Link from "next/link";
import { Features } from "@/components/landing/Features";
import { Hero } from "@/components/landing/Hero";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="glass sticky top-0 z-30 border-b border-border">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="#features">Features</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">Get started</Link>
            </Button>
          </nav>
        </div>
      </header>
      <main>
        <Hero />
        <Features />
        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
          <div className="rounded-3xl border border-border bg-panel px-6 py-12 text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your username is your invite.</h2>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">Claim yours and start talking in under a minute.</p>
            <Button asChild size="lg" className="mt-6">
              <Link href="/register">Create your account</Link>
            </Button>
          </div>
        </section>
      </main>
      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        <Logo className="mb-2 justify-center" />
        <p>Real-time 1-to-1 messaging.</p>
      </footer>
    </div>
  );
}
