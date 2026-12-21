-- The cast of presenters for UGC videos: AI-made faces and real people who agreed to appear, each with a voice.
create table if not exists public.motion_cast (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('ai', 'person')),
  -- who they are on camera, in a line ("Warm Lagos accountant in her thirties, plain-spoken")
  role text not null default '',
  -- the portrait the avatar model animates (9:16), kept as a team-library image asset
  portrait uuid references public.motion_assets(id) on delete set null,
  -- the description an AI-made presenter was generated from
  prompt text,
  voice_id text,
  voice_name text,
  -- how they move and sound on camera (sent to the avatar model where it takes a prompt)
  style text not null default '',
  -- for a real person: who agreed, to what, and when
  consent jsonb,
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint motion_cast_person_consent check (kind <> 'person' or consent is not null)
);

alter table public.motion_cast enable row level security;
create policy "team read" on public.motion_cast for select using (public.is_member());
create policy "team add" on public.motion_cast for insert with check (public.is_member());
create policy "team edit" on public.motion_cast for update using (public.is_member()) with check (public.is_member());
create policy "producers delete" on public.motion_cast for delete using (public.has_role(array['admin', 'producer']));

-- avatar takes run as their own background job
alter table public.motion_jobs drop constraint if exists motion_jobs_kind_check;
alter table public.motion_jobs add constraint motion_jobs_kind_check check (kind = any (array['generate', 'review', 'script', 'import', 'imagegen', 'plan', 'produce', 'voice', 'music', 'fetch', 'videogen', 'sfx', 'lottie', 'avatar']));

-- versions saved when the takes arrive
alter table public.motion_versions drop constraint if exists motion_versions_source_check;
alter table public.motion_versions add constraint motion_versions_source_check check (source = any (array['ai', 'review', 'manual', 'restore', 'script', 'avatar']));
