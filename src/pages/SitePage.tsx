import { useEffect, useState } from 'react'
import { Globe } from 'lucide-react'
import ArticleBody from '../components/ArticleBody'
import { Button, Skeleton } from '../components/ui'
import { articleDate, articlePath, listArticles } from '../lib/articles'
import type { Article, ArticleSection } from '../lib/articles'
import { useRouter } from '../lib/router'
import { pageForKey } from '../lib/seoPages'

type Slug = ArticleSection | 'pricing'

export default function SitePage({ slug }: { slug: Slug }) {
  const { navigate } = useRouter()
  // The copy lives in src/lib/seoPages.ts, where the Worker reads the same
  // words for the page title, the description and the text a crawler sees.
  const content = pageForKey(slug)
  const section: ArticleSection | null = slug === 'pricing' ? null : slug

  const [articles, setArticles] = useState<Article[]>([])
  const [articlesState, setArticlesState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    if (!section) return
    let cancelled = false
    setArticlesState('loading')
    listArticles(section)
      .then((rows) => {
        if (cancelled) return
        setArticles(rows)
        setArticlesState('ready')
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        console.error('[jobora] articles failed', reason)
        setArticlesState('error')
      })
    return () => {
      cancelled = true
    }
  }, [section])

  return (
    <div className="site-page">
      <div className="site-page-inner">
        <a className="brand site-page-brand" href="/home" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <Globe size={18} strokeWidth={1.7} />
          </span>
          <span className="brand-name">jobora</span>
        </a>

        <p className="site-page-eyebrow">{content.eyebrow}</p>
        <h1 className="site-page-title">{content.title}</h1>
        <p className="site-page-intro">{content.intro}</p>

        <ul className="site-page-points">
          {content.points.map((point) => (
            <li key={point.heading}>
              <strong>{point.heading}</strong>
              <span>{point.text}</span>
            </li>
          ))}
        </ul>

        {section && articlesState === 'loading' && articles.length === 0 && (
          <div className="site-articles" role="status">
            <span className="sr-only">Loading articles…</span>
            {[0, 1].map((index) => (
              <div className="site-article" key={index} aria-hidden="true">
                <Skeleton width={120} height={10} />
                <Skeleton width="62%" height={18} />
                <Skeleton width="90%" height={12} />
              </div>
            ))}
          </div>
        )}

        {section && articlesState === 'error' && (
          <p className="site-page-note">Could not load the articles now. Reload the page to try again.</p>
        )}

        {/* A blog post has its own address and page, so the blog lists links. */}
        {section === 'blog' && articles.length > 0 && (
          <section className="site-articles" aria-label="Blog posts">
            {articles.map((article) => (
              <a
                className="site-article site-article-link"
                key={article.id}
                href={articlePath(article.id)}
                onClick={(event) => {
                  event.preventDefault()
                  navigate(articlePath(article.id))
                }}
              >
                <p className="site-article-date">
                  {articleDate(article.created_at)}
                  {!article.published && <span className="site-article-draft">Draft</span>}
                </p>
                <h2 className="site-article-title">{article.title}</h2>
                {article.summary && <p className="site-article-summary">{article.summary}</p>}
              </a>
            ))}
          </section>
        )}

        {section && section !== 'blog' && articles.length > 0 && (
          <section className="site-articles" aria-label={`${content.eyebrow} articles`}>
            {articles.map((article) => (
              <article className="site-article" key={article.id}>
                <p className="site-article-date">
                  {articleDate(article.created_at)}
                  {!article.published && <span className="site-article-draft">Draft</span>}
                </p>
                <h2 className="site-article-title">{article.title}</h2>
                {article.summary && <p className="site-article-summary">{article.summary}</p>}
                <ArticleBody body={article.body} />
              </article>
            ))}
          </section>
        )}

        <Button variant="primary" className="site-page-cta" onClick={() => navigate('/home')}>
          Back to the map
        </Button>

        <footer className="site-page-foot">
          <button type="button" onClick={() => navigate('/privacy')}>
            Privacy policy
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/terms')}>
            Terms of service
          </button>
          <span aria-hidden="true">·</span>
          <a href="mailto:jobora2026@gmail.com">jobora2026@gmail.com</a>
        </footer>
      </div>
    </div>
  )
}
