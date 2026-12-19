// Server only. Supply the existing member session codec and a private PostgreSQL client.
const methods=new Map([
 ['my_policy',['listing']],
 ['offer',['listing','currency']],
 ['reserve',['listing','currency','policy','route','request']],
 ['my_order',['order']],
 ['configure',['listing','revision','expected','usdt','usdc','delta']]
]);
export function catalogService(db,memberSessions){
 return async function execute(token,operation,input){
  const auth=await memberSessions.verify(token);
  if(!auth?.actor)throw Error('MEMBER_REQUIRED');
  const fields=methods.get(operation);
  if(!fields||!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).length!==fields.length||fields.some(k=>!Object.hasOwn(input,k)))throw Error('INVALID_FIELDS');
  const values=[auth.actor,...fields.map(k=>input[k])];
  const params=values.map((_,i)=>'$'+(i+1)).join(',');
  const {rows}=await db.query('select siduo_catalog_checkout.'+operation+'('+params+') as result',values);
  return rows[0].result;
 };
}
