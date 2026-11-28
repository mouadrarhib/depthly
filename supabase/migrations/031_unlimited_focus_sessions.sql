-- All plans can start focus sessions without a monthly quota.
-- Keep the existing RPC signature, privileges, and timer validation.
create or replace function public.start_timer_run(
  p_type public.session_type,
  p_timer_mode public.timer_mode_type,
  p_target_seconds integer,
  p_timezone text,
  p_project_id uuid default null,
  p_task_id uuid default null,
  p_title text default null,
  p_notes text default null
)
returns public.active_timer_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.active_timer_runs;
begin
  if auth.uid() is null then
    raise exception using message = 'AUTHENTICATION_REQUIRED', errcode = 'P0001';
  end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception using message = 'TIMEZONE_INVALID', errcode = 'P0001';
  end if;
  if p_timer_mode = 'pomodoro'
    and (p_target_seconds is null or p_target_seconds not between 60 and 14400)
  then
    raise exception using message = 'TIMER_TARGET_INVALID', errcode = 'P0001';
  end if;
  if p_timer_mode = 'free' then p_target_seconds := null; end if;
  if p_project_id is not null and not exists(
    select 1 from public.projects where id = p_project_id and user_id = auth.uid()
  ) then
    raise exception using message = 'PROJECT_INVALID', errcode = 'P0001';
  end if;
  if p_task_id is not null and not exists(
    select 1 from public.tasks
    where id = p_task_id and user_id = auth.uid()
      and (p_project_id is null or project_id = p_project_id)
  ) then
    raise exception using message = 'TASK_INVALID', errcode = 'P0001';
  end if;

  if not exists(select 1 from public.profiles where id = auth.uid()) then
    raise exception using message = 'PROFILE_NOT_FOUND', errcode = 'P0001';
  end if;

  insert into public.active_timer_runs(
    user_id, type, timer_mode, target_seconds, status, segment_started_at,
    timezone, project_id, task_id, title, notes
  ) values (
    auth.uid(), p_type, p_timer_mode, p_target_seconds, 'running', now(),
    p_timezone, p_project_id, p_task_id, nullif(trim(p_title), ''),
    nullif(trim(p_notes), '')
  ) returning * into v_run;
  return v_run;
exception
  when unique_violation then
    raise exception using message = 'ACTIVE_TIMER_EXISTS', errcode = 'P0001';
end;
$$;
