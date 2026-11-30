-- Survey builder: staff create surveys; alumni answer the open ones meant for them.
--   surveys            one row per survey; its questions are in definition (jsonb)
--   survey_responses   one row per graduate per survey
-- Program chairs manage surveys for their own program; Alumni Affairs manages any. Staff never
-- read responses directly: they use survey_results(), which hides names on anonymous surveys and
-- limits program chairs to their own program's graduates.

create table if not exists public.surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  programs text[] not null default '{}',
  years int[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'open', 'closed', 'archived')),
  opens_at timestamptz,
  closes_at timestamptz,
  required boolean not null default false,
  anonymous boolean not null default false,
  editable boolean not null default true,
  definition jsonb not null default '{"sections": []}' check (octet_length(definition::text) < 400000),
  version int not null default 1,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  record_id text references public.alumni_records(id) on delete set null,
  answers jsonb not null default '{}' check (octet_length(answers::text) < 200000),
  version int not null default 1,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (survey_id, user_id)
);
create index if not exists survey_responses_survey on public.survey_responses (survey_id);

alter table public.surveys enable row level security;
alter table public.survey_responses enable row level security;

-- The signed-in graduate's program and graduation year
create or replace function public.my_class()
returns table(course text, year int)
language sql stable security definer set search_path to ''
as $$
  select r.course, nullif(split_part(r.batch, '-', 2), '')::int
  from public.alumni_records r where r.user_id = (select auth.uid()) limit 1
$$;

-- Whether the signed-in graduate may answer this survey now
create or replace function public.survey_open_for_me(p_survey uuid)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.surveys s, public.my_class() c
    where s.id = p_survey and s.status = 'open'
      and (s.opens_at is null or s.opens_at <= now()) and (s.closes_at is null or s.closes_at > now())
      and (cardinality(s.programs) = 0 or c.course = any (s.programs))
      and (cardinality(s.years) = 0 or c.year = any (s.years))
  )
$$;

create or replace function public.i_answered(p_survey uuid)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.survey_responses r where r.survey_id = p_survey and r.user_id = (select auth.uid()))
$$;

-- Alumni Affairs manages every survey; a program chair manages surveys for exactly their program
create or replace function public.can_manage_survey(p_programs text[])
returns boolean
language sql stable security definer set search_path to ''
as $$
  select coalesce(public.app_role() = 'admin', false)
      or (public.admin_course() is not null and p_programs = array[public.admin_course()])
$$;

drop policy if exists "surveys: staff read" on public.surveys;
create policy "surveys: staff read" on public.surveys for select to authenticated using (
  (select public.app_role()) in ('admin', 'superadmin')
  or ((select public.admin_course()) is not null and (cardinality(programs) = 0 or (select public.admin_course()) = any (programs)))
);
drop policy if exists "surveys: alumni read" on public.surveys;
create policy "surveys: alumni read" on public.surveys for select to authenticated using (
  public.survey_open_for_me(id) or public.i_answered(id)
);
drop policy if exists "surveys: staff insert" on public.surveys;
create policy "surveys: staff insert" on public.surveys for insert to authenticated with check (public.can_manage_survey(programs));
drop policy if exists "surveys: staff update" on public.surveys;
create policy "surveys: staff update" on public.surveys for update to authenticated
  using (public.can_manage_survey(programs)) with check (public.can_manage_survey(programs));
drop policy if exists "surveys: staff delete" on public.surveys;
create policy "surveys: staff delete" on public.surveys for delete to authenticated using (public.can_manage_survey(programs));

drop policy if exists "responses: own read" on public.survey_responses;
create policy "responses: own read" on public.survey_responses for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "responses: own insert" on public.survey_responses;
create policy "responses: own insert" on public.survey_responses for insert to authenticated
  with check (user_id = (select auth.uid()) and public.survey_open_for_me(survey_id));
drop policy if exists "responses: own update" on public.survey_responses;
create policy "responses: own update" on public.survey_responses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.survey_open_for_me(survey_id));

-- Same two-step rule as the other personal tables
drop policy if exists "two-step: survey responses" on public.survey_responses;
create policy "two-step: survey responses" on public.survey_responses as restrictive for all to authenticated using ((select public.two_step_ok()));

-- Surveys: keep the creator; a new version when questions change after people answered
create or replace function public.surveys_before_write()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.version := old.version;
    if new.definition is distinct from old.definition
       and exists (select 1 from public.survey_responses r where r.survey_id = old.id) then
      new.version := old.version + 1;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists surveys_before_write on public.surveys;
create trigger surveys_before_write before insert or update on public.surveys
  for each row execute function public.surveys_before_write();

-- Responses: who answered and for which record come from the account, never from the browser
create or replace function public.survey_responses_before_write()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare s public.surveys;
begin
  select * into s from public.surveys where id = new.survey_id;
  if (select auth.uid()) is not null then
    new.user_id := (select auth.uid());
    new.record_id := (select r.id from public.alumni_records r where r.user_id = (select auth.uid()) limit 1);
    if new.record_id is null then
      raise exception 'Only graduates linked to their record can answer surveys';
    end if;
  end if;
  new.version := s.version;
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.survey_id := old.survey_id;
    new.created_at := old.created_at;
    if old.submitted_at is not null and not s.editable and (select auth.uid()) is not null then
      raise exception 'This survey can no longer be changed after it was submitted';
    end if;
    -- Once submitted, it stays submitted (later saves update the answers)
    if new.submitted_at is null then new.submitted_at := old.submitted_at; end if;
  end if;
  return new;
