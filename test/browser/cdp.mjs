// The smallest DevTools-protocol client that will do, over Node's built-in
// WebSocket. Copied from the trailer rig (yomi_trailers/trailer/cdp.mjs).
const DEFAULT_TIMEOUT = 120000;   // ms

export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp: cannot connect ' + wsUrl)); });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();   // CDP event method -> [fn], e.g. Runtime.exceptionThrown
  // Once the session is over (socket closed, or the caller knows why, e.g. a
  // crashed renderer), every in-flight call fails with that reason and every
  // later call fails AT ONCE with it. Without this, a close left in-flight
  // calls hanging forever, and a send on a closed socket was silently dropped,
  // so the next call sat out its full timeout and blamed a covered window.
  let dead = null;
  const fail = (err) => {
    if (!dead) dead = err;
    for (const { rej, timer } of pending.values()) { clearTimeout(timer); rej(dead); }
    pending.clear();
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method && !m.id) {
      for (const fn of listeners.get(m.method) || []) { try { fn(m.params); } catch { /* a listener must not break the socket */ } }
      return;
    }
    if (!m.id || !pending.has(m.id)) return;
    const p = pending.get(m.id);
    pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.error) p.rej(new Error(`${p.method}: ${m.error.message}`)); else p.res(m.result);
  };
  ws.onclose = () => fail(new Error('cdp: connection closed'));
  ws.onerror = () => fail(new Error('cdp: connection closed'));
  const send = (method, params = {}, { timeout = DEFAULT_TIMEOUT } = {}) => new Promise((res, rej) => {
    if (dead) return rej(dead);
    if (ws.readyState !== 1) return rej(new Error(`cdp: ${method} on a socket that is not open (readyState ${ws.readyState})`));
    const i = ++id;
    const timer = setTimeout(() => {
      pending.delete(i);
      rej(new Error(`cdp: ${method} timed out after ${timeout}ms`));
    }, timeout);
    pending.set(i, { res, rej, method, timer });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evaluate = async (expression, opts) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, opts);
    if (r.exceptionDetails) throw new Error('page: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const on = (method, fn) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(fn); };
  return { send, evaluate, on, fail, close: () => ws.close() };
}
