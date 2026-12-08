-- Run only against an isolated database after applying both pending scripts.
do $$
declare t text; r text; b text;
begin
 foreach t in array array['staff_professional_profiles','professional_card_settings','nexa_professional_archives','nexa_professional_downloads','nexa_professional_orders'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing: %',t; end if;
  foreach r in array array['anon','authenticated'] loop
   if has_table_privilege(r,'public.'||t,'SELECT') or has_table_privilege(r,'public.'||t,'INSERT') or has_table_privilege(r,'public.'||t,'UPDATE') or has_table_privilege(r,'public.'||t,'DELETE') then raise exception 'Browser role access: % %',r,t; end if;
  end loop;
  if not has_table_privilege('service_role','public.'||t,'SELECT') then raise exception 'Service access missing: %',t; end if;
 end loop;
 foreach b in array array['staff-photos','nexa-professional-cards'] loop
  if not exists(select 1 from storage.buckets where id=b and public=false) then raise exception 'Bucket missing or public: %',b; end if;
 end loop;
 if (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('staff_photos_server_only','nexa_professional_server_only') and permissive='RESTRICTIVE')<>2 then raise exception 'Restrictive storage policy missing'; end if;
end $$;
