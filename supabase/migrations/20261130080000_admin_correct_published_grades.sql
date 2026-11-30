-- Atomic, service-only correction of already official marks.
create or replace function public.admin_correct_published_grades(
  p_institution_id uuid, p_evaluation_id uuid, p_actor_id uuid,
  p_expected_version integer, p_items jsonb, p_comment text
) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  e public.grade_evaluations%rowtype;
  old_ids uuid[];
  n integer;
  next_version integer;
  stamp timestamptz := now();
begin
  if not exists (
    select 1 from public.profiles p join public.user_roles r
      on r.profile_id=p.id and r.institution_id=p.institution_id
    where p.id=p_actor_id and p.institution_id=p_institution_id
      and r.role::text in ('admin','super_admin')
  ) then raise exception 'CORRECTION_FORBIDDEN'; end if;

  select g.* into e from public.grade_evaluations g
    join public.classes c on c.id=g.class_id
    where g.id=p_evaluation_id and c.institution_id=p_institution_id
    for update of g;
  if not found then raise exception 'CORRECTION_FORBIDDEN'; end if;
  if e.is_published is distinct from true or e.publication_status is distinct from 'published'
    or e.publication_version is distinct from p_expected_version
  then raise exception 'CORRECTION_CONFLICT'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'CORRECTION_INVALID'; end if;
  n := jsonb_array_length(p_items);
  if n < 1 or n > 300 then raise exception 'CORRECTION_INVALID'; end if;
  if (select count(distinct x.student_id) from jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric)) <> n
    or exists (select 1 from jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric)
      where x.old_score is null or x.score is null or x.score < 0 or x.score > e.scale
         or x.score <> round(x.score,2) or x.score = x.old_score)
  then raise exception 'CORRECTION_INVALID'; end if;

  perform 1 from public.student_grades where evaluation_id=e.id for update;
  perform 1 from public.grade_published_scores where evaluation_id=e.id and is_current for update;
  select array_agg(id) into old_ids from public.grade_published_scores where evaluation_id=e.id and is_current;
  if old_ids is null or exists (
    select 1 from public.grade_published_scores s where s.id=any(old_ids)
      and (s.institution_id is distinct from p_institution_id or s.class_id is distinct from e.class_id
        or s.publication_version is distinct from p_expected_version or s.scale is distinct from e.scale::numeric)
  ) then raise exception 'CORRECTION_SNAPSHOT_UNAVAILABLE'; end if;
  -- Do not publish another user's pending edits or overwrite an unseen change.
  if exists (
    select 1 from
      (select student_id,score from public.student_grades where evaluation_id=e.id) w
      full join (select student_id,score from public.grade_published_scores where id=any(old_ids)) s using (student_id)
      where w.student_id is null or s.student_id is null or w.score is distinct from s.score
  ) then raise exception 'CORRECTION_CONFLICT'; end if;
  if (select count(*) from jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric)
      join public.grade_published_scores s on s.student_id=x.student_id and s.id=any(old_ids)
      where s.score=x.old_score) <> n
  then raise exception 'CORRECTION_CONFLICT'; end if;

  update public.student_grades g set score=x.score, updated_by=p_actor_id
    from jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric)
    where g.evaluation_id=e.id and g.student_id=x.student_id;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric)
    join public.student_grades g on g.evaluation_id=e.id and g.student_id=x.student_id
    where g.score is distinct from x.score)
  then raise exception 'CORRECTION_INVALID'; end if;

  next_version := e.publication_version + 1;
  update public.grade_published_scores set is_current=false where id=any(old_ids);
  insert into public.grade_published_scores (
    institution_id,class_id,evaluation_id,student_id,subject_id,subject_component_id,teacher_id,
    eval_date,eval_kind,score,scale,coeff,publication_version,is_current,published_at,published_by,
    push_queued_at,sms_digest_queued_at
  )
  select s.institution_id,s.class_id,s.evaluation_id,s.student_id,s.subject_id,s.subject_component_id,s.teacher_id,
    s.eval_date,s.eval_kind,coalesce(x.score,s.score),s.scale,s.coeff,next_version,true,stamp,p_actor_id,
    case when x.student_id is null then stamp else null end,stamp
  from public.grade_published_scores s
  left join jsonb_to_recordset(p_items) as x(student_id uuid, old_score numeric, score numeric) on x.student_id=s.student_id
  where s.id=any(old_ids);

  update public.grade_evaluations set publication_version=next_version,published_at=stamp,
    reviewed_at=stamp,reviewed_by=p_actor_id,review_comment=coalesce(nullif(trim(p_comment),''),'Correction administrative')
    where id=e.id;
  insert into public.grade_publication_events(institution_id,evaluation_id,actor_profile_id,action,comment)
    values(p_institution_id,e.id,p_actor_id,'republished',coalesce(nullif(trim(p_comment),''),'Correction administrative'));
  return next_version;
end;
$$;
revoke all on function public.admin_correct_published_grades(uuid,uuid,uuid,integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.admin_correct_published_grades(uuid,uuid,uuid,integer,jsonb,text) to service_role;
