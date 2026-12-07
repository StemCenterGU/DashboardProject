/**
 * True once the browser has started leaving the page (full reload, closing the tab, external link).
 * Requests still in flight at that moment are cancelled by the browser and reject with
 * "TypeError: Failed to fetch". That is expected, so callers use this to avoid logging it as an error.
 */
let unloading = false

if (typeof window !== 'undefined') {
  const mark = () => {
    unloading = true
  }
  window.addEventListener('pagehide', mark)
  window.addEventListener('beforeunload', mark)
  // Back/forward cache restores the page: it is live again
  window.addEventListener('pageshow', () => {
    unloading = false
  })
}

export function isPageUnloading(): boolean {
  return unloading
}
