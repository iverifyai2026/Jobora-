import { useEffect, useState } from 'react'
import ArticleBody from '../components/ArticleBody'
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
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
            </svg>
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
          <p className="site-page-note" role="status">
            Loading articles…
          </p>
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

        <button type="button" className="site-page-cta" onClick={() => navigate('/home')}>
          Back to the map
        </button>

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
