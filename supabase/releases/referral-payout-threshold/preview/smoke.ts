// Exercise the bundled Deno entry without a listener, real secrets or an outbound call.
const origin="https://reward-payout-qa.siduo-staging.pages.dev";
const env:Record<string,string>={SUPABASE_URL:"https://vzqrbdgdbqfhunuthmiz.supabase.co"};
let serve!:(request:Request)=>Promise<Response>;
Object.defineProperty(Deno,"serve",{value:(fn:typeof serve)=>{serve=fn;}});
Object.defineProperty(Deno.env,"get",{value:(key:string)=>env[key]});
await import("./dist/edge/index.ts");
async function expect(path:string,method:string,status:number){
 const r=await serve(new Request("http://localhost/reward-payout-qa/"+path,
  {method,headers:{origin,"content-type":"application/json"}}));
 if(r.status!==status||r.headers.get("access-control-allow-origin")!==origin)throw Error(path+" "+r.status);
}
await expect("status","POST",503);
await expect("login","OPTIONS",204);
Object.assign(env,{QA_ENABLED:"enabled",QA_ADMIN:"0x"+"1".repeat(40),
 QA_MEMBER:"0x"+"2".repeat(40),SUPABASE_SERVICE_ROLE_KEY:"mock"});
await expect("status","POST",204);
await expect("reward","POST",401);
await expect("admin","POST",404);
console.log("Deno entry passed: locked, preflight, configured, missing session, unknown path");
