const API_URL = process.env.API_URL ?? "http://localhost:3001";

export type FlagLevel = "critical" | "caution" | "info";

export interface Instrument {
  symbol: string;
  name: string;
  sector: string;
}

export interface Flag {
  code: string;
  label: string;
  level: FlagLevel;
}

export interface Facts {
  close: number;
  dayChangePct: number;
  volumeRatio: number;
  high20: number;
  low20: number;
}

export interface BriefCard extends Instrument {
  status: "ok" | "not_enough_history" | "no_trade";
  facts: Facts | null;
  flags: Flag[];
  sentence: string;
}

export interface Brief {
  date: string;
  earliestDate: string;
  latestDate: string;
  cards: BriefCard[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Every call is made on the server at request time: the watchlist can change at any moment,
// so nothing here may be cached.
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = [body?.message ?? response.statusText].flat().join("; ");
    throw new ApiError(response.status, message);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function getInstruments(): Promise<Instrument[]> {
  return request("/instruments");
}

export function getWatchlist(): Promise<Instrument[]> {
  return request("/watchlist");
}

export function getBrief(date?: string): Promise<Brief> {
  return request(date ? `/brief?date=${encodeURIComponent(date)}` : "/brief");
}

export function addToWatchlist(symbol: string): Promise<Instrument> {
  return request("/watchlist", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ symbol }),
  });
}

export function removeFromWatchlist(symbol: string): Promise<void> {
  return request(`/watchlist/${encodeURIComponent(symbol)}`, { method: "DELETE" });
}
