// Pages advanced mode. No bindings except this deployment's own static assets.
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(url.origin!=='https://mall-checkout-qa.siduo-staging.pages.dev' ||
       !['GET','HEAD'].includes(request.method) ||
       !['/','/shop.css','/shop.js'].includes(url.pathname))
      return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
    const asset=await env.ASSETS.fetch(request);
    const response=new Response(asset.body,asset);
    response.headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'");
    response.headers.set('X-Content-Type-Options','nosniff');
    response.headers.set('Cache-Control','no-store');
    response.headers.set('X-Robots-Tag','noindex, nofollow');
    return response;
  }
};
