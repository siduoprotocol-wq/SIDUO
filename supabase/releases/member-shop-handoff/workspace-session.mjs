export const workspaceIssuer="siduo:member-status";
export const workspaceScope="self:registration+referral+member-shop";
export const workspaceIdle=1800;
export const workspaceMax=86400;
const walletPattern=/^0x[a-f0-9]{40}$/;
const priorScopes=new Set(["self:registration","self:registration+referral"]);

export function workspaceExpiry(now,started){
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(started)||started>now||started<=0||now-started>=workspaceMax)return null;
 return Math.min(now+workspaceIdle,started+workspaceMax);
}
export function validateMemberClaims(p,now,{allowLegacy=false}={}){
 if(!p||typeof p.sub!=="string"||!walletPattern.test(p.sub)||!Number.isSafeInteger(p.exp)||
    !Number.isSafeInteger(p.iat)||p.exp<=now||p.iat>now||p.exp<=p.iat)return null;
 if(p.scope===workspaceScope){
  const cap=workspaceExpiry(p.iat,p.started_at);
  return cap!==null&&p.exp<=cap&&typeof p.jti==="string"&&p.jti.length>0?p:null;
 }
 return allowLegacy&&priorScopes.has(p.scope)&&p.exp<=p.iat+300&&now-p.iat<300?p:null;
}
