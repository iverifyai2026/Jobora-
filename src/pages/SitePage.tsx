import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, Check, FileText, TriangleAlert } from 'lucide-react'
import ArticleBody from '../components/ArticleBody'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { Button, Chip, EmptyState, Skeleton, StaggerGroup, StaggerItem } from '../components/ui'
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
  // Drafts stay out of the public blog list, so every card opens a live post.
  const blogPosts = articles.filter((article) => article.published)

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
      <SiteHeader />

      <div className="site-page-inner">
        <section className="site-hero ui-card">
          <p className="site-page-eyebrow">{content.eyebrow}</p>
          <h1 className="site-page-title">{content.title}</h1>
          <p className="site-page-intro">{content.intro}</p>
        </section>

        <ul className="site-page-points">
          {content.points.map((point) => (
            <li key={point.heading}>
              <span className="site-point-icon" aria-hidden="true">
                <Check size={15} />
              </span>
              <div className="site-point-copy">
                <strong>{point.heading}</strong>
                <span>{point.text}</span>
              </div>
            </li>
          ))}
        </ul>

        {section && articlesState === 'loading' && articles.length === 0 && (
          <div className="site-articles" role="status">
            <span className="sr-only">Loading articles…</span>
            {[0, 1, 2].map((index) => (
              <div className="site-article site-article-skeleton" key={index} aria-hidden="true">
                <Skeleton width={120} height={10} />
                <Skeleton width="62%" height={18} />
                <Skeleton width="90%" height={12} />
                <Skeleton width="42%" height={12} />
              </div>
            ))}
          </div>
        )}

        {section && articlesState === 'error' && (
          <EmptyState tone="error" icon={<TriangleAlert size={20} />}>
            Could not load the articles now. Reload the page to try again.
          </EmptyState>
        )}

        {section === 'blog' && articlesState === 'ready' && blogPosts.length === 0 && (
          <EmptyState icon={<FileText size={20} />}>No posts yet. Check back soon.</EmptyState>
        )}

        {/* A blog post has its own address and page, so the blog lists links. */}
        {section === 'blog' && blogPosts.length > 0 && (
          <StaggerGroup as="section" className="site-articles site-blog-grid" aria-label="Blog posts">
            {blogPosts.map((article, index) => (
              <StaggerItem key={article.id} index={index}>
              <a
                className="site-article site-article-link"
                href={articlePath(article.id)}
                onClick={(event) => {
                  event.preventDefault()
                  navigate(articlePath(article.id))
                }}
              >
                {article.image_url && (
                  <img className="site-article-thumb" src={article.image_url} alt="" loading="lazy" />
                )}
                <p className="site-article-date">
                  <CalendarDays size={13} aria-hidden="true" />
                  {articleDate(article.created_at)}
                  {!article.published && (
                    <Chip tone="accent" className="site-article-draft">
                      Draft
                    </Chip>
                  )}
                </p>
                <h2 className="site-article-title">{article.title}</h2>
                {article.summary && <p className="site-article-summary">{article.summary}</p>}
                <span className="site-article-arrow" aria-hidden="true">
                  <ArrowUpRight size={16} />
                </span>
              </a>
              </StaggerItem>
            ))}
          </StaggerGroup>
        )}

        {section && section !== 'blog' && articles.length > 0 && (
          <section className="site-articles" aria-label={`${content.eyebrow} articles`}>
            {articles.map((article) => (
              <article className="site-article" key={article.id}>
                <p className="site-article-date">
                  <CalendarDays size={13} aria-hidden="true" />
                  {articleDate(article.created_at)}
                  {!article.published && (
                    <Chip tone="accent" className="site-article-draft">
                      Draft
                    </Chip>
                  )}
                </p>
                <h2 className="site-article-title">{article.title}</h2>
                {article.image_url && <img className="site-article-hero" src={article.image_url} alt={article.title} />}
                {article.summary && <p className="site-article-summary">{article.summary}</p>}
                <ArticleBody body={article.body} />
              </article>
            ))}
          </section>
        )}

        <Button variant="primary" size="lg" className="site-page-cta" onClick={() => navigate('/home')}>
          Back to the map
        </Button>

        <SiteFooter />
      </div>
    </div>
  )
}
