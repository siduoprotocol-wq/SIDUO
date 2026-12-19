// Local single-buyer fixture. No browser route can provide receipt evidence.
const {randomUUID}=require('node:crypto');
const {createServer}=require('node:http');
const {stablecoinFeeSnapshot}=require('../order-snapshot/stablecoin-fee-snapshot.mjs');

async function placeMerchant(pool,listing,policy,buyer,id,currency) {
    const q=stablecoinFeeSnapshot({currency,totalMinor:listing.price},policy);
    const {rows}=await pool.query(
      'select siduo_checkout_receipts.place_merchant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as quote',
      [id,listing.id,listing.seller,currency,q.chainId,q.contract,buyer,policy.recipient,
       q.buyerTotalMinor,q.feeMinor,q.feeVersion]);
    return rows[0].quote;
  }
exports.placeMerchant=placeMerchant;
exports.shop=function(pool, listing, policy, buyer) {
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method==='GET' && req.url==='/'){
      res.setHeader('Content-Type','text/html');
      return res.end(`<form method="post" action="/order">
        One fixture item · ${listing.price} base units
        <input type="hidden" name="id" value="${randomUUID()}">
        <select name="currency"><option>USDT</option><option>USDC</option></select>
        <button>Place test order</button></form>`);
    }
    if(req.method!=='POST'||req.url!=='/order')return res.writeHead(404).end();
    try {
      let body='';
      for await(const part of req)body+=part;
      const fields=new URLSearchParams(body);
      const quote=await placeMerchant(pool,listing,policy,buyer,fields.get('id'),fields.get('currency'));
      res.writeHead(quote?.id?200:409,{'Content-Type':'application/json'}).end(JSON.stringify(quote));
    } catch {
      res.writeHead(400).end();
    }
  });
};

exports.reconcile=async function(pool,order,proof){
  if(proof.state!=='verified')return 'unverified';
  const {rows}=await pool.query(
    'select siduo_checkout_receipts.reconcile_finalized_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as result',
    [order,proof.intent,proof.chain,proof.token,proof.payer,proof.recipient,
     proof.amount,proof.sent,proof.tx,proof.log]);
  return rows[0].result;
};
