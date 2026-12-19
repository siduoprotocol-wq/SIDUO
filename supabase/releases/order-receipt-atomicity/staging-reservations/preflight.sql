-- Read-only prerequisite checks. Run under the proposed migration owner.
do $check$
declare
 missing text;
 helper oid:=to_regprocedure('siduo_shop_private.member_id(text,boolean)');
begin
 if current_setting('server_version_num')::int not between 170000 and 179999 then
   raise exception 'Review required outside PostgreSQL 17';
 end if;
 if to_regnamespace('siduo_catalog_checkout') is not null
    or to_regclass('siduo_checkout_receipts.order_holds') is not null
    or to_regclass('siduo_checkout_receipts.inventory_fixture') is not null then
   raise exception 'Checkout objects already exist. Stop for reconciliation';
 end if;
 if current_user in ('anon','authenticated','service_role','authenticator')
    or not has_database_privilege(current_database(),'CREATE') then
   raise exception 'Dedicated migration owner required';
 end if;
 if not exists(select 1 from pg_proc where oid=helper and prorettype='uuid'::regtype
               and not proretset and prokind='f' and has_function_privilege(oid,'EXECUTE')) then
   raise exception 'Expected executable member_id(text,boolean) returning uuid';
 end if;
 with required(rel,col,types) as (values
   ('siduo_shop_private.member_listings','id','uuid'),
   ('siduo_shop_private.member_listings','owner_id','uuid'),
   ('siduo_shop_private.member_listings','revision','integer'),
   ('siduo_shop_private.member_listings','status','text,character varying'),
   ('siduo_shop_private.member_listings','updated_at','timestamp with time zone'),
   ('public.registrations','id','uuid'),
   ('public.registrations','wallet_address','text,character varying'),
   ('public.registrations','chain_id','integer,bigint'),
   ('public.registrations','status','text,character varying')
 )
 select string_agg(rel||'.'||col,', ') into missing from required r
 where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass(r.rel)
   and a.attname=r.col and not a.attisdropped and a.atttypid::regtype::text=any(string_to_array(r.types,',')));
 if missing is not null then raise exception 'Review missing or incompatible columns: %',missing; end if;
 if exists(select 1 from (values ('siduo_shop_private.member_listings'),('public.registrations')) t(rel)
   where not has_table_privilege(rel,'SELECT') or not has_table_privilege(rel,'UPDATE')
      or not has_column_privilege(rel,'id','REFERENCES') or row_security_active(rel::regclass)) then
   raise exception 'Check migration owner access, row locking, references and RLS';
 end if;
end
$check$;
