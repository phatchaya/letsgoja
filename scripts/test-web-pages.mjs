// Read-only production frontend regression: API success alone missed Worker 1102.
// No environment files, private accounts, cookies, or mutation endpoints are used.
import { PRODUCTION_APP_ORIGIN as origin } from '../lib/env-schema.mjs';
const pagePaths = ['/', '/hotels', '/login', '/hotels/webdemo-movenpick', '/offers/webdemo-movenpick-1', '/orders/read-only-smoke'];
let checks = 0;
let failures = 0;

function report(metadata, ok) {
  checks++;
  if (!ok) failures++;
  console.log(JSON.stringify({ ...metadata, ok }));
}

async function get(url, headers, redirect = 'error') {
  const target = new URL(url, origin);
  if (target.origin !== origin || target.username || target.password) throw new Error('Unexpected destination');
  return fetch(target, {
    method: 'GET', headers, redirect, credentials: 'omit',
    signal: AbortSignal.timeout(20000),
  });
}

function rootAssets(html) {
  const assets = new Map();
  for (const match of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
    const url = new URL(match[1], origin);
    if (url.origin !== origin || !url.pathname.startsWith('/_next/static/')) continue;
    const type = url.pathname.endsWith('.css') ? 'css' : url.pathname.endsWith('.js') ? 'js' : undefined;
    if (type) assets.set(url.href, { url, type });
  }
  // Include both stylesheet and script coverage, then the next root asset.
  const available = [...assets.values()];
  const selected = [available.find(asset => asset.type === 'css'), available.find(asset => asset.type === 'js')];
  if (selected.some(asset => !asset)) throw new Error('Missing root CSS or JavaScript');
  for (const asset of available) {
    if (selected.length >= 3) break;
    if (!selected.includes(asset)) selected.push(asset);
  }
  return selected;
}

async function main() {
  let rootHtml;
  for (const path of pagePaths) {
    const response = await get(path, { accept: 'text/html', 'sec-fetch-mode': 'navigate' });
    const body = await response.text();
    const html = /<html\b/i.test(body);
    const titleOk = /<title>[^<]*Let(?:&#x27;|')s Go Ja[^<]*<\/title>/i.test(body);
    const cloudflare1102 = /\berror\s+code:\s*1102\b/i.test(body);
    report({ path, status: response.status, contentType: response.headers.get('content-type'), bytes: Buffer.byteLength(body), html, titleOk, cloudflare1102 }, response.status === 200 && html && titleOk && !cloudflare1102);
    if (path === '/' && response.status === 200 && html && titleOk) rootHtml = body;
  }

  if (!rootHtml) throw new Error('Root HTML unavailable');
  for (const { url, type } of rootAssets(rootHtml)) {
    const response = await get(url, { accept: type === 'css' ? 'text/css' : 'application/javascript' });
    const bytes = (await response.arrayBuffer()).byteLength;
    const contentType = response.headers.get('content-type') || '';
    const typeOk = type === 'css' ? contentType.includes('text/css') : /(?:java|ecma)script/i.test(contentType);
    report({ path: url.pathname, status: response.status, contentType, bytes, typeOk }, response.status === 200 && bytes > 0 && typeOk);
  }

  const rscPath = '/hotels/webdemo-movenpick';
  let rscUrl = new URL(`${rscPath}?_rsc=readonly-smoke`, origin);
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await get(rscUrl, { rsc: '1' }, 'manual');
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) throw new Error('Missing RSC redirect destination');
    const next = new URL(location, rscUrl);
    if (next.origin !== origin || next.pathname !== rscPath) throw new Error('Unexpected RSC destination');
    rscUrl = next;
  }
  const contentType = response.headers.get('content-type') || '';
  const bytes = (await response.arrayBuffer()).byteLength;
  report({ path: `RSC ${rscPath}`, status: response.status, contentType, bytes }, response.status === 200 && contentType.includes('text/x-component') && bytes > 0);

  console.log(JSON.stringify({ summary: 'web-page-smoke', checks, failures }));
  process.exitCode = failures ? 1 : 0;
}

main().catch(() => {
  console.error('Web page smoke failed; response contents and error details were not printed.');
  process.exitCode = 1;
});