end $$;
drop trigger if exists survey_responses_before_write on public.survey_responses;
create trigger survey_responses_before_write before insert or update on public.survey_responses
  for each row execute function public.survey_responses_before_write();

-- Results for staff. Anonymous surveys never show names. Program chairs see only their program.
create or replace function public.survey_results(p_survey uuid)
returns table(response_id uuid, name text, course text, year int, answers jsonb, submitted_at timestamptz, updated_at timestamptz, version int)
language plpgsql stable security definer set search_path to ''
as $$
declare s public.surveys; my_course text := public.admin_course(); my_role text := public.app_role();
begin
  select * into s from public.surveys where id = p_survey;
  if not found then raise exception 'Survey not found'; end if;
  if not (coalesce(my_role in ('admin', 'superadmin'), false)
          or (my_course is not null and (cardinality(s.programs) = 0 or my_course = any (s.programs)))) then
    raise exception 'Not allowed';
  end if;
  return query
    select r.id,
           case when s.anonymous then null else nullif(trim(concat(a.data->>'lastName', ', ', a.data->>'givenName', ' ', a.data->>'middleName')), ',') end,
           a.course, nullif(split_part(a.batch, '-', 2), '')::int, r.answers, r.submitted_at, r.updated_at, r.version
    from public.survey_responses r
    left join public.alumni_records a on a.id = r.record_id
    where r.survey_id = p_survey and (my_course is null or a.course = my_course)
    order by r.submitted_at desc nulls last;
end $$;

create or replace function public.survey_response_counts()
returns table(survey_id uuid, submitted int, started int)
language sql stable security definer set search_path to ''
as $$
  select r.survey_id, count(*) filter (where r.submitted_at is not null)::int, count(*)::int
  from public.survey_responses r
  join public.surveys s on s.id = r.survey_id
  left join public.alumni_records a on a.id = r.record_id
  where public.app_role() in ('admin', 'superadmin')
     or (public.admin_course() is not null and a.course = public.admin_course())
  group by r.survey_id
$$;

revoke all on function public.my_class(), public.survey_open_for_me(uuid), public.i_answered(uuid),
  public.can_manage_survey(text[]), public.survey_results(uuid), public.survey_response_counts() from public, anon;
grant execute on function public.my_class(), public.survey_open_for_me(uuid), public.i_answered(uuid),
  public.can_manage_survey(text[]), public.survey_results(uuid), public.survey_response_counts() to authenticated;
revoke all on public.surveys, public.survey_responses from anon;
grant select, insert, update, delete on public.surveys to authenticated;
grant select, insert, update on public.survey_responses to authenticated;

