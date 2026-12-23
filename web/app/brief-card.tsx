import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { BriefCard as BriefCardData, FlagLevel } from "@/lib/api";
import { formatRupees, formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Highest level first: a card takes the edge colour of its most serious flag. */
const LEVELS: FlagLevel[] = ["critical", "caution", "info"];

const BADGE_STYLE: Record<FlagLevel, string> = {
  critical: "bg-red-700 text-white",
  caution: "bg-amber-300 text-amber-950",
  info: "bg-sky-100 text-sky-900 ring-1 ring-sky-300",
};

const EDGE_STYLE: Record<FlagLevel, string> = {
  critical: "border-l-red-700",
  caution: "border-l-amber-400",
  info: "border-l-sky-500",
};

export function BriefCard({ card }: { card: BriefCardData }) {
  const { facts } = card;
  const topLevel = LEVELS.find((level) => card.flags.some((flag) => flag.level === level));

  return (
    <Card
      className={cn(
        "border-l-4 border-l-transparent",
        topLevel && EDGE_STYLE[topLevel],
        !facts && "bg-transparent ring-0 outline outline-dashed outline-border",
      )}
    >
      <CardHeader>
        <CardTitle className="font-mono text-base font-semibold">
          <h2>{card.symbol}</h2>
        </CardTitle>
        <CardDescription>
          {card.name} · {card.sector}
        </CardDescription>
        {facts && (
          <CardAction className="text-right font-mono tabular-nums">
            <p className="text-lg leading-tight font-semibold">{formatRupees(facts.close)}</p>
            <p className="text-sm">
              {directionMark(facts.dayChangePct)} {formatSignedPercent(facts.dayChangePct)}
            </p>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {card.flags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {card.flags.map((flag) => (
              <li key={flag.code}>
                {/* The level is in the text too, so a flag never relies on colour alone. */}
                <Badge className={cn("rounded-sm", BADGE_STYLE[flag.level])}>
                  <span className="uppercase">{flag.level}</span> · {flag.label}
                </Badge>
              </li>
            ))}
          </ul>
        )}

        <p className={cn("font-heading text-base leading-snug", !facts && "text-muted-foreground")}>
          {card.sentence}
        </p>

        {facts && (
          <dl className="grid grid-cols-3 gap-3 border-t pt-3">
            <Fact label="Volume ratio" value={`${facts.volumeRatio.toFixed(2)}×`} />
            <Fact label="20-day high" value={formatRupees(facts.high20)} />
            <Fact label="20-day low" value={formatRupees(facts.low20)} />
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.7rem] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="font-mono text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function directionMark(percent: number): string {
  return percent > 0 ? "▲" : percent < 0 ? "▼" : "";
}
