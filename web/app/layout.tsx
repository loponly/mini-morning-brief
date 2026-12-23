import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import "./globals.css";

// latin-ext carries the rupee sign.
const sans = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-geist-mono" });
const serif = Newsreader({ subsets: ["latin", "latin-ext"], variable: "--font-newsreader" });

export const metadata: Metadata = {
  title: "Mini Morning Brief",
  description: "A fact-only brief for the stocks on your watchlist.",
};

const navLink = buttonVariants({ variant: "ghost", size: "sm" });

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body className="min-h-screen antialiased">
        <header className="border-b-4 border-double border-foreground">
          <div className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-3">
            <Link href="/" className="mr-auto font-heading text-2xl font-semibold tracking-tight">
              Mini Morning Brief
            </Link>
            <Link href="/" className={navLink}>
              Brief
            </Link>
            <Link href="/watchlist" className={navLink}>
              Watchlist
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-5xl border-t px-4 py-4 text-xs text-muted-foreground">
          Facts from end-of-day data only. This is not investment advice.
        </footer>
      </body>
    </html>
  );
}
