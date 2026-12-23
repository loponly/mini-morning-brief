import Link from "next/link";
import { ApiError, type Brief, getBrief } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BriefCard } from "./brief-card";

export default async function BriefPage({ searchParams }: PageProps<"/">) {
  const { date } = await searchParams;
  const result = await loadBrief(typeof date === "string" && date ? date : undefined);
  return "message" in result ? <NoBrief message={result.message} /> : <BriefView brief={result} />;
}

/** The brief, or the API's message when the request was wrong (a date with no data, say). */
async function loadBrief(date?: string): Promise<Brief | { message: string }> {
  try {
    return await getBrief(date);
  } catch (error) {
    // Anything that is not the user's to fix goes on to error.tsx.
    if (error instanceof ApiError && error.status < 500) {
      return { message: error.message };
    }
    throw error;
  }
}

function BriefView({ brief }: { brief: Brief }) {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-wide text-muted-foreground">
            Data as of {formatDate(brief.date)}
          </p>
          <h1 className="font-heading text-4xl font-semibold tracking-tight">Morning brief</h1>
        </div>
        <form action="/" className="flex items-end gap-2">
          <label className="text-xs text-muted-foreground">
            Brief date
            <Input
              type="date"
              name="date"
              defaultValue={brief.date}
              min={brief.earliestDate}
              max={brief.latestDate}
              className="mt-1 bg-card font-mono text-foreground"
            />
          </label>
          <Button type="submit">Show</Button>
        </form>
      </div>

      {brief.cards.length === 0 ? (
        <p className="mt-10 font-heading text-lg">
          Your watchlist is empty.{" "}
          <Link href="/watchlist" className="underline underline-offset-4">
            Add stocks
          </Link>{" "}
          to see their brief.
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {brief.cards.map((card) => (
            <BriefCard key={card.symbol} card={card} />
          ))}
        </div>
      )}
    </>
  );
}

function NoBrief({ message }: { message: string }) {
  return (
    <>
      <h1 className="font-heading text-4xl font-semibold tracking-tight">Morning brief</h1>
      <p className="mt-4 font-heading text-lg">{message}</p>
      <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "mt-6")}>
        Show the latest brief
      </Link>
    </>
  );
}
