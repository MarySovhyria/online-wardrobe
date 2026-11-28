-- Apply once to an existing or freshly initialised wardrobe database.
-- Phase 1 is additive and does not change clothing, outfits or their policies.
begin;
create table public.user_avatars (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
    model_path text not null check (starts_with(model_path, user_id::text || '/') and char_length(model_path) between 42 and 200),
    skeleton_version text not null default 'custom' check (char_length(skeleton_version) <= 100),
    measurements jsonb not null default '{}' check (jsonb_typeof(measurements) = 'object' and octet_length(measurements::text) <= 4096),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table public.user_avatars enable row level security;
revoke all on public.user_avatars from public, anon, authenticated;
grant select, insert, update, delete on public.user_avatars to authenticated;
create policy avatar_owner on public.user_avatars for all to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 15728640, array['model/gltf-binary', 'application/octet-stream']::text[]);
create policy avatar_storage_owner on storage.objects for all to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
commit;
-- Run the two-account smoke tests in docs/fitting-room/README.md before release.
-- Database row deletion does not delete files; use the Storage API for cleanup.
