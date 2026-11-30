import { access, mkdir, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const MAX_DATABASE_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 1024 * 1024;
const LOCK_TIMEOUT_MS = 50;
const CLEANUP_INTERVAL_MS = 60_000;
const EVICTION_BATCH_SIZE = 64;
const TABLE = 'fetch_api_cache';

let connection;

async function openStore(file) {
  const [version, minor] = process.versions.node.split('.').map(Number);
  if (version < 22 || (version === 22 && minor < 19)) return;

  const drivers = await Promise.all([
    import('keyv'),
    import('@keyv/sqlite'),
    import('node:sqlite'),
  ]).catch(() => undefined);
  if (!drivers) return;

  const [{ default: Keyv }, { default: KeyvSqlite }] = drivers;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const handle = await open(file, 'a', 0o600);
  await handle.close();

  const store = new KeyvSqlite({
    uri: `sqlite://${file}`,
    table: TABLE,
    driver: 'node:sqlite',
    busyTimeout: LOCK_TIMEOUT_MS,
  });
  try {
    const [{ page_size: pageSize }] = await store.query('PRAGMA page_size');
    const pageLimit = Math.floor(MAX_DATABASE_BYTES / pageSize);
    const [{ max_page_count: maxPages }] = await store.query(`PRAGMA max_page_count = ${pageLimit}`);
    if (maxPages > pageLimit) throw new Error('API cache exceeds its database size limit');
    await store.clearExpired();
    store.clearExpiredInterval = CLEANUP_INTERVAL_MS;
    const keyv = new Keyv({ store });
    // Keyv forwards adapter errors and throws when there is no listener.
    keyv.on('error', () => {});
    return { keyv, store, pageSize, pageLimit };
  } catch (error) {
    await store.disconnect().catch(() => {});
    throw error;
  }
}

async function getStore(create = true) {
  if (connection) return connection;

  const file = join(homedir(), '.codeant', 'cache', 'fetch-api.sqlite');
  if (!create) {
    try {
      await access(file);
    } catch {
      return;
    }
  }

  connection ??= openStore(file).catch(() => {
    connection = undefined;
  });
  return connection;
}

export async function readCachedData(key) {
  const cache = await getStore();
  return cache?.keyv.get(key);
}

export async function writeCachedData(key, entry, ttl) {
  const bytes = Buffer.byteLength(JSON.stringify({ value: entry, expires: Date.now() + ttl }));
  if (bytes > MAX_ENTRY_BYTES) return;

  const cache = await getStore();
  if (!cache) return;
  const { keyv, store, pageSize, pageLimit } = cache;

  // The adapter reports SQLite write errors through its event and a false return.
  let full = false;
  const onError = (error) => {
    if (error.errcode === 13 || error.code === 'SQLITE_FULL') full = true;
  };
  store.on('error', onError);
  try {
    if (await keyv.set(key, entry, ttl) || !full) return;
  } finally {
    store.off('error', onError);
  }

  await store.clearExpired();
  const [{ page_count: pages }] = await store.query('PRAGMA page_count');
  const [{ freelist_count: free }] = await store.query('PRAGMA freelist_count');
  // Leave two pages for SQLite's record and index overhead.
  if (pageLimit - pages + free < Math.ceil(bytes / pageSize) + 2) {
    await store.query(
      `DELETE FROM ${TABLE} WHERE rowid IN (
        SELECT rowid FROM ${TABLE} WHERE expires IS NOT NULL ORDER BY expires LIMIT ?
      )`,
      EVICTION_BATCH_SIZE,
    );
  }
  await keyv.set(key, entry, ttl);
}

export async function deleteCachedData(keys) {
  const cache = await getStore(false);
  await cache?.keyv.deleteMany(keys);
}

export async function clearCachedDataForCredential(credential) {
  const cache = await getStore(false);
  // The credential fingerprint is a fixed-length hex prefix followed by ':'.
  await cache?.store.query(
    `DELETE FROM ${TABLE} WHERE key >= ? AND key < ?`,
    `${credential}:`,
    `${credential};`,
  );
}
