import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, Newspaper, TriangleAlert } from 'lucide-react'
import AdsterraBanner, { ADS_ENABLED, ADSTERRA_300X250_CODE } from '../components/AdsterraBanner'
import ArticleBody from '../components/ArticleBody'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { Button, Chip, EmptyState, Skeleton } from '../components/ui'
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
        <SiteHeader />
        <div className="site-page-inner">
          <section className="site-hero ui-card">
            {state === 'missing' ? (
              <EmptyState icon={<Newspaper size={20} />} title="This post does not exist.">
                The post may be unpublished or the address may be old. Open the blog for the current posts.
              </EmptyState>
            ) : (
              <EmptyState tone="error" icon={<TriangleAlert size={20} />} title="Could not load this post.">
                Check your connection and reload the page.
              </EmptyState>
            )}
          </section>
          <Button variant="primary" size="lg" className="site-page-cta" onClick={() => navigate('/blog')}>
            Open the blog
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="site-page">
      <SiteHeader />
      <div className="site-page-inner">
        {state === 'loading' && (
          <div className="site-article site-article-post" role="status">
            <span className="sr-only">Loading the post…</span>
            <Skeleton width="58%" height={28} />
            <Skeleton width="24%" height={10} />
            <Skeleton width="94%" height={13} />
            <Skeleton width="88%" height={13} />
          </div>
        )}

        {article && (
          <article className="site-article site-article-post">
            <header className="site-article-head">
              <p className="site-page-eyebrow">Jobora blog</p>
              <h1 className="site-page-title">{article.title}</h1>
              <p className="site-article-date">
                <CalendarDays size={13} aria-hidden="true" />
                {articleDate(article.created_at)}
                {!article.published && (
                  <Chip tone="accent" className="site-article-draft">
                    Draft
                  </Chip>
                )}
              </p>
              {article.summary && <p className="site-page-intro">{article.summary}</p>}
            </header>
            {article.image_url && (
              <img className="site-article-hero" src={article.image_url} alt={article.title} />
            )}
            <ArticleBody
              body={article.body}
              ad={
                ADS_ENABLED ? (
                  <AdsterraBanner
                    code={ADSTERRA_300X250_CODE}
                    width={300}
                    height={250}
                    reloadKey={article.id}
                    className="site-article-ad"
                  />
                ) : null
              }
            />
          </article>
        )}

        <div className="site-page-cta-row">
          <Button
            variant="primary"
            size="lg"
            className="site-page-cta"
            iconAfter={<ArrowUpRight size={16} aria-hidden="true" />}
            onClick={() => navigate('/blog')}
          >
            All posts
          </Button>
        </div>

        <SiteFooter />
      </div>
    </div>
  )
}
