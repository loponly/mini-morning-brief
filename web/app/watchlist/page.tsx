import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getInstruments, getWatchlist } from "@/lib/api";
import { addStock, removeStock } from "./actions";

export default async function WatchlistPage() {
  const [instruments, watchlist] = await Promise.all([getInstruments(), getWatchlist()]);
  const watched = new Set(watchlist.map((stock) => stock.symbol));

  return (
    <>
      <p className="font-mono text-xs tracking-wide text-muted-foreground">
        {watched.size} of {instruments.length} stocks watched
      </p>
      <h1 className="font-heading text-4xl font-semibold tracking-tight">Watchlist</h1>

      <Card className="mt-8 gap-0 py-0">
        <ul className="divide-y">
          {instruments.map(({ symbol, name, sector }) => (
            <li key={symbol} className="flex items-center gap-3 px-4 py-3">
              <div className="mr-auto min-w-0">
                <p className="font-mono font-semibold">{symbol}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {name} · {sector}
                </p>
              </div>
              {watched.has(symbol) ? (
                <form action={removeStock.bind(null, symbol)}>
                  <Button type="submit" variant="outline" className="w-20">
                    Remove
                  </Button>
                </form>
              ) : (
                <form action={addStock.bind(null, symbol)}>
                  <Button type="submit" className="w-20">
                    Add
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
