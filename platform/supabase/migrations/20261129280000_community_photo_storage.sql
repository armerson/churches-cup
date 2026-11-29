-- Real photo upload for community posts. Until now "photo"/image posts
-- only accepted a pasted external URL (create_post()'s p_image_url is
-- just stored as-is, no validation that it's even an image) — this
-- adds a Supabase Storage bucket so a user can upload a file directly
-- from their device instead of needing to host it somewhere else
-- first. create_post() itself is unchanged: it still just stores
-- whatever URL it's given, which is now either a pasted external URL
-- (still allowed, nothing removed) or this bucket's own public URL.
--
-- Supabase Storage is implemented as ordinary Postgres tables
-- (storage.buckets, storage.objects) with RLS, managed the same way
-- as everything else in this schema — but unlike every other
-- migration here, this can't be exercised against the local
-- verification harness (pg_ctlcluster 16 main + the auth stub): that
-- harness has no storage schema at all, and the real Storage API's
-- own upload/signing/public-URL-serving behaviour lives outside
-- Postgres entirely. This is the same already-documented gap as
-- Realtime/Edge Functions (see "Database" in AGENTS.md's Architecture
-- section) — the RLS policy *shape* below mirrors Supabase's own
-- documented per-user-folder pattern exactly, but has only been
-- reasoned about, not run.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-photos', 'community-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

-- A user may only upload into their OWN folder (object path
-- "<user_id>/<filename>") — this is what actually stops one user
-- from filling another user's "namespace" with junk, not anything
-- about the post itself (create_post()'s own authorization is
-- unaffected either way: a forged image_url pointing at someone
-- else's upload would still work, same as a forged external URL
-- already would). storage.foldername() is Supabase's own helper,
-- splitting "a/b/c.jpg" into ARRAY['a','b'] — [1] is the top-level
-- folder.
create policy "users upload into their own folder"
  on storage.objects for insert
  with check (
    bucket_id = 'community-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users delete their own uploads"
  on storage.objects for delete
  using (
    bucket_id = 'community-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- The bucket's own `public = true` flag is what actually serves a
-- public URL without any auth check at the Storage API's
-- `/object/public/...` route — this SELECT policy only matters for
-- anything hitting storage.objects through PostgREST/the
-- authenticated `/object/...` route instead, which this app doesn't
-- use, but is still worth having so an authenticated listing isn't
-- silently empty if anything ever does.
create policy "community photos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'community-photos');
