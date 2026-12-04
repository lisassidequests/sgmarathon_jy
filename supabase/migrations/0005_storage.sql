-- Private bucket for training screenshots/photos. Paths: <event_id>/<runner_id>/<uuid>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('training', 'training', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false;

create policy training_read on storage.objects for select to authenticated
  using (bucket_id = 'training' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy training_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'training'
    and (public.is_runner_self(((storage.foldername(name))[2])::uuid)
         or public.is_event_admin(((storage.foldername(name))[1])::uuid))
    and public.runner_event(((storage.foldername(name))[2])::uuid) = ((storage.foldername(name))[1])::uuid
  );

create policy training_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'training'
    and (public.is_runner_self(((storage.foldername(name))[2])::uuid)
         or public.is_event_admin(((storage.foldername(name))[1])::uuid))
  );
