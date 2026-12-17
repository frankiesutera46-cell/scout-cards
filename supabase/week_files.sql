-- Game week files: a file a coach attaches to a week kept in Team files is readable by the rest of the staff.
-- Files sit in the playbook-cards bucket under <uploader>/tfweek/<id>/<name>. The uploader's own-folder rule already
-- lets him read, write and delete them; this adds a read-only rule for the other coaches on the same staff.
-- Files attached to a week in a coach's own library (<uploader>/week/...) are not covered: those stay his alone.
-- Safe to run again.

create or replace function public.jb_week_file_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select (storage.foldername(p_name))[2] = 'tfweek' and exists (
    select 1 from public.teams te
    where public.jb_team_active(te)
      and (te.owner = auth.uid()
           or exists (select 1 from public.team_members m where m.team_id = te.id and m.user_id = auth.uid() and m.joined_at is not null))
      and (te.owner::text = (storage.foldername(p_name))[1]
           or exists (select 1 from public.team_members m2 where m2.team_id = te.id and m2.joined_at is not null and m2.user_id::text = (storage.foldername(p_name))[1])))
$$;
revoke all on function public.jb_week_file_can_read(text) from public, anon;
grant execute on function public.jb_week_file_can_read(text) to authenticated;

drop policy if exists "playbook-cards: staff read week files" on storage.objects;
create policy "playbook-cards: staff read week files" on storage.objects
  for select to authenticated
  using (bucket_id = 'playbook-cards' and public.jb_week_file_can_read(name));
