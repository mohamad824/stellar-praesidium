// Browser-safe Horizon fetch primitives (28 Dec 2026): constants,
// deadline fetch and reachability probe with no platform imports, so
// the settlement engine and obligation core run in the browser.
// src/horizon.mjs re-exports these and adds the Stellar SDK surface.
export const HORIZON = 'https://horizon.stellar.org';
export const HORIZON_TIMEOUT_MS = 8000;
// Honest fallback label: slow/unreachable Horizon yields NO substituted
// data. Callers surface this label and treat the outcome as UNKNOWN /
// unavailable (stale), never as fresh evidence and never as a pass.
export const HORIZON_UNAVAILABLE_LABEL = 'HORIZON_UNAVAILABLE_STALE';

// Fetch with a hard deadline. AbortController cancels a cooperative
// fetch; the Promise.race deadline also stops waiting on a fetchFn
// that ignores the signal (a hanging Horizon must not hang the judge
// path). Timeout errors carry name TimeoutError + code horizon_timeout.
export async function fetchWithTimeout(fetchFn, url, { timeoutMs = HORIZON_TIMEOUT_MS } = {}) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : HORIZON_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { controller?.abort(); } catch { /* already settled */ }
      const e = new Error(`Horizon request timed out after ${ms}ms (${HORIZON_UNAVAILABLE_LABEL}: no data substituted, outcome UNKNOWN)`);
      e.name = 'TimeoutError'; e.code = 'horizon_timeout';
      reject(e);
    }, ms);
  });
  try {
    return await Promise.race([
      Promise.resolve().then(() => fetchFn(url,
        controller ? { signal: controller.signal } : undefined)),
      deadline,
    ]);
  } finally { clearTimeout(timer); }
}

// Deadline covering headers AND body: a response whose json() never
// resolves previously hung settlement verification forever despite
// timeoutMs (master upgrade audit 28 Dec 2026). Returns {res, json};
// json is parsed only for ok responses (null otherwise). Timeout
// rejects with the same TimeoutError/horizon_timeout shape.
export async function fetchJsonWithTimeout(fetchFn, url,
  { timeoutMs = HORIZON_TIMEOUT_MS } = {}) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs : HORIZON_TIMEOUT_MS;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(`Horizon request timed out after ${ms}ms (${HORIZON_UNAVAILABLE_LABEL}: no data substituted, outcome UNKNOWN)`);
      e.name = 'TimeoutError'; e.code = 'horizon_timeout';
      reject(e);
    }, ms);
  });
  try {
    return await Promise.race([
      (async () => {
        const res = await fetchWithTimeout(fetchFn, url,
          { timeoutMs: ms });
        const json = res?.ok ? await res.json() : null;
        return { res, json };
      })(),
      deadline,
    ]);
  } finally { clearTimeout(timer); }
}

// Reachability probe for the judge/demo path. Fresh only on a real
// HTTP response within the deadline; timeout/error/non-OK is labelled
// unavailable/stale with no fabricated payload. A fresh probe proves
// reachability only — it verifies no payment and no anchor.
export async function probeHorizon({ fetchFn = fetch, url = HORIZON,
  timeoutMs = 3000, nowMs = Date.now() } = {}) {
  const t0 = performance.now();
  const latencyMs = () => Math.round((performance.now() - t0) * 10) / 10;
  try {
    const r = await fetchWithTimeout(fetchFn, url, { timeoutMs });
    if (!r?.ok) return { status: 'unavailable', label: HORIZON_UNAVAILABLE_LABEL,
      fresh: false, stale: true, httpStatus: r?.status ?? null,
      latencyMs: latencyMs(), checkedAtMs: nowMs,
      detail: `Horizon HTTP ${r?.status ?? 'no response'}; ${HORIZON_UNAVAILABLE_LABEL} — no data substituted, treat as UNKNOWN/unavailable.` };
    return { status: 'fresh', label: 'HORIZON_FRESH', fresh: true, stale: false,
      httpStatus: r.status, latencyMs: latencyMs(), checkedAtMs: nowMs,
      detail: 'Horizon responded within deadline (reachability only; verifies no payment/anchor).' };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.code === 'horizon_timeout';
    return { status: 'unavailable', label: HORIZON_UNAVAILABLE_LABEL,
      fresh: false, stale: true, httpStatus: null,
      outcome: timedOut ? 'horizon_timeout' : 'horizon_unreachable',
      latencyMs: latencyMs(), checkedAtMs: nowMs,
      detail: `${timedOut ? `Horizon timed out after ${timeoutMs}ms` : 'Horizon unreachable'}; ${HORIZON_UNAVAILABLE_LABEL} — no data substituted, treat as UNKNOWN/unavailable.` };
  }
}

