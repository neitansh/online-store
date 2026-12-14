export function pageCount(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(pageSize) || pageSize <= 0 || total <= 0) {
    return 1
  }

  return Math.max(1, Math.ceil(total / pageSize))
}

export function clampPageNumber(page: number, total: number, pageSize: number): number {
  const normalized = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
  return Math.min(normalized, pageCount(total, pageSize))
}
