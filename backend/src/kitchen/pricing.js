// A quote is supplied by the selected store. Missing prices never mean zero.
export function estimateLine({ amount, unit }, quote) {
  if (!quote || !Number.isFinite(amount) || amount < 0 || !unit || unit !== quote.unit ||
      !Number.isSafeInteger(quote.cents) || quote.cents < 0 ||
      !Number.isFinite(quote.size) || quote.size <= 0 || !quote.currency) return null;
  const packs = Math.ceil(amount / quote.size);
  return { currency: quote.currency, packs, consumedCents: Math.round(amount / quote.size * quote.cents),
    checkoutCents: packs * quote.cents, remainder: packs * quote.size - amount };
}

export async function estimateBasket(lines, { country, currency, store, provider, recordedCents = null }) {
  const estimates = await Promise.all(lines.map(async line => {
    const quote = await provider?.quote({ country, currency, store, ingredientId: line.ingredientId, unit: line.unit });
    return quote?.currency === currency ? estimateLine(line, quote) : null;
  }));
  return { estimates, missing: estimates.filter(x => !x).length, recordedCents, currency };
}
