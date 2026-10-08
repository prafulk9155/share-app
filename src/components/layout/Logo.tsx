import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <defs>
        <linearGradient id="pulse-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.68 0.19 275)" />
          <stop offset="1" stopColor="oklch(0.55 0.22 300)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#pulse-logo)" />
      <path
        d="M7 17h4.2l2.3-6 4.4 12 2.6-6H25"
        fill="none"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-lg">{APP_NAME}</span>
    </Link>
  );
}
