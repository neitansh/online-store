const STORAGE_KEY = 'pc-store:catalog-return'
const CATALOG_PATH = '/products'

function isCatalogPath(path: string): boolean {
  return path === CATALOG_PATH || path.startsWith(`${CATALOG_PATH}?`) || path.startsWith(`${CATALOG_PATH}#`)
}

export function rememberCatalogPath(path: string): void {
  if (!isCatalogPath(path)) return

  try {
    window.sessionStorage.setItem(STORAGE_KEY, path)
  } catch {
    // Storage may be unavailable in private browsing or embedded contexts.
  }
}

export function catalogReturnPath(): string {
  try {
    const path = window.sessionStorage.getItem(STORAGE_KEY)
    if (path && isCatalogPath(path)) return path
  } catch {
    // Fall back to the full catalog.
  }

  return CATALOG_PATH
}
