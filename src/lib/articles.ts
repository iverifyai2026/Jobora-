import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

/**
 * Articles on the site pages.
 *
 * The owner account writes them from /admin/articles. The browser talks to the
 * `public.articles` table with the publishable key, and Row Level Security does
 * the real check: everyone reads published rows, and only the owner email may
 * insert, update or delete. The email below is the owner sign-in account, not
 * the public support address (see lib/contact.ts).
 */
export const ADMIN_EMAIL = 'jobora2026@gmail.com'

export const ARTICLE_SECTIONS = [
  { id: 'about', label: 'About us', path: '/aboutus' },
  { id: 'how-it-works', label: 'How it works', path: '/howitworks' },
  { id: 'blog', label: 'Blog', path: '/blog' },
  { id: 'privacy', label: 'Privacy policy', path: '/privacy' },
  { id: 'terms', label: 'Terms of service', path: '/terms' },
] as const

export type ArticleSection = (typeof ARTICLE_SECTIONS)[number]['id']

export type Article = {
  id: string
  section: ArticleSection
  title: string
  summary: string | null
  image_url: string | null
  body: string
  published: boolean
  created_at: string
  updated_at: string
}

export type ArticleInput = {
  id?: string
  section: ArticleSection
  title: string
  summary: string
  image_url: string
  body: string
  published: boolean
}

const COLUMNS = 'id, section, title, summary, image_url, body, published, created_at, updated_at'

/** Public storage bucket for article cover images. */
export const ARTICLE_IMAGE_BUCKET = 'article-images'
export const ARTICLE_IMAGE_MAX_BYTES = 5 * 1024 * 1024
const ARTICLE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']

/** True only for the Jobora owner account. The database checks this too. */
export function isAdmin(user: User | null): boolean {
  return (user?.email ?? '').trim().toLowerCase() === ADMIN_EMAIL
}

/**
 * Articles for one page, newest first. Row Level Security hides drafts from
 * everyone except the owner, so the same call serves the page and the editor.
 */
export async function listArticles(section: ArticleSection): Promise<Article[]> {
  const { data, error } = await supabase
    .from('articles')
    .select(COLUMNS)
    .eq('section', section)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as Article[]
}

/** The address of one published post. */
export function articlePath(id: string): string {
  return `/blog/${id}`
}

/** One published post, or null when it is missing or still a draft. */
export async function getArticle(id: string): Promise<Article | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { data, error } = await supabase
    .from('articles')
    .select(COLUMNS)
    .eq('id', id)
    .eq('published', true)
    .maybeSingle()

  if (error) throw error
  return (data as Article | null) ?? null
}

export type SaveResult = { ok: true; article: Article } | { ok: false; message: string }

function describeWriteError(message: string | undefined): string {
  const raw = (message ?? '').trim()
  const lower = raw.toLowerCase()
  if (!raw) return 'Could not save the article. Try again.'
  if (lower.includes('row-level security') || lower.includes('permission denied'))
    return 'This account may not write articles.'
  if (lower.includes('failed to fetch') || lower.includes('network'))
    return 'Cannot reach the server. Check your connection and try again.'
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

/** Create an article, or update the one with `id`. */
export async function saveArticle(input: ArticleInput): Promise<SaveResult> {
  const payload = {
    section: input.section,
    title: input.title.trim(),
    summary: input.summary.trim() || null,
    image_url: input.image_url.trim() || null,
    body: input.body.trim(),
    published: input.published,
  }

  const query = input.id
    ? supabase.from('articles').update(payload).eq('id', input.id)
    : supabase.from('articles').insert(payload)

  const { data, error } = await query.select(COLUMNS).single()
  if (error) return { ok: false, message: describeWriteError(error.message) }
  return { ok: true, article: data as Article }
}

/** Upload a cover image for an article and return its public address. */
export async function uploadArticleImage(
  file: File,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!ARTICLE_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, message: 'Choose a JPG, PNG, WebP, GIF or AVIF image.' }
  }
  if (file.size > ARTICLE_IMAGE_MAX_BYTES) {
    return { ok: false, message: 'The image must be 5 MB or smaller.' }
  }

  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage.from(ARTICLE_IMAGE_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    upsert: false,
    contentType: file.type,
  })
  if (error) {
    const lower = error.message.toLowerCase()
    if (lower.includes('row-level security') || lower.includes('permission denied')) {
      return { ok: false, message: 'This account may not upload images.' }
    }
    if (lower.includes('bucket')) {
      return { ok: false, message: 'The image storage is not ready. Try again later.' }
    }
    return { ok: false, message: 'Could not upload the image. Try again.' }
  }

  const { data } = supabase.storage.from(ARTICLE_IMAGE_BUCKET).getPublicUrl(path)
  return { ok: true, url: data.publicUrl }
}

export async function deleteArticle(id: string): Promise<{ ok: boolean; message?: string }> {
  const { error } = await supabase.from('articles').delete().eq('id', id)
  if (error) return { ok: false, message: describeWriteError(error.message) }
  return { ok: true }
}

/** "12 December 2026" — the date shown above an article. */
export function articleDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}
