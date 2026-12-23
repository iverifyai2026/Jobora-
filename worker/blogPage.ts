/**
 * /blog/<id>: one page per published blog post.
 *
 * The post is read from the `articles` table, then written into the built
 * shell with the post's own title, summary, date and body. A crawler reads the
 * article without JavaScript; a visitor gets the app, which shows the same post.
 */
import { articleBodyHtml, escapeHtml } from './html'
import { fetchPublishedArticle, ARTICLE_ID } from './articles'
import { htmlResponse, notFoundPage, readShell, renderDocument, siteFooterHtml } from './pages'
import { normalisePath, SITE_ORIGIN } from '../src/lib/seoPages'
import type { Env } from './supabase'

const PREFIX = '/blog/'

function plainText(body: string): string {
  return body
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^-\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function description(summary: string | null, body: string): string {
  const text = (summary ?? '').trim() || plainText(body)
  if (!text) return 'A post from the Jobora blog: notes on work and place.'
  return text.length > 155 ? `${text.slice(0, 152).trimEnd()}…` : text
}

function publishedDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function bodyHtml(article: {
  title: string
  summary: string | null
  image_url: string | null
  body: string
  created_at: string
}): string {
  const date = publishedDate(article.created_at)
  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:720px;margin:0 auto">
    <a href="/home" style="display:inline-flex;align-items:center;gap:8px;color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">jobora</a>
    <nav style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">
      <a href="/blog" style="color:#c8cec3;text-decoration:none">Blog</a>
      <a href="/home" style="color:#c8cec3;text-decoration:none">Job map</a>
      <a href="/lists" style="color:#c8cec3;text-decoration:none">Job list</a>
    </nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">Jobora blog</p>
    <h1 style="margin:0 0 12px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(article.title)}</h1>
    ${date ? `<p style="margin:0 0 22px;color:#8f958a;font-size:13px">${escapeHtml(date)}</p>` : ''}
    ${article.summary ? `<p style="margin:0 0 22px;font-size:17px;line-height:1.6;color:#c8cec3">${escapeHtml(article.summary)}</p>` : ''}
    ${article.image_url ? `<img src="${escapeHtml(article.image_url)}" alt="${escapeHtml(article.title)}" style="display:block;width:100%;height:auto;margin:0 0 24px;border-radius:12px" />` : ''}
    <div style="font-size:16px;line-height:1.65;color:#c8cec3">${articleBodyHtml(article.body)}</div>
    <p style="margin:30px 0 0"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    ${siteFooterHtml()}
  </div>
</div>`
}

/** Answer /blog/<id>, or null when the path is not a blog post. */
export async function handleBlogPost(request: Request, env: Env): Promise<Response | null> {
  const path = normalisePath(new URL(request.url).pathname)
  if (!path.startsWith(PREFIX)) return null

  const id = path.slice(PREFIX.length)
  if (!ARTICLE_ID.test(id)) return notFoundPage(request)

  const article = await fetchPublishedArticle(env, id)
  if (!article) return notFoundPage(request)

  const template = await readShell(request, env)
  if (!template) return notFoundPage(request)

  const canonicalPath = `${PREFIX}${article.id}`
  const metaTitle = `${article.title} | Jobora blog`
  const metaDescription = description(article.summary, article.body)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${SITE_ORIGIN}${canonicalPath}#post`,
    headline: article.title,
    description: metaDescription,
    datePublished: article.created_at || undefined,
    dateModified: article.updated_at || article.created_at || undefined,
    image: article.image_url || undefined,
    inLanguage: 'en',
    mainEntityOfPage: `${SITE_ORIGIN}${canonicalPath}`,
    author: { '@type': 'Organization', name: 'Jobora', url: `${SITE_ORIGIN}/home` },
    publisher: { '@type': 'Organization', name: 'Jobora', url: `${SITE_ORIGIN}/home` },
  }

  const html = renderDocument(template, {
    path: canonicalPath,
    metaTitle,
    metaDescription,
    index: true,
    jsonLd,
    ogType: 'article',
    body: bodyHtml(article),
  })
  return htmlResponse(request, html)
}
