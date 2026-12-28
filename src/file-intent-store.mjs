// Single-host file intent store (Node-only, split out 28 Dec 2026 so
// src/cross-channel-intent.mjs — the decision core — imports cleanly
// in the browser). Semantics are the shared decideIntent /
// transitionIntent reducers; only persistence lives here.
import { readFileSync, writeFileSync, existsSync, openSync, closeSync,
  unlinkSync, renameSync, statSync, fsyncSync } from 'node:fs';
import { randomUUID } from './random-id.mjs';
import { verifyDecisionChain } from './cross-channel-intent.mjs';
import { brandCapability } from './capability.mjs';

/** Single-host file store: lockfile + reload-inside-lock + atomic
 *  rename, so two processes on one host claim exactly once and the
 *  decision chain survives restart. NOT multi-host. */
export class FileIntentStore {
  constructor(file) { this.file = file; this.seenFile = existsSync(file);
    brandCapability(this, { persistent: true, durable: true,
      scope: 'single-host-file' }); }
  #load() {
    if (!existsSync(this.file)) {
      // A store file that existed and vanished (deleted, volume not
      // mounted, path changed) must fail closed: silently resetting
      // would erase every claim and allow a second ALLOW.
      if (this.seenFile) throw new Error(
        `intent store file disappeared after startup (fail-closed): ${this.file}`);
      return { records: {}, chain: [] };
    }
    this.seenFile = true;
    const doc = JSON.parse(readFileSync(this.file, 'utf8'));
    if (!doc || typeof doc !== 'object' || !doc.records
        || !Array.isArray(doc.chain))
      throw new Error(`intent store malformed (fail-closed): ${this.file}`);
    const v = verifyDecisionChain(doc.chain);
    if (!v.ok) throw new Error(`intent decision chain invalid (fail-closed): ${v.detail}`);
    return doc;
  }
  #save(doc) {
    const tmp = `${this.file}.tmp-${process.pid}-${randomUUID()}`;
    writeFileSync(tmp, JSON.stringify(doc, null, 2));
    const fd = openSync(tmp, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, this.file); this.seenFile = true;
  }
  transact(fn) {
    const lock = `${this.file}.lock`, deadline = Date.now() + 10000;
    for (;;) {
      try { const fd = openSync(lock, 'wx');
        writeFileSync(fd, `${process.pid} ${Date.now()}`); closeSync(fd); break; }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        // Stale-lock recovery: a crash/SIGKILL mid-transact must not
        // wedge the store forever. Transactions here are short; a
        // lock older than 30s is stolen.
        try { if (Date.now() - statSync(lock).mtimeMs > 30000) {
          unlinkSync(lock); continue; } } catch {}
        if (Date.now() > deadline) throw e;
        const until = Date.now() + 5; while (Date.now() < until);
      }
    }
    try {
      const doc = this.#load();
      let dirty = false;
      const out = fn({
        get: id => doc.records[id] ?? null,
        put: r => { doc.records[r.intentId] = r; dirty = true; },
        lastReceipt: () => doc.chain[doc.chain.length - 1] ?? null,
        appendReceipt: r => { doc.chain.push(r); dirty = true; },
        receipts: () => [...doc.chain],
      });
      if (dirty) this.#save(doc);
      return out;
    } finally { try { unlinkSync(lock); } catch {} }
  }
  receipts() { return this.#load().chain; }
}

