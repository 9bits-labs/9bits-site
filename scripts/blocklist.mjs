// Keeps a Cloudflare IP list equal to the Spamhaus DROP lists, the networks that criminals control
// ("Don't Route Or Peer"), so a WAF custom rule on 9bits.dev can block them (`ip.src in
// $spamhaus_drop`). GitHub Actions runs it once a day (.github/workflows/blocklist.yml); Spamhaus
// asks for no more than one fetch an hour. The data is (c) The Spamhaus Project, free to use with
// credit (https://www.spamhaus.org/drop/terms/), so each list item names its SBL record.
//
// The Cloudflare call replaces every item in the list, and an empty or short request would empty
// it, so the script stops before that call unless both feeds parse completely and hold a normal
// number of networks.
//
//   node scripts/blocklist.mjs            fetch, check, and replace the list
//   node scripts/blocklist.mjs --dry-run  fetch and check only
//
// The replace needs CLOUDFLARE_API_TOKEN (Account Filter Lists: Edit) and CLOUDFLARE_ACCOUNT_ID,
// and an account IP list named `spamhaus_drop`.
import { pathToFileURL } from 'node:url';

export const FEEDS = {
  v4: 'https://www.spamhaus.org/drop/drop_v4.json',
  v6: 'https://www.spamhaus.org/drop/drop_v6.json',
};

// About half of what each feed held on 2026-12-17 (1,752 and 90). A feed that shrinks below this
// is more likely broken than cleaned up, so the list keeps its old items until someone looks.
export const MINIMUM = { v4: 800, v6: 40 };

// The prefix lengths a Cloudflare IP list accepts.
const PREFIX = { v4: [8, 32], v6: [12, 128] };

const API = 'https://api.cloudflare.com/client/v4';

export const LIST_NAME = 'spamhaus_drop';

/**
 * The networks of one DROP feed: one JSON object per line, the last one its metadata with the
 * number of records. Throws on a line that does not parse, a missing metadata line, or a count
 * that differs from it, so a cut-off download is never taken for the whole list.
 */
export function parseDrop(text) {
  const networks = [];
  let records = null;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const entry = JSON.parse(line);
    if (entry.type === 'metadata') records = entry.records;
    else if (typeof entry.cidr === 'string' && typeof entry.sblid === 'string') networks.push(entry);
    else throw new Error(`a line is neither a network nor the metadata: ${line.slice(0, 80)}`);
  }
  if (records === null) throw new Error('the feed has no metadata line, so it may be cut off');
  if (records !== networks.length) {
    throw new Error(`the metadata counts ${records} networks, but the feed holds ${networks.length}`);
  }
  return networks;
}

/** Throws unless the networks of one family are enough and each is a range Cloudflare accepts. */
export function checkNetworks(family, networks) {
  if (networks.length < MINIMUM[family]) {
    throw new Error(`the ${family} feed holds ${networks.length} networks, fewer than ${MINIMUM[family]}`);
  }
  const [shortest, longest] = PREFIX[family];
  const address = family === 'v4' ? /^\d{1,3}(\.\d{1,3}){3}$/ : /^[0-9a-f:]+$/i;
  for (const { cidr } of networks) {
    const [ip, prefix, rest] = cidr.split('/');
    const length = Number(prefix);
    if (rest !== undefined || !address.test(ip) || !Number.isInteger(length) || length < shortest || length > longest) {
      throw new Error(`${cidr} is not a ${family} range from /${shortest} to /${longest}`);
    }
  }
}

/** The list items: each network, with its SBL record as the comment. */
export function listItems(networks) {
  return networks.map(({ cidr, sblid }) => ({ ip: cidr, comment: `${sblid}, Spamhaus DROP` }));
}

/** A caller of the account's Lists API that throws on any answer Cloudflare marks as failed. */
export function listsApi({ token, accountId, fetch = globalThis.fetch }) {
  return async (method, path, body) => {
    const response = await fetch(`${API}/accounts/${accountId}/rules/lists${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const answer = await response.json();
    if (!response.ok || !answer.success) {
      throw new Error(`Cloudflare answered ${response.status} to ${method} ${path}: ${JSON.stringify(answer.errors)}`);
    }
    return answer.result;
  };
}

/** The ID of the account's IP list with this name. */
export async function findList(call, name) {
  const lists = await call('GET', '');
  const list = lists.find((candidate) => candidate.name === name);
  if (!list) throw new Error(`the account has no list named ${name}`);
  if (list.kind !== 'ip') throw new Error(`the list ${name} holds ${list.kind} items, not IP addresses`);
  return list.id;
}

/**
 * Replaces every item in the list and waits until Cloudflare has applied the change. Cloudflare
 * applies it in the background and answers with an operation to poll.
 */
export async function replaceList(call, listId, items, { wait = 2000, tries = 60 } = {}) {
  const { operation_id: operation } = await call('PUT', `/${listId}/items`, items);
  for (let attempt = 0; attempt < tries; attempt++) {
    const { status, error } = await call('GET', `/bulk_operations/${operation}`);
    if (status === 'completed') return;
    if (status === 'failed') throw new Error(`Cloudflare could not replace the list: ${error}`);
    await new Promise((done) => setTimeout(done, wait));
  }
  throw new Error(`Cloudflare had not applied the change after ${tries} checks`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = process.argv.includes('--dry-run');
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId } = process.env;
  if (!dryRun && (!token || !accountId)) {
    console.error('blocklist: set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, or pass --dry-run');
    process.exit(1);
  }
  const networks = {};
  for (const [family, url] of Object.entries(FEEDS)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Spamhaus answered ${response.status} for ${url}`);
    networks[family] = parseDrop(await response.text());
    checkNetworks(family, networks[family]);
  }
  const items = listItems([...networks.v4, ...networks.v6]);
  console.log(`blocklist: ${networks.v4.length} IPv4 and ${networks.v6.length} IPv6 networks from Spamhaus DROP`);
  if (dryRun) process.exit(0);
  const call = listsApi({ token, accountId });
  await replaceList(call, await findList(call, LIST_NAME), items);
  console.log(`blocklist: the Cloudflare list ${LIST_NAME} holds the ${items.length} networks`);
}
