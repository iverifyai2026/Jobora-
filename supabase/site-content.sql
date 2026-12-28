-- Editable text on the homepage call to action and the footer links.
-- Run this once in the Supabase SQL editor.
create table if not exists public.site_content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.site_content enable row level security;

-- Everyone may read site content.
drop policy if exists "site_content_public_read" on public.site_content;
create policy "site_content_public_read"
  on public.site_content for select
  using (true);

-- Only the Jobora owner account may write site content.
drop policy if exists "site_content_admin_write" on public.site_content;
create policy "site_content_admin_write"
  on public.site_content for all
  using (auth.jwt() ->> 'email' = 'jobora2026@gmail.com')
  with check (auth.jwt() ->> 'email' = 'jobora2026@gmail.com');