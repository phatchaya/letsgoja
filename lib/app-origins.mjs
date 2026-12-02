export const PRODUCTION_APP_ORIGIN = 'https://letsgoja.app';
export const LEGACY_WORKER_ORIGIN = 'https://letsgoja.helloworld-go-official.workers.dev';

export function canonicalPageUrl(href) {
  const current = new URL(href);
  if (current.origin !== LEGACY_WORKER_ORIGIN || /^\/(?:api|_next)(?:\/|$)/.test(current.pathname)) return null;
  // Assign the path on a fixed origin so a double-slash path can never select another host.
  const destination = new URL(PRODUCTION_APP_ORIGIN);
  destination.pathname = current.pathname;
  destination.search = current.search;
  destination.hash = current.hash;
  return destination.href;
}
