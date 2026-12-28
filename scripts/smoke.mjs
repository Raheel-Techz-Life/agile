// End-to-end smoke test against a running BidShield. Usage: node scripts/smoke.mjs [baseUrl] [--api-only]
// Creates two throwaway users and one auction, so never point it at a database whose contents matter.
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const apiOnly = args.includes('--api-only');
const base = (args.find(a => !a.startsWith('--')) ?? 'http://localhost:8080').replace(/\/$/, '');
const run = Date.now().toString(36);

async function call(method, path, { body, cookie } = {}) {
  const r = await fetch(`${base}/api/v1${path}`, {
    method, signal: AbortSignal.timeout(10_000),
    headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body)
  });
  return { status: r.status, json: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
async function step(name, fn) {
  try { const v = await fn(); console.log(`ok    ${name}`); return v; }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exit(1); }
}
const register = async who => {
  const r = await call('POST', '/auth/register', { body: { name: who, email: `${who}-${run}@smoke.test`, password: `smoke-${run}-pass` } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.ok(r.cookie, 'no session cookie');
  return r.cookie;
};

await step('health endpoint answers', async () => {
  const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(10_000) });
  assert.deepEqual(await r.json(), { ok: true });
});
if (!apiOnly) await step('web interface serves deep links', async () => {
  const r = await fetch(`${base}/auctions/anything`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<div id="root">/);
});
const seller = await step('seller registers', () => register('seller'));
const bidder = await step('bidder registers', () => register('bidder'));
const id = await step('seller lists an auction', async () => {
  const r = await call('POST', '/auctions', { cookie: seller, body: { title: `Smoke lot ${run}`, category: 'Other', startingPricePaise: 10_000, minIncrementPaise: 1_000, endTime: new Date(Date.now() + 3600_000) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.auction.id;
});
await step('a bid is accepted and pushed to live viewers', async () => {
  const stop = AbortSignal.timeout(10_000);
  const live = await fetch(`${base}/api/v1/auctions/${id}/events`, { signal: stop });
  const reader = live.body.pipeThrough(new TextDecoderStream()).getReader();
  let seen = (await reader.read()).value; // stream is open before the bid goes in
  const r = await call('POST', `/auctions/${id}/bids`, { cookie: bidder, body: { amountPaise: 20_000 } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  while (!seen.includes('20000')) {
    const { value, done } = await reader.read();
    assert.ok(!done, 'live stream closed before the bid arrived');
    seen += value;
  }
  await reader.cancel();
});
await step('a bid that is too low is refused', async () => {
  const r = await call('POST', `/auctions/${id}/bids`, { cookie: bidder, body: { amountPaise: 20_001 } });
  assert.equal(r.status, 409, JSON.stringify(r.json));
});
await step('a seller cannot bid on their own lot', async () => {
  const r = await call('POST', `/auctions/${id}/bids`, { cookie: seller, body: { amountPaise: 50_000 } });
  assert.equal(r.status, 403, JSON.stringify(r.json));
});
await step('the stored price matches the accepted bid', async () => {
  const { json } = await call('GET', `/auctions/${id}`);
  assert.equal(json.auction.currentPricePaise, 20_000);
  assert.equal(json.auction.bidCount, 1);
});
console.log('Smoke test passed.');
