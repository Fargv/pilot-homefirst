// Bundle prices are supplied by the active store. Direct checkout is a separate
// offer and must never be shown as the exchange value of a point.
export function priceTable(bundles = []) {
  const table = new Map();
  for (const { bitesAmount, price, active } of bundles) {
    const n = Number(bitesAmount), cents = Math.round(Number(price)*100);
    if (active === false || !Number.isSafeInteger(n) || n <= 0 || !Number.isSafeInteger(cents) || cents <= 0) continue;
    if (table.has(n) && table.get(n) !== cents) table.set(n,null);
    else table.set(n,cents);
  }
  return table;
}

const sensitive = /inflama|perder grasa|pérdida de grasa|controlar el apetito|menopausia|hormonal|diabetes|glucémi|adelgazar|quema.?grasa/i;
export function publicPack(pack, prices) {
  const cost = Number(pack.entitlement?.bitesCost ?? pack.bitesCost);
  const reference = prices.get(cost);
  return {...pack, reference,
    title:sensitive.test(pack.title) ? ( /grasa|apetito/i.test(pack.title) ? "Ideas de menús ligeros" : "Recetas para variar tu menú") : pack.title,
    subtitle:sensitive.test(pack.subtitle) ? "" : pack.subtitle,
    description:sensitive.test(pack.description) ? "Una selección de recetas para organizar las comidas de la semana." : pack.description,
    tags:pack.tags?.filter?.(tag=>!sensitive.test(tag)) || []};
}
