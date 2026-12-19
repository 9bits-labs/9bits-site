import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkNetworks, findList, listItems, listsApi, MINIMUM, parseDrop, replaceList } from './blocklist.mjs';

// A feed in the DROP format: one network per line, then the metadata line.
function feed(networks, records = networks.length) {
  const lines = networks.map(([cidr, sblid]) => JSON.stringify({ cidr, sblid, rir: 'ripencc' }));
  lines.push(JSON.stringify({ type: 'metadata', timestamp: 1797449204, records }));
  return `${lines.join('\n')}\n`;
}

// `count` IPv4 /24 networks, enough to pass the minimum when count is MINIMUM.v4.
const v4 = (count) => Array.from({ length: count }, (_, i) => ({ cidr: `10.${i >> 8}.${i & 255}.0/24`, sblid: `SBL${i}` }));

test('a feed gives its networks', () => {
  const networks = parseDrop(feed([['1.10.16.0/20', 'SBL256894'], ['2a06:5280::/29', 'SBL1']]));
  assert.deepEqual(
    networks.map(({ cidr, sblid }) => [cidr, sblid]),
    [['1.10.16.0/20', 'SBL256894'], ['2a06:5280::/29', 'SBL1']],
  );
});

test('a feed with no metadata line is refused, because it may be cut off', () => {
  const cut = feed([['1.10.16.0/20', 'SBL256894']]).split('\n')[0];
  assert.throws(() => parseDrop(cut), /no metadata line/);
});

test('a feed whose network count differs from its metadata is refused', () => {
  assert.throws(() => parseDrop(feed([['1.10.16.0/20', 'SBL256894']], 2)), /counts 2 networks, but the feed holds 1/);
});

test('a line that does not parse, or is not a network, is refused', () => {
  assert.throws(() => parseDrop('{"cidr": "1.10.16.0/20"'), SyntaxError);
  assert.throws(() => parseDrop('{"note": "maintenance"}\n'), /neither a network nor the metadata/);
});

test('a feed with fewer networks than the minimum is refused', () => {
  assert.throws(() => checkNetworks('v4', v4(MINIMUM.v4 - 1)), /fewer than/);
  assert.doesNotThrow(() => checkNetworks('v4', v4(MINIMUM.v4)));
});

test('a range that a Cloudflare list does not accept is refused', () => {
  const ok = v4(MINIMUM.v4);
  for (const cidr of ['10.0.0.0/7', '10.0.0.0/33', '10.0.0.0', '10.0.0.0/8/1', '2a06:5280::/29']) {
    assert.throws(() => checkNetworks('v4', [...ok, { cidr, sblid: 'SBL1' }]), /is not a v4 range/, cidr);
  }
  const v6 = Array.from({ length: MINIMUM.v6 }, (_, i) => ({ cidr: `2a06:${i.toString(16)}::/29`, sblid: `SBL${i}` }));
  assert.doesNotThrow(() => checkNetworks('v6', v6));
  assert.throws(() => checkNetworks('v6', [...v6, { cidr: '2a06::/11', sblid: 'SBL1' }]), /is not a v6 range/);
});

test('each list item names its SBL record and Spamhaus', () => {
  assert.deepEqual(listItems([{ cidr: '1.10.16.0/20', sblid: 'SBL256894' }]), [
    { ip: '1.10.16.0/20', comment: 'SBL256894, Spamhaus DROP' },
  ]);
});

// A fake Cloudflare API: answers each call from `answers` in turn and records the requests.
function cloudflare(answers) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body && JSON.parse(init.body), auth: init.headers.authorization });
    const [status, answer] = answers.shift();
    return { ok: status < 300, status, json: async () => answer };
  };
  return { fetch, requests };
}

const items = [{ ip: '1.10.16.0/20', comment: 'SBL256894, Spamhaus DROP' }];
const base = 'https://api.cloudflare.com/client/v4/accounts/acc/rules/lists';
const api = (answers) => {
  const fake = cloudflare(answers);
  return { ...fake, call: listsApi({ token: 't0k', accountId: 'acc', fetch: fake.fetch }) };
};

test('the list is found by its name, and must hold IP addresses', async () => {
  const lists = [
    { id: 'l1', name: 'other', kind: 'ip' },
    { id: 'l2', name: 'spamhaus_drop', kind: 'ip' },
    { id: 'l3', name: 'redirects', kind: 'redirect' },
  ];
  const found = api([[200, { success: true, result: lists }]]);
  assert.equal(await findList(found.call, 'spamhaus_drop'), 'l2');
  assert.deepEqual(found.requests.map(({ method, url }) => [method, url]), [['GET', base]]);
  await assert.rejects(findList(api([[200, { success: true, result: lists }]]).call, 'missing'), /no list named missing/);
  await assert.rejects(findList(api([[200, { success: true, result: lists }]]).call, 'redirects'), /redirect items, not IP/);
});

test('the list is replaced with one PUT, then polled until Cloudflare has applied it', async () => {
  const cf = api([
    [201, { success: true, result: { operation_id: 'op1' } }],
    [200, { success: true, result: { status: 'running' } }],
    [200, { success: true, result: { status: 'completed' } }],
  ]);
  await replaceList(cf.call, 'lst', items, { wait: 0 });
  assert.deepEqual(
    cf.requests.map(({ url, method }) => [method, url]),
    [
      ['PUT', `${base}/lst/items`],
      ['GET', `${base}/bulk_operations/op1`],
      ['GET', `${base}/bulk_operations/op1`],
    ],
  );
  assert.deepEqual(cf.requests[0].body, items);
  assert.equal(cf.requests[0].auth, 'Bearer t0k');
});

test('a refused call or a failed operation fails the run', async () => {
  const refused = api([[403, { success: false, errors: [{ message: 'Authentication error' }] }]]);
  await assert.rejects(replaceList(refused.call, 'lst', items, { wait: 0 }), /answered 403 to PUT/);
  const failed = api([
    [201, { success: true, result: { operation_id: 'op1' } }],
    [200, { success: true, result: { status: 'failed', error: 'list is full' } }],
  ]);
  await assert.rejects(replaceList(failed.call, 'lst', items, { wait: 0 }), /could not replace the list: list is full/);
});

test('an operation that never finishes fails the run', async () => {
  const cf = api([
    [201, { success: true, result: { operation_id: 'op1' } }],
    ...Array.from({ length: 3 }, () => [200, { success: true, result: { status: 'pending' } }]),
  ]);
  await assert.rejects(replaceList(cf.call, 'lst', items, { wait: 0, tries: 3 }), /not applied the change after 3 checks/);
});
