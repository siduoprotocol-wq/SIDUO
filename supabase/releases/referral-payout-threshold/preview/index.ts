import handler from "./handler.js";

const keys = [
  "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "QA_ENABLED", "QA_ADMIN",
  "QA_MEMBER", "QA_WRITES", "QA_RPC", "QA_TOKEN", "QA_BATCH", "QA_RAW",
];
Deno.serve((request: Request) => handler.fetch(request,
  Object.fromEntries(keys.map(key => [key, Deno.env.get(key)]))));
