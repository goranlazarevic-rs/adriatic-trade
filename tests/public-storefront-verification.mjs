import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verify } from '../scripts/verify-public-storefront.mjs';

test('matches expected assets, rejects stale HTML and stale JS even with new query version', async () => {
  const root = await mkdtemp(join(tmpdir(), 'public-storefront-'));
  const origin = 'https://example.test';
  const expected = new Map();
  try {
    await mkdir(join(root, 'assets/js'), {recursive:true});
    for (const [page, name] of [['checkout.html','main.js'], ['admin.html','admin.js']]) {
      const ref = '/assets/js/' + name + '?v=new';
      const html = '<script src="' + ref + '"></script>';
      const code = '/* new ' + name + ' */';
      await writeFile(join(root, page), html);
      await writeFile(join(root, 'assets/js', name), code);
      expected.set(origin + '/' + page, html);
      expected.set(origin + ref, code);
    }
    const fetcher = async url => new Response(expected.get(url) ?? '', {
      status: expected.has(url) ? 200 : 404, headers: {'cf-cache-status':'HIT'}
    });
    expected.set(origin + '/hosting-status.json', JSON.stringify({service:'adriatic-trade-web', hosting:'cloudflare-workers-assets', revision:'current'}));
    await verify({origins:[origin], root, fetcher, revision:'current'});
    await assert.rejects(verify({origins:[origin], root, fetcher, revision:'different'}), /Expected web revision different, got current/);
    expected.set(origin + '/checkout.html', '<script src="/assets/js/main.js?v=old"></script>');
    await assert.rejects(verify({origins:[origin], root, fetcher}), /Expected .*v=new, got .*v=old/);
    expected.set(origin + '/checkout.html', '<script src="/assets/js/main.js?v=new"></script>');
    expected.set(origin + '/assets/js/main.js?v=new', '/* old code */');
    await assert.rejects(verify({origins:[origin], root, fetcher}), /Script bytes do not match/);
  } finally {
    await rm(root,{recursive:true,force:true});
  }
});
