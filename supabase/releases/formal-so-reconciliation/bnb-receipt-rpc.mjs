// Server-side only. Inject the production HTTPS RPC URL; no signing/broadcast methods.
const methods = new Set(['eth_chainId', 'eth_getTransactionReceipt', 'eth_getBlockByNumber']);
export function createBnbReceiptReader(endpoint, {fetchImpl = fetch, timeoutMs = 4000} = {}) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new TypeError('Invalid RPC endpoint');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw new TypeError('Invalid timeout');
  let sequence = 0;
  return async (method, params) => {
    if (!methods.has(method) || !Array.isArray(params)) throw new TypeError('Unsupported read');
    const id = ++sequence;
    const response = await fetchImpl(url, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(timeoutMs),
      headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id,method,params})
    });
    if (!response.ok) throw new Error('RPC request failed');
    const result = await response.json();
    if (!result || result.jsonrpc !== '2.0' || result.id !== id || 'error' in result || !Object.hasOwn(result,'result'))
      throw new Error('Invalid RPC response');
    return result.result;
  };
}