-- The BSIT PEO survey moves into the builder (same question ids, so earlier answers still match)
insert into public.surveys (id, title, description, programs, status, required, anonymous, editable, definition, created_by)
values ('5e7a2c1e-0b1d-4c0a-9f7e-1b5a0e0c0001', 'BSIT Program Educational Objectives (PEO) Survey', 'Dear alumni, as a graduate of the BS Information Technology program, please answer this survey on the Program Educational Objectives. Your answers help us see how well the program prepared you for your career and improve the curriculum for future IT professionals. All responses are kept confidential and used only for academic and program evaluation. (BSIT Program Chair)',
        '{BSIT}', 'open', true, false, true, '{"sections":[{"id":"s1","title":"B. Employment and Career Progression","questions":[{"id":"firstJobPosition","type":"short","label":"First job after graduation: Position","help":"Leave empty if none yet","required":false},{"id":"firstJobCompany","type":"short","label":"First job after graduation: Company","required":false},{"id":"monthsToFirstJob","type":"number","label":"Time taken to secure first employment after graduation","min":0,"max":600,"suffix":"months (0 if hired right after graduation)","required":true},{"id":"promoted","type":"yesno","label":"Have you been promoted?","required":true},{"id":"roleChanged","type":"yesno","label":"Has your role in the company changed?","required":true},{"id":"leadership","type":"yesno","label":"Do you have leadership responsibilities?","required":true},{"id":"managerial","type":"yesno","label":"Do you have managerial responsibilities?","required":true},{"id":"jobRelevantToIT","type":"yesno","label":"Is your current job relevant to the field of Information Technology?","required":true}]},{"id":"s2","title":"C. Assessment of Program Educational Objectives (PEOs)","questions":[{"id":"peo1","type":"likert","label":"I can apply technical knowledge to troubleshoot and solve IT-related problems efficiently.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo2","type":"likert","label":"I can integrate usability principles into IT system development to enhance user experience.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo3","type":"likert","label":"My work in IT has positively contributed to my organization and society.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo4","type":"likert","label":"I prepare to design, develop, and deploy computer-based systems that meet user requirements, industry standards, and technical constraints.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo5","type":"likert","label":"I can adapt my communication style to effectively collaborate with different team members in a professional setting.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo6","type":"likert","label":"I take responsibility for ensuring the ethical and responsible use of technology in my professional work.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true},{"id":"peo7","type":"likert","label":"I understand and follow best practices for ensuring digital security in my professional work.","options":["Strongly Disagree","Disagree","Neutral","Agree","Strongly Agree"],"required":true}]},{"id":"s3","title":"D. Further Education and Certifications","questions":[{"id":"postgrad","type":"single","label":"Have you pursued postgraduate studies after graduating from the BS Information Technology program at Occidental Mindoro State College?","options":["Yes, I am currently enrolled in postgraduate studies.","Yes, I have already completed postgraduate studies.","No, but I plan to pursue postgraduate studies in the future.","No, I do not have plans to pursue postgraduate studies."],"required":true},{"id":"certifications","type":"single","label":"Have you obtained any professional certifications or licenses?","options":["Yes, I have obtained a professional license.","Yes, I have obtained other professional certifications (e.g., Project Management, Cybersecurity, Cloud Computing, Data Analytics, etc.).","No, but I am currently in the process of obtaining a certification or license.","No, I have not obtained any professional certifications or licenses."],"specify":"If yes, please specify the licenses and certifications","required":true},{"id":"furtherStudies","type":"single","label":"Do you have an interest in or recommendations for further studies in specific areas?","options":["Yes, I am interested in pursuing further studies in a specific area.","Yes, I recommend further studies in specific areas for future graduates.","No, I am not interested in pursuing further studies."],"specify":"If yes, please specify the area(s) of interest or recommendation","required":true}]},{"id":"s4","title":"E. General Feedback and Recommendations","questions":[{"id":"satisfaction","type":"rating","label":"How satisfied are you with the BS Information Technology program at Occidental Mindoro State College?","options":["1 - Very Dissatisfied","2 - Dissatisfied","3 - Neutral","4 - Satisfied","5 - Very Satisfied"],"required":true},{"id":"strengths","type":"multi","label":"What do you consider as the key strengths of graduates from the BS Information Technology program at Occidental Mindoro State College? (Select all that apply)","options":["Strong technical knowledge and problem-solving skills","Proficiency in programming, networking, and database management","Effective communication and teamwork abilities","Adaptability and willingness to learn","Professionalism and strong work ethic","Leadership and project management skills","Creativity and innovation in IT solutions","Cybersecurity awareness and best practices"],"allowOther":true,"required":true},{"id":"curriculum","type":"multi","label":"What suggestions do you have for improving the BS Information Technology curriculum at Occidental Mindoro State College? (Select all that apply)","options":["Incorporate more hands-on training and laboratory exercises","Enhance internship and industry immersion opportunities","Include advanced courses in cybersecurity, cloud computing, or artificial intelligence","Improve access to modern IT tools and software (e.g., AWS, Azure, Python, Java, SQL)","Integrate more project management and business-related courses","Strengthen licensure exam review and preparation support (e.g., for IT certifications)","Provide more research and innovation opportunities","Increase collaboration with industry professionals and alumni"],"allowOther":true,"required":true},{"id":"skills","type":"multi","label":"What additional skills or competencies do you think should be included in the academic program of BS Information Technology at Occidental Mindoro State College to better prepare graduates for the workplace? (Select all that apply)","options":["Advanced technical skills in IT (e.g., cybersecurity, software development, cloud computing)","Proficiency in modern programming languages (e.g., Python, JavaScript, C#, SQL)","Project management and leadership training","Effective communication and technical writing skills","Business and entrepreneurship in IT","Data science and analytics","Ethical hacking and penetration testing","Hands-on training and industry exposure","Innovation and problem-solving skills"],"allowOther":true,"required":true},{"id":"mentor","type":"single","label":"Are you willing to mentor current students or participate in alumni engagement activities?","options":["Yes, I am willing to mentor current students.","Yes, I am willing to participate in alumni engagement activities (e.g., career talks, networking events, workshops).","Yes, I am willing to do both mentoring and alumni engagement activities.","No, I am not available for these activities at the moment."],"required":true}]}]}'::jsonb, null)
on conflict (id) do nothing;

insert into public.survey_responses (survey_id, user_id, record_id, answers, submitted_at, updated_at)
select '5e7a2c1e-0b1d-4c0a-9f7e-1b5a0e0c0001', r.user_id, r.id, coalesce(r.data->'peoSurvey'->'answers', '{}'::jsonb),
       nullif(r.data->'peoSurvey'->>'completedAt', '')::timestamptz,
       coalesce(nullif(r.data->'peoSurvey'->>'updatedAt', '')::timestamptz, now())
from public.alumni_records r
where r.user_id is not null and r.data ? 'peoSurvey'
on conflict (survey_id, user_id) do nothing;

-- Trigger functions are not meant to be called directly
revoke all on function public.surveys_before_write(), public.survey_responses_before_write() from public, anon, authenticated;
