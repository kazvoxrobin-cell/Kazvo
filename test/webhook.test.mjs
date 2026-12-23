import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { checkUrl, sign, hookMessage, post, notify } from '../lib/webhook.js';

test('webhook URL must be public https', async () => {
  for (const [u, why] of [['http://example.com/x', 'https_only'], ['https://127.0.0.1/x', 'host_not_public'], ['https://10.0.0.5/x', 'host_not_public'],
    ['https://[::1]/x', 'host_not_public'], ['https://user:pw@example.com/', 'plain_https_url_only'], ['https://example.com:8443/', 'plain_https_url_only'], ['nope', 'bad_url']])
    await assert.rejects(checkUrl(u), { message: why }, u);
  assert.equal(await checkUrl('https://93.184.215.14/hook'), 'https://93.184.215.14/hook');
});

test('signature is an HMAC-SHA256 of the raw body', () => {
  const body = JSON.stringify({ event: 'ping' });
  assert.equal(sign('s3cret', body), 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex'));
});

test('signed message names agent, url and time', () => {
  assert.equal(hookMessage(3, 'https://a.b/c', 1700000000), 'Kazvo webhook\nAgent: 3\nURL: https://a.b/c\nTime: 1700000000');
  assert.equal(hookMessage(3, '', 1), 'Kazvo webhook\nAgent: 3\nURL: off\nTime: 1');
});

test('a broken webhook never throws', async () => {
  const r = await post('https://127.0.0.1/x', 'k', { event: 'ping' });
  assert.equal(r.ok, false); assert.equal(r.error, 'host_not_public');
  assert.equal(await notify(999999, { event: 'call.delivered' }), null);
});
