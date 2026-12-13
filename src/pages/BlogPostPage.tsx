import { useEffect, useState } from 'react'
import ArticleBody from '../components/ArticleBody'
import { articleDate, getArticle } from '../lib/articles'
import type { Article } from '../lib/articles'
import { useRouter } from '../lib/router'
import { applyMeta } from '../lib/seo'
import { SITE_ORIGIN } from '../lib/seoPages'

function descriptionOf(article: Article): string {
  const summary = (article.summary ?? '').trim()
  const text =
    summary ||
    article.body
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^-\s*/gm, '')
      .replace(/\s+/g, ' ')
      .trim()
  if (!text) return 'A post from the Jobora blog: notes on work and place.'
  return text.length > 155 ? `${text.slice(0, 152).trimEnd()}…` : text
}

/** /blog/<id>: one page per published post. */
export default function BlogPostPage({ id }: { id: string }) {
  const { navigate } = useRouter()
  const [article, setArticle] = useState<Article | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    setState('loading')
    getArticle(id)
      .then((row) => {
        if (cancelled) return
        if (!row) {
          setState('missing')
          applyMeta({ title: 'Post not found | Jobora', description: '', canonical: null, robots: 'noindex, follow' })
          return
        }
        setArticle(row)
        setState('ready')
        applyMeta({
          title: `${row.title} | Jobora blog`,
          description: descriptionOf(row),
          canonical: `${SITE_ORIGIN}/blog/${row.id}`,
          robots: 'index, follow',
        })
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        console.error('[jobora] article failed', reason)
        setState('error')
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (state === 'missing' || state === 'error') {
    return (
      <div className="site-page">
        <div className="site-page-inner">
          <a className="brand site-page-brand" href="/home" aria-label="Jobora home">
            <span className="brand-name">jobora</span>
          </a>
          <h1 className="site-page-title">
            {state === 'missing' ? 'This post does not exist.' : 'Could not load this post.'}
          </h1>
          <p className="site-page-intro">
            {state === 'missing'
              ? 'The post may be unpublished or the address may be old. Open the blog for the current posts.'
              : 'Check your connection and reload the page.'}
          </p>
          <button type="button" className="site-page-cta" onClick={() => navigate('/blog')}>
            Open the blog
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="site-page">
      <div className="site-page-inner">
        <a className="brand site-page-brand" href="/home" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
            </svg>
          </span>
          <span className="brand-name">jobora</span>
        </a>

        {state === 'loading' && (
          <p className="site-page-note" role="status">
            Loading the post…
          </p>
        )}

        {article && (
          <article className="site-article site-article-post">
            <p className="site-page-eyebrow">Jobora blog</p>
            <h1 className="site-page-title">{article.title}</h1>
            <p className="site-article-date">{articleDate(article.created_at)}</p>
            {article.summary && <p className="site-page-intro">{article.summary}</p>}
            <ArticleBody body={article.body} />
          </article>
        )}

        <button type="button" className="site-page-cta" onClick={() => navigate('/blog')}>
          All posts
        </button>

        <footer className="site-page-foot">
          <button type="button" onClick={() => navigate('/home')}>
            Job map
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/lists')}>
            Job list
          </button>
        </footer>
      </div>
    </div>
  )
}
