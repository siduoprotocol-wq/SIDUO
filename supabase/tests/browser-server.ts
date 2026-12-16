import { handleAdmin } from "../functions/wallet-admin/handler.ts";
import { handleMember } from "../functions/wallet-member/handler.ts";
// Test-only HTTP adapter, reachable on loopback only.
import { installLocalServices } from "./local-services.ts";
import { handleChallenge } from "../functions/wallet-challenge/handler.ts";
import { handleRegistration } from "../functions/wallet-register/handler.ts";
await installLocalServices();
Deno.serve({ hostname: "127.0.0.1", port: 3388 }, req => {
  switch (new URL(req.url).pathname) {
    case "/health": return new Response("ok");
    case "/functions/v1/wallet-challenge": return handleChallenge(req);
    case "/functions/v1/wallet-register": return handleRegistration(req);
    case "/functions/v1/wallet-member": return handleMember(req);
    case "/functions/v1/wallet-admin": return handleAdmin(req);
    default: return new Response(null, { status: 404 });
  }
});
