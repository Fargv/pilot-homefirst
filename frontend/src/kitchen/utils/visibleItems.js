export function upsertVisibleById(items, item) {
  if (!item?._id) return items;
  const itemId = String(item._id);
  const withoutItem = items.filter((entry) => String(entry?._id || "") !== itemId && (!item.masterId || String(entry._id) !== String(item.masterId)));
  const visible = item.active !== false && item.isArchived !== true && item.deletedAt == null;
  return visible ? [item, ...withoutItem] : withoutItem;
}
