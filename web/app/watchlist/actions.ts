"use server";

import { revalidatePath } from "next/cache";
import { addToWatchlist, ApiError, removeFromWatchlist } from "@/lib/api";

const ALREADY_ADDED = 409;
const ALREADY_REMOVED = 404;

export async function addStock(symbol: string): Promise<void> {
  await ignoring(ALREADY_ADDED, () => addToWatchlist(symbol));
  revalidatePath("/watchlist");
}

export async function removeStock(symbol: string): Promise<void> {
  await ignoring(ALREADY_REMOVED, () => removeFromWatchlist(symbol));
  revalidatePath("/watchlist");
}

/** A second tab may have made the same change first; the list then already shows what was asked. */
async function ignoring(status: number, change: () => Promise<unknown>): Promise<void> {
  try {
    await change();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === status)) {
      throw error;
    }
  }
}
