-- Live updates: after any insert/update/delete, send a tiny "this table changed" signal on the
-- public realtime topic 'db-changes'. It carries only the table name, never row data; open pages
-- reload through their normal queries, so row-level security still decides what each person sees.
-- One signal per statement (a 500-row import is one signal). A failure here never blocks the write.
create or replace function public.signal_table_changed()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  begin
    perform realtime.send(jsonb_build_object('table', tg_table_name), 'changed', 'db-changes', false);
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function public.signal_table_changed() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['announcements', 'jobs', 'alumni_records', 'surveys', 'survey_responses', 'site_settings'] loop
    execute format('drop trigger if exists signal_changed on public.%I', t);
    execute format('create trigger signal_changed after insert or update or delete on public.%I
                    for each statement execute function public.signal_table_changed()', t);
  end loop;
end $$;
