import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const run = promisify(execFile);
const port = process.env.SIDUO_TEST_PORT;
if (!/^\d{1,5}$/.test(port ?? "") || Number(port) < 1 || Number(port) > 65535) {
  throw new Error("Set SIDUO_TEST_PORT to the disposable PostgreSQL port on 127.0.0.1");
}

// Never use a Supabase endpoint, inherited PGHOST, connection string or live role.
async function sql(statement, role = "postgres") {
  const { stdout } = await run("psql", [
    "-X", "-qAtw", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
    "-p", port, "-U", "postgres", "-d", "siduo_registration_test",
    "-c", "set role " + role + "; " + statement,
  ], {
    env: { PATH: process.env.PATH, PGPASSWORD: "local-test-only", PGCONNECT_TIMEOUT: "5" },
    timeout: 15000,
  });
  return stdout.trim();
}
before(async () => {
  const sources = await Promise.all([
    "./fixture.sql",
    "../migrations/202612120001_invite_only_registration.sql",
    "../migrations/202612130001_harden_wallet_rpc_search_path.sql",
    "../migrations/20261216010231_signed_member_review.sql",
    "../proposals/admin-invite-issue.sql",
  ].map(path => readFile(new URL(path, import.meta.url), "utf8")));
  await sql("begin;\n" + sources.join("\n") + "\ncommit;");
});
const wallet = n => "0x" + n.toString(16).padStart(40, "a");
const hash = label => createHash("sha256").update(label).digest("hex");
const challenge = (n, ttl = 300) => sql(`
  insert into wallet_challenges(wallet_address, nonce, message, expires_at)
  values ('${wallet(n)}','nonce-${n}','test',now() + interval '${ttl} seconds')`);
const invite = (label, capacity = 1, active = true, ttl = 900) => sql(`
  insert into registration_invites(code_hash,max_uses,is_active,expires_at)
  values ('${hash(label)}',${capacity},${active},now() + interval '${ttl} seconds')`);
const submit = (n, label, nonce = "nonce-" + n) => sql(`
  select status,reward_amount from public.complete_wallet_registration(
    '${wallet(n).toUpperCase()}','${nonce}','${hash(label)}')`, "service_role");
const uses = label => sql(`select used_count from registration_invites where code_hash='${hash(label)}'`);
const remains = n => sql(`select count(*) from wallet_challenges where wallet_address='${wallet(n)}'`);
const entries = n => sql(`select count(*) from registrations where wallet_address='${wallet(n)}'`);

