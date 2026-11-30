-- Employment status by the YEAR IT WAS REPORTED (Analytics: "By year of update").
-- One row per graduate per calendar year: the last status reported that year.
--   graduate  the graduate saved their own record that year
--   staff     staff changed the graduate's status that year
--   import    a graduate list was imported; it counts for the graduation year
-- A year with no row for a graduate means "no update that year".

create table if not exists public.status_reports (
  record_id text not null references public.alumni_records(id) on delete cascade,
  course text not null,
  year int not null check (year between 1990 and 2100),
  status text not null check (status in ('Employed', 'Self-Employed', 'Unemployed')),
  employer_type text,
  source text not null check (source in ('graduate', 'staff', 'import')),
  reported_at timestamptz not null default now(),
  primary key (record_id, year)
);
create index if not exists status_reports_course_year on public.status_reports (course, year);
alter table public.status_reports enable row level security;

drop policy if exists "status reports: staff read" on public.status_reports;
create policy "status reports: staff read" on public.status_reports for select to authenticated using (
  (select public.app_role()) in ('admin', 'superadmin') or course = (select public.admin_course())
);
revoke all on public.status_reports from anon, authenticated;
grant select on public.status_reports to authenticated;

-- Saves one report. An imported list never replaces what a graduate or staff reported; otherwise
-- the later report of the year wins.
create or replace function public.put_status_report(
  p_record text, p_course text, p_year int, p_status text, p_employer text, p_source text, p_at timestamptz
) returns void
language sql security definer set search_path to ''
as $$
  insert into public.status_reports as s (record_id, course, year, status, employer_type, source, reported_at)
  values (p_record, p_course, p_year, p_status, p_employer, p_source, p_at)
  on conflict (record_id, year) do update
    set course = excluded.course, status = excluded.status, employer_type = excluded.employer_type,
        source = excluded.source, reported_at = excluded.reported_at
    where case when excluded.source = 'import' then s.source = 'import'
               else s.source = 'import' or excluded.reported_at >= s.reported_at end
$$;
revoke all on function public.put_status_report(text, text, int, text, text, text, timestamptz) from public, anon, authenticated;

-- Keeps status_reports up to date whenever a record is added or saved
create or replace function public.record_status_report()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  st text := new.data->>'status';
  grad int := nullif(split_part(new.batch, '-', 2), '')::int;
  this_year int := extract(year from now() at time zone 'Asia/Manila')::int;
  src text;
begin
  if tg_op = 'UPDATE' and new.course is distinct from old.course then
    update public.status_reports set course = new.course where record_id = new.id;
  end if;
  if st is null or st not in ('Employed', 'Self-Employed', 'Unemployed') then return new; end if;
  if tg_op = 'INSERT' then
    src := case when (select auth.uid()) is not null and (select auth.uid()) = new.user_id then 'graduate' else 'import' end;
  elsif (select auth.uid()) is not null and (select auth.uid()) = new.user_id
        and (new.data->>'respondedAt') is distinct from (old.data->>'respondedAt') then
    src := 'graduate';
  elsif (new.data->>'importedFrom') is distinct from (old.data->>'importedFrom') then
    src := 'import';
  elsif st is distinct from (old.data->>'status') or (new.data->>'employerType') is distinct from (old.data->>'employerType') then
    src := 'staff';
  else
    return new;
  end if;
  perform public.put_status_report(
    new.id, new.course,
    case when src = 'import' then coalesce(grad, this_year) else this_year end,
    st, case when st = 'Unemployed' then null else new.data->>'employerType' end,
    src, now());
  return new;
end $$;
revoke all on function public.record_status_report() from public, anon, authenticated;
drop trigger if exists record_status_report on public.alumni_records;
create trigger record_status_report after insert or update on public.alumni_records
  for each row execute function public.record_status_report();

-- Fill in the past: imported lists (graduation year), then every saved change in the record history
do $$
declare
  rec record; h record; first_data jsonb; newd jsonb; grad int; is_grad boolean;
  tracked text[] := array['Employed', 'Self-Employed', 'Unemployed'];
begin
  for rec in select * from public.alumni_records loop
    grad := nullif(split_part(rec.batch, '-', 2), '')::int;
    -- The record as first imported = the oldest history snapshot (history keeps the state before each change)
    select data into first_data from public.alumni_record_history where record_id = rec.id order by changed_at limit 1;
    first_data := coalesce(first_data, rec.data);
    if grad is not null and first_data->>'status' = any (tracked) and first_data ? 'importedFrom' then
      perform public.put_status_report(rec.id, rec.course, grad, first_data->>'status',
        case when first_data->>'status' = 'Unemployed' then null else first_data->>'employerType' end, 'import', now());
    end if;
    for h in
      select changed_at, changed_by, data as old_data, lead(data) over (order by changed_at) as next_data,
             lead(changed_at) over (order by changed_at) as next_at
      from public.alumni_record_history where record_id = rec.id order by changed_at
    loop
      newd := case when h.next_at is null then rec.data else h.next_data end;
      is_grad := h.changed_by is not null and h.changed_by = rec.user_id;
      if newd->>'status' = any (tracked)
         and (is_grad or (newd->>'status') is distinct from (h.old_data->>'status')) then
        perform public.put_status_report(rec.id, rec.course,
          extract(year from h.changed_at at time zone 'Asia/Manila')::int, newd->>'status',
          case when newd->>'status' = 'Unemployed' then null else newd->>'employerType' end,
          case when is_grad then 'graduate' else 'staff' end, h.changed_at);
      end if;
    end loop;
    -- A graduate's own last save (in case it is older than the history)
    if rec.data->>'respondedAt' is not null and rec.data->>'status' = any (tracked) then
      perform public.put_status_report(rec.id, rec.course,
        extract(year from (rec.data->>'respondedAt')::timestamptz at time zone 'Asia/Manila')::int, rec.data->>'status',
        case when rec.data->>'status' = 'Unemployed' then null else rec.data->>'employerType' end,
        'graduate', (rec.data->>'respondedAt')::timestamptz);
    end if;
  end loop;
end $$;
