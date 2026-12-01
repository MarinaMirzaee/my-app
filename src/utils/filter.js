function collectText(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(collectText).join(" ");
  if (typeof value === "object") {
    return Object.values(value).map(collectText).join(" ");
  }
  return String(value);
}

export function filterBySearch(items, query) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return items;

  return items.filter((item) =>
    collectText(item).toLocaleLowerCase().includes(normalizedQuery),
  );
}

export function filterByDateRange(items, field, from, to) {
  const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
  const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null;

  if (fromTime === null && toTime === null) return items;

  return items.filter((item) => {
    const value = item[field];
    if (!value) return false;

    const time = new Date(value).getTime();
    if (Number.isNaN(time)) return false;
    if (fromTime !== null && time < fromTime) return false;
    if (toTime !== null && time > toTime) return false;
    return true;
  });
}
