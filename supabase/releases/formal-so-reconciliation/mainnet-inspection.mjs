// Internal reconciliation candidate. No HTTP route, ledger write, or transfer.
export function createMainnetInspection({enabled, shopTarget, verifyMember, getActiveInstruction, inspect, readRpc}) {
  const off = {state:'disabled'};
  const origin = 'https://siduoprotocol.com';
  const endpoint = 'https://iboscmmfdiqrmahbeeqg.supabase.co';
  if (enabled !== 'enabled' || shopTarget?.origin !== origin || shopTarget?.endpoint !== endpoint)
    return async () => off;
  if ([verifyMember,getActiveInstruction,inspect,readRpc].some(fn=>typeof fn!=='function'))
    throw new TypeError('Missing server dependency');
  return async ({origin: requestOrigin, sessionToken, instructionId, txHash}={}) => {
    if (requestOrigin !== origin) return off;
    if (typeof sessionToken!=='string' || !sessionToken || sessionToken.length>4096)
      return {state:'not_authorized'};
    if (typeof instructionId!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(instructionId)
        || typeof txHash!=='string' || !/^0x[0-9a-f]{64}$/i.test(txHash))
      return {state:'invalid'};
    try {
      const wallet = await verifyMember(sessionToken);
      if (typeof wallet!=='string' || !/^0x[0-9a-f]{40}$/i.test(wallet))
        return {state:'not_authorized'};
      const instruction = await getActiveInstruction(instructionId,wallet.toLowerCase());
      if (!instruction || instruction.memberWallet?.toLowerCase()!==wallet.toLowerCase())
        return {state:'not_authorized'};
      return await inspect({memberWallet:wallet, recipient:instruction.recipient, txHash},readRpc);
    } catch {
      return {state:'unavailable'};
    }
  };
}
