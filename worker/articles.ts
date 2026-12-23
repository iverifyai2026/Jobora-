/**
 * Published blog posts for the Worker.
 *
 * The browser reads the `articles` table with the publishable key and Row Level
 * Security. The Worker needs one extra thing — a sitemap and a server-rendered
 * post page — so it reads the same table over PostgREST with the server key.
 * The key stays in the Worker and is sent only to the project's own origin.
 */
import type { Env } from './supabase'
import { escapeHtml } from './html'

export type PublicArticle = {
  id: string
  title: string
  summary: string | null
  image_url: string | null
  body: string
  created_at: string
  updated_at: string
}

export type BlogPostSummary = {
  id: string
  title: string
  summary: string | null
  updated_at: string
}

export const ARTICLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function restBase(env: Env): string | null {
  const raw = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  if (!raw) return null
  try {
    const url = new URL(raw)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null
    return raw
  } catch {
    return null
  }
}

async function restRows(env: Env, query: string): Promise<Array<Record<string, unknown>>> {
  const base = restBase(env)
  const key = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  if (!base || !key) return []

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8_000)
  try {
    const response = await fetch(`${base}/rest/v1/articles?${query}`, {
      headers: {
        accept: 'application/json',
        apikey: key,
        authorization: `Bearer ${key}`,
        'x-client-info': 'jobora-worker',
      },
      signal: controller.signal,
    })
    if (!response.ok) return []
    const rows = (await response.json()) as unknown
    if (!Array.isArray(rows)) return []
    return rows.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function toSummary(row: Record<string, unknown>): BlogPostSummary | null {
  const id = text(row.id)
  const title = text(row.title)
  if (!id || !title) return null
  return {
    id,
    title,
    summary: text(row.summary) || null,
    updated_at: text(row.updated_at),
  }
}

function toArticle(row: Record<string, unknown>): PublicArticle | null {
  const summary = toSummary(row)
  if (!summary) return null
  return {
    ...summary,
    image_url: text(row.image_url) || null,
    body: text(row.body),
    created_at: text(row.created_at),
  }
}

/** One published post, or null when it is missing or still a draft. */
export async function fetchPublishedArticle(env: Env, id: string): Promise<PublicArticle | null> {
  if (!ARTICLE_ID.test(id)) return null
  const rows = await restRows(
    env,
    `id=eq.${encodeURIComponent(id)}&published=eq.true&select=id,title,summary,image_url,body,created_at,updated_at&limit=1`,
  )
  const article = rows.map(toArticle).find((entry): entry is PublicArticle => Boolean(entry))
  return article ?? null
}

/** Every published blog post, newest first. Used by the blog page and sitemap. */
export async function listPublishedBlogPosts(env: Env): Promise<BlogPostSummary[]> {
  const rows = await restRows(
    env,
    'section=eq.blog&published=eq.true&select=id,title,summary,updated_at&order=created_at.desc&limit=200',
  )
  return rows.map(toSummary).filter((entry): entry is BlogPostSummary => Boolean(entry))
}

/** Links to the published posts, for the server-rendered blog page. */
export function blogPostLinks(posts: BlogPostSummary[]): string {
  if (posts.length === 0) return ''
  const items = posts
    .map(
      (post) =>
        `<li style="margin:0 0 12px"><a href="/blog/${post.id}" style="color:#c6ff3f;text-decoration:none;font-weight:600">${escapeHtml(post.title)}</a>${
          post.summary
            ? `<br><span style="color:#c8cec3;font-size:14px;line-height:1.55">${escapeHtml(post.summary)}</span>`
            : ''
        }</li>`,
    )
    .join('')
  return `<section style="margin:0 0 30px"><h2 style="font-size:17px;margin:0 0 12px">Latest posts</h2><ul style="list-style:none;padding:0;margin:0">${items}</ul></section>`
}
