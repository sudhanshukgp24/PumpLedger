export function paginate<T>(rows: T[], requested?: string, size = 50) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const parsed = Number(requested);
  const page = Number.isSafeInteger(parsed)
    ? Math.min(pages, Math.max(1, parsed))
    : 1;
  const offset = (page - 1) * size;
  return {
    rows: rows.slice(offset, offset + size),
    page,
    pages,
    total: rows.length,
    start: rows.length ? offset + 1 : 0,
    end: Math.min(offset + size, rows.length),
  };
}
