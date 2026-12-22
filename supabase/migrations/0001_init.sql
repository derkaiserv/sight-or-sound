-- Reaction-Time Study Portal: tables, security rules and participant functions.
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Researchers: only users listed here can read or change data.
-- ---------------------------------------------------------------
create table if not exists public.researchers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create or replace function public.is_researcher()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.researchers where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------
-- Sessions (one per participant visit)
-- ---------------------------------------------------------------
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  participant_code text not null unique,
  client_secret uuid not null,            -- known only to the participant's browser; never exported
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  consent_version text not null,
  age_years int check (age_years is null or age_years between 18 and 99), -- null = prefer not to say
  gender text not null check (gender in ('woman','man','non_binary','prefer_not_to_say')),
  handedness text not null check (handedness in ('right','left','both')),
  response_hand text not null check (response_hand in ('right','left')),
  headphones boolean not null,
  input_method text check (input_method in ('keyboard','touch')),
  device_type text check (device_type in ('desktop','tablet','phone')),
  user_agent text,
  screen_width int,
  screen_height int,
  refresh_rate_hz numeric(6,2),
  audio_base_latency_ms numeric(8,2),
  audio_output_latency_ms numeric(8,2),
  status text not null default 'in_progress' check (status in ('in_progress','completed','abandoned')),
  too_early_main int,                     -- set when the session is completed
  too_early_practice int,
  excluded boolean not null default false,
  exclusion_reason text,
  is_seed boolean not null default false
);

-- ---------------------------------------------------------------
-- Trials (practice and main)
-- ---------------------------------------------------------------
create table if not exists public.trials (
  id uuid primary key,                    -- made in the browser so retries never duplicate a trial
  session_id uuid not null references public.sessions(id) on delete cascade,
  phase text not null check (phase in ('practice','main')),
  trial_index int not null,
  condition text not null check (condition in ('light','sound')),
  foreperiod_ms numeric(8,2) not null,
  onset_ts double precision,
  response_ts double precision,
  rt_ms numeric(8,2),
  outcome text not null check (outcome in ('valid','early','miss','interrupted')),
  created_at timestamptz not null default now()
);
create index if not exists trials_session_idx on public.trials(session_id);

-- ---------------------------------------------------------------
-- Row Level Security
-- Anonymous visitors get NO direct table access at all. They can only call
-- the three functions below, which insert their own session/trials and
-- update their own in-progress session. Nobody but researchers can read.
-- ---------------------------------------------------------------
alter table public.sessions enable row level security;
alter table public.trials enable row level security;
alter table public.researchers enable row level security;

revoke all on public.sessions, public.trials, public.researchers from anon;
grant select, update, delete on public.sessions to authenticated;
grant select, delete on public.trials to authenticated;
grant select on public.researchers to authenticated;

drop policy if exists "researchers read sessions" on public.sessions;
create policy "researchers read sessions" on public.sessions
  for select to authenticated using (public.is_researcher());
drop policy if exists "researchers update sessions" on public.sessions;
create policy "researchers update sessions" on public.sessions
  for update to authenticated using (public.is_researcher()) with check (public.is_researcher());
drop policy if exists "researchers delete sessions" on public.sessions;
create policy "researchers delete sessions" on public.sessions
  for delete to authenticated using (public.is_researcher());

drop policy if exists "researchers read trials" on public.trials;
create policy "researchers read trials" on public.trials
  for select to authenticated using (public.is_researcher());
drop policy if exists "researchers delete trials" on public.trials;
create policy "researchers delete trials" on public.trials
  for delete to authenticated using (public.is_researcher());

drop policy if exists "researcher sees self" on public.researchers;
create policy "researcher sees self" on public.researchers
  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------
-- Participant functions (callable without login)
-- ---------------------------------------------------------------
create or replace function public.start_session(p jsonb)
returns table (session_id uuid, participant_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_id uuid;
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i int;
begin
  loop
    v_code := 'RT-';
    for i in 1..4 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from sessions s where s.participant_code = v_code);
  end loop;

  insert into sessions (
    participant_code, client_secret, consent_version, age_years, gender,
    handedness, response_hand, headphones, input_method, device_type, user_agent,
    screen_width, screen_height, refresh_rate_hz, audio_base_latency_ms, audio_output_latency_ms
  ) values (
    v_code, (p->>'client_secret')::uuid, p->>'consent_version', nullif(p->>'age_years','')::int, p->>'gender',
    p->>'handedness', p->>'response_hand', (p->>'headphones')::boolean, p->>'input_method', p->>'device_type',
    left(p->>'user_agent', 500), (p->>'screen_width')::int, (p->>'screen_height')::int,
    (p->>'refresh_rate_hz')::numeric, (p->>'audio_base_latency_ms')::numeric, (p->>'audio_output_latency_ms')::numeric
  ) returning id into v_id;

  return query select v_id, v_code;
end $$;

create or replace function public.save_trials(p_session uuid, p_secret uuid, p_trials jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from sessions where id = p_session and client_secret = p_secret and status in ('in_progress','abandoned')) then
    raise exception 'session not writable';
  end if;
  insert into trials (id, session_id, phase, trial_index, condition, foreperiod_ms, onset_ts, response_ts, rt_ms, outcome)
  select (t->>'id')::uuid, p_session, t->>'phase', (t->>'trial_index')::int, t->>'condition',
         (t->>'foreperiod_ms')::numeric, (t->>'onset_ts')::double precision, (t->>'response_ts')::double precision,
         (t->>'rt_ms')::numeric, t->>'outcome'
  from jsonb_array_elements(p_trials) t
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.update_session(p_session uuid, p_secret uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  update sessions set
    status = coalesce(p->>'status', status),
    completed_at = case when p->>'status' = 'completed' then now() else completed_at end,
    input_method = coalesce(p->>'input_method', input_method),
    too_early_main = coalesce((p->>'too_early_main')::int, too_early_main),
    too_early_practice = coalesce((p->>'too_early_practice')::int, too_early_practice)
  where id = p_session and client_secret = p_secret and status in ('in_progress','abandoned')
    and coalesce(p->>'status','in_progress') in ('in_progress','completed','abandoned');
end $$;

revoke all on function public.start_session(jsonb), public.save_trials(uuid, uuid, jsonb),
  public.update_session(uuid, uuid, jsonb) from public;
grant execute on function public.start_session(jsonb), public.save_trials(uuid, uuid, jsonb),
  public.update_session(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.is_researcher() to authenticated;