test("RLS and restricted table and RPC grants", async () => {
  assert.equal(await sql("select relrowsecurity from pg_class where oid='public.registration_invites'::regclass"), "t");
  for (const role of ["anon","authenticated","service_role"]) {
    const allowed = role === "service_role" ? "t" : "f";
    for (const op of ["select","insert","update","delete"]) {
      assert.equal(await sql(`select has_table_privilege('${role}','public.registration_invites','${op}')`), allowed);
    }
    for (const fn of ["issue_wallet_challenge(text,text,text,timestamptz)",
                      "consume_wallet_challenge(text,text)", "complete_wallet_registration(text,text,text)"]) {
      assert.equal(await sql(`select has_function_privilege('${role}','public.${fn}','execute')`), allowed);
      assert.equal(await sql(`select proconfig @> array['search_path=pg_catalog, public']
                              from pg_proc where oid='public.${fn}'::regprocedure`), "t");
    }
  }
});
test("mixed-case address is normalized, exactly one pending registration and no replay", async () => {
  await invite("once", 2);
  await challenge(1);
  assert.equal(await submit(1,"once"), "pending|10");
  assert.equal(await sql(`select r.wallet_address,r.chain_id,i.used_count from registrations r
    join registration_invites i on i.id=r.invite_id where i.code_hash='${hash("once")}'`), wallet(1)+"|56|1");
  assert.equal(await remains(1),"0");
  await assert.rejects(submit(1,"once"), /CHALLENGE_INVALID_OR_EXPIRED/);
  assert.equal(await uses("once"), "1");
});
test("duplicate wallet rolls back both invite consumption and nonce deletion", async () => {
  await sql(`insert into registrations(wallet_address,chain_id) values ('${wallet(2)}',56)`);
  await invite("duplicate");
  await challenge(2);
  await assert.rejects(submit(2,"duplicate"), /WALLET_ALREADY_REGISTERED/);
  assert.equal(await uses("duplicate"),"0");
  assert.equal(await remains(2),"1");
  assert.equal(await entries(2),"1");
});
for (const [label,n] of [["missing",3],["disabled",4],["expired",5],["exhausted",6]]) {
  test(label + " invite cannot consume a challenge or create a registration", async () => {
    await challenge(n);
    if (label !== "missing") await invite(label,1,label !== "disabled",label === "expired" ? -1 : 900);
    if (label === "exhausted") await sql(`update registration_invites set used_count=1 where code_hash='${hash(label)}'`);
    await assert.rejects(submit(n,label), /INVITE_INVALID_OR_EXHAUSTED/);
    assert.equal(await remains(n),"1");
    assert.equal(await entries(n),"0");
    if (label !== "missing") assert.equal(await uses(label),label === "exhausted" ? "1" : "0");
  });
}
test("expired or wrong nonce cannot consume an invite", async () => {
  await invite("bad-nonce");
  await challenge(7,-1);
  await challenge(8);
  await assert.rejects(submit(7,"bad-nonce"), /CHALLENGE_INVALID_OR_EXPIRED/);
  await assert.rejects(submit(8,"bad-nonce","wrong"), /CHALLENGE_INVALID_OR_EXPIRED/);
  assert.equal(await uses("bad-nonce"),"0");
});
for (const same of [true,false]) {
  test(same ? "two submissions for one nonce" : "two wallets compete for the last invite use", async () => {
    const label = same ? "race-nonce" : "race-code";
    const first = same ? 9 : 10;
    const second = same ? first : 11;
    await invite(label, same ? 2 : 1);
    await challenge(first);
    if (!same) await challenge(second);
    const results = await Promise.allSettled([submit(first,label), submit(second,label)]);
    assert.equal(results.filter(x => x.status === "fulfilled").length,1);
    assert.match(results.find(x => x.status === "rejected").reason.message,
      same ? /CHALLENGE_INVALID_OR_EXPIRED/ : /INVITE_INVALID_OR_EXHAUSTED/);
    assert.equal(await uses(label),"1");
    assert.equal(await sql(`select count(*) from registrations where wallet_address in ('${wallet(first)}','${wallet(second)}')`),"1");
    assert.equal(await sql(`select count(*) from wallet_challenges where wallet_address in ('${wallet(first)}','${wallet(second)}')`), same ? "0" : "1");
  });
}

