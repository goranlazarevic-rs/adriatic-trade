import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const sites = ['https://adriatictrade.rs', 'https://www.adriatictrade.rs'];
const pages = [['checkout.html', 'main.js'], ['admin.html', 'admin.js']];
const hash = value => createHash('sha256').update(value).digest('hex');

export function scriptReference(html, name) {
  const matches = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)]
    .map(match => match[1])
    .filter(src => src.split('?')[0] === '/assets/js/' + name);
  if (matches.length !== 1 || !matches[0].includes('?v=')) {
    throw new Error('Expected exactly one versioned reference to ' + name);
  }
  return matches[0];
}

async function get(url, fetcher) {
  // Deliberately use the real public URLs, not a cache-busting query.
  const response = await fetcher(url, {signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(url + ': HTTP ' + response.status);
  return {body: Buffer.from(await response.arrayBuffer()), cache: response.headers.get('cf-cache-status') || 'unknown'};
}

export async function verify({origins = sites, fetcher = fetch, root = '.', revision = process.env.STOREFRONT_EXPECTED_SHA || ''} = {}) {
  const expected = await Promise.all(pages.map(async ([page, script]) => ({
    page, script,
    reference: scriptReference(await readFile(root + '/' + page, 'utf8'), script),
    digest: hash(await readFile(root + '/assets/js/' + script))
  })));
  const errors = [];
  if (revision) {
    await Promise.all(origins.map(async origin => {
      try {
        const status = await get(origin + '/hosting-status.json', fetcher);
        const actual = JSON.parse(status.body.toString());
        if (actual.service !== 'adriatic-trade-web' || actual.revision !== revision || actual.hosting !== 'cloudflare-workers-assets') throw new Error('Expected web revision ' + revision + ', got ' + actual.revision + ' (CF cache: ' + status.cache + ')');
      } catch (error) { errors.push(origin + '/hosting-status.json: ' + error.message); }
    }));
  }
  await Promise.all(origins.flatMap(origin => expected.map(async item => {
    const address = origin + '/' + item.page;
    try {
      const html = await get(address, fetcher);
      const actual = scriptReference(html.body.toString(), item.script);
      if (actual !== item.reference) throw new Error('Expected ' + item.reference + ', got ' + actual + ' (CF cache: ' + html.cache + ')');
      const js = await get(origin + actual, fetcher);
      if (hash(js.body) !== item.digest) throw new Error('Script bytes do not match checked-out revision (CF cache: ' + js.cache + ')');
      console.log('Verified ' + address + ' and ' + actual);
    } catch (error) {
      errors.push(address + ': ' + error.message);
    }
  })));
  if (errors.length) throw new Error(errors.join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const attempts = Number(process.env.STOREFRONT_VERIFY_ATTEMPTS || 6);
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw new Error('Invalid attempt count');
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await verify();
      break;
    } catch (error) {
      console.error('Public storefront verification attempt ' + attempt + ': ' + error.message);
      if (attempt === attempts) { process.exitCode = 1; break; }
      await delay(20000);
    }
  }
}
