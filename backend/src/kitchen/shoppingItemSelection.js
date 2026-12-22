// The same ingredient can appear as a manual entry and in several unit groups.
// An explicit stale row ID must never fall back to a different matching row.
export function findShoppingItem(items, { itemId, ingredientId, canonicalName }) {
  if (itemId != null) {
    return items.find(item => item.itemId && String(item.itemId) === String(itemId));
  }
  return items.find(item => {
    if (ingredientId && item.ingredientId) return String(item.ingredientId) === String(ingredientId);
    return item.canonicalName === canonicalName;
  });
}