test("review checks roles, binds the applicant and atomically records one decision", async () => {
  const admin = wallet(32), applicant = wallet(33), inactive = wallet(34);
  await sql(`insert into admin_wallets(wallet_address,role,is_active) values
    ('${admin}','admin',true),('${inactive}','admin',false)`);
  const id = await sql(`insert into registrations(wallet_address,chain_id) values ('${applicant}',56) returning id`);
  const review = (who,action,whoFor,nonce,ttl=0) => sql(`select review_member_application(
    '${who}','${action}','${id}','${whoFor}',repeat('${nonce}',32),now()-interval '${ttl} seconds')`, "service_role");
  for (const role of ['authenticated','anon']) {
    assert.equal(await sql(`select has_function_privilege('${role}',
      'public.review_member_application(text,text,uuid,text,text,timestamptz)','execute')`),"f");
  }
  await assert.rejects(review(inactive,'approve',applicant,'b'),/ADMIN_REQUIRED/);
  await assert.rejects(review(admin,'approve',admin,'b'),/INVALID_REVIEW/);
  await assert.rejects(review(admin,'approve',wallet(35),'b'),/REVIEW_CONFLICT/);
  await assert.rejects(review(admin,'approve',applicant,'b',180),/REVIEW_EXPIRED/);
  const queue = () => sql(`select review_member_application('${admin}','queue',null,null,repeat('a',32),now())`,"service_role");
  assert.ok(JSON.parse(await queue()).some(row=>row.id===id));
  await assert.rejects(queue(),/REVIEW_CONFLICT/);
  await assert.rejects(review(admin,'approve',applicant,'a'),/REVIEW_CONFLICT/);
  const race = await Promise.allSettled([review(admin,'approve',applicant,'c'),review(admin,'reject',applicant,'d')]);
  assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
  assert.match(race.find(x=>x.status==="rejected").reason.message,/REVIEW_CONFLICT/);
  assert.equal(await sql(`select count(*) from admin_audit_log where registration_id='${id}'`),"1");
  assert.equal(await sql(`select reviewed_by from registrations where id='${id}'`),admin);
});


test("release preflight catches absent reviewers and mixed-case wallet records", async () => {
  const preflight = await readFile(new URL("../checks/admin-review-readiness.sql", import.meta.url), "utf8");
  const runPreflight = fixture => sql("begin; delete from public.admin_wallets; " + fixture + "\n" + preflight + "\nrollback;");
  const normalized = wallet(90);
  const historical = "0x" + wallet(91).slice(2).toUpperCase();
  assert.equal(await runPreflight(""), "f|0|0");
  const row = (address, role, active) =>
    `insert into public.admin_wallets(wallet_address, role, is_active) values ('${address}', '${role}', ${active});`;
  assert.equal(await runPreflight(row(historical, "super_admin", true)), "f|1|1");
  assert.equal(await runPreflight(row(normalized, "admin", true) + row(historical, "super_admin", true)), "f|2|1");
  assert.equal(await runPreflight(row(normalized, "admin", true) + row(historical, "super_admin", false)), "t|1|0");
});

test("signed invite RPC permits only active reviewers, logs once, and rejects replay and rapid reissue", async () => {
  const admin=wallet(92), inactive=wallet(93);
  await sql(`insert into public.admin_wallets(wallet_address,role,is_active) values
    ('${admin}','admin',true),('${inactive}','admin',false);`);
  const issue = (role, who, nonce, label, offset=0) => sql(
    `select public.issue_member_invite('${who}', repeat('${nonce}',32), now()+make_interval(secs=>${offset}), '${hash(label)}')`,role);
  for (const role of ["anon","authenticated"]) {
    await assert.rejects(issue(role,admin,"1","issue-forbidden-"+role),/permission denied/);
  }
  await assert.rejects(issue("service_role",inactive,"1","issue-inactive"),/ADMIN_REQUIRED/);
  await assert.rejects(issue("service_role",admin,"1","issue-expired",-180),/REVIEW_EXPIRED/);
  const issued = JSON.parse(await issue("service_role",admin,"1","issue-good"));
  assert.ok(issued.id && issued.expiresAt);
  assert.equal(await sql(`select max_uses,used_count from public.registration_invites where id='${issued.id}'`),"1|0");
  assert.equal(await sql(`select count(*) from public.admin_audit_log
    where details->>'invite_id'='${issued.id}' and action='member_invite_issue' and not(details ? 'code')`),"1");
  await assert.rejects(issue("service_role",admin,"1","issue-replay"),/REVIEW_CONFLICT/);
  await assert.rejects(issue("service_role",admin,"2","issue-over-limit"),/INVITE_RATE_LIMIT/);
  assert.equal(await sql(`select count(*) from registration_invites
    where code_hash in ('${hash("issue-replay")}','${hash("issue-over-limit")}')`),"0");
});
