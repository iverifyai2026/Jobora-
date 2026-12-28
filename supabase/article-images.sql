-- Cover images for articles.
-- Run once in the Jobora Supabase project.

alter table public.articles add column if not exists image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'article-images',
  'article-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "article_images_read" on storage.objects;
create policy "article_images_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'article-images');

drop policy if exists "article_images_insert" on storage.objects;
create policy "article_images_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'article-images'
    and lower(auth.jwt() ->> 'email') = 'jobora2026@gmail.com'
  );

drop policy if exists "article_images_update" on storage.objects;
create policy "article_images_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'article-images'
    and lower(auth.jwt() ->> 'email') = 'jobora2026@gmail.com'
  )
  with check (
    bucket_id = 'article-images'
    and lower(auth.jwt() ->> 'email') = 'jobora2026@gmail.com'
  );

drop policy if exists "article_images_delete" on storage.objects;
create policy "article_images_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'article-images'
    and lower(auth.jwt() ->> 'email') = 'jobora2026@gmail.com'
  );
