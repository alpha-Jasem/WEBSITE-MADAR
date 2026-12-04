-- Social studio (الأدمن ← السوشيال): Madar's own marketing posts across X, Instagram, LinkedIn, TikTok and Snapchat.
-- Admin only. Posts are drafted here (by hand or generated), reviewed, then published; nothing is sent to a platform from this table. Additive only.

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('x', 'instagram', 'linkedin', 'tiktok', 'snapchat')),
  format text not null default 'post',
  pillar text not null default 'educate',
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 5000),
  hashtags text[] not null default '{}',
  cta text not null default '',
  image_needed boolean not null default false,
  image_brief text not null default '',
  image_url text,
  needs_real_data text not null default '',
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'needs_image', 'ready', 'scheduled', 'published')),
  published_url text,
  published_at timestamptz,
  batch_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists social_posts_status_idx on public.social_posts (status, scheduled_at);
create index if not exists social_posts_platform_idx on public.social_posts (platform, created_at desc);

alter table public.social_posts enable row level security;

drop policy if exists social_posts_admin_all on public.social_posts;
create policy social_posts_admin_all on public.social_posts
  for all to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
  with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists social_posts_service_all on public.social_posts;
create policy social_posts_service_all on public.social_posts
  for all to service_role using (true) with check (true);
