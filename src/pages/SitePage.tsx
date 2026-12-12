import { useEffect, useState } from 'react'
import { articleDate, listArticles } from '../lib/articles'
import type { Article, ArticleSection } from '../lib/articles'
import { useRouter } from '../lib/router'

type Slug = ArticleSection | 'pricing'

type Content = {
  eyebrow: string
  title: string
  intro: string
  points: { heading: string; text: string }[]
}

const CONTENT: Record<Slug, Content> = {
  'how-it-works': {
    eyebrow: 'How it works',
    title: 'Find a role on the map.',
    intro: 'Jobora shows open roles on a world map. Move the map to the place you want to work.',
    points: [
      { heading: '1. Move the map', text: 'The map loads the roles inside the area you see. Zoom in for a city.' },
      { heading: '2. Filter the roles', text: 'Use the filter card to pick a role, work type or industry.' },
      { heading: '3. Open a city', text: 'Tap a city card to see every role in that city.' },
      { heading: '4. Apply', text: 'Create a free account to unlock the company details and the application link.' },
    ],
  },
  about: {
    eyebrow: 'About us',
    title: 'A job map, not a job board.',
    intro:
      'Jobora puts open roles on a map, so you can see where the work is before you read a single job title.',
    points: [
      { heading: 'Place first', text: 'Most job sites start with a title. Jobora starts with a place.' },
      { heading: 'Clear data', text: 'We show the city, the company and the hiring status on the map itself.' },
      { heading: 'No noise', text: 'No feeds, no ads and no messages from recruiters.' },
    ],
  },
  blog: {
    eyebrow: 'Blog',
    title: 'Notes on work and place.',
    intro: 'We write about the cities that hire, the roles that move, and how to read a job map.',
    points: [
      { heading: 'Coming soon', text: 'The first posts are in progress. Check back here.' },
      { heading: 'In the meantime', text: 'Open the map and look at the cities near you.' },
    ],
  },
  pricing: {
    eyebrow: 'Pricing',
    title: 'Free to join.',
    intro: 'A Jobora account costs nothing. There is no card and no trial.',
    points: [
      { heading: 'Free account', text: 'See every role, the company details and the application link.' },
      { heading: 'No card', text: 'We never ask for payment details.' },
      { heading: 'No limits', text: 'Browse as many cities and roles as you need.' },
    ],
  },
  privacy: {
    eyebrow: 'Privacy policy',
    title: 'Your data, in plain words.',
    intro:
      'This page says what Jobora collects, why it collects it, and how you can remove it. Last updated 12 December 2026.',
    points: [
      {
        heading: 'What we collect',
        text: 'Your name and email address when you create an account. The CV summary you type on your dashboard: target role, years of experience, headline, skills, country, work type and employment type. The messages you send us by email.',
      },
      {
        heading: 'Why we collect it',
        text: 'The account lets you unlock company details and application links. The CV summary picks the roles and the map filters we show you. Feedback tells us what to fix.',
      },
      {
        heading: 'Where it is stored',
        text: 'Accounts, sign-in and your CV summary live in Supabase, our database and sign-in provider. The site is hosted on Cloudflare. Job listings come from Headcount Labs.',
      },
      {
        heading: 'What stays on your device',
        text: 'Your browser keeps your sign-in session, a copy of your CV summary, the job you last opened and your light or dark theme. Clear your browser data to remove them.',
      },
      {
        heading: 'What we never do',
        text: 'We do not sell your data. We do not show ads. We do not send your CV summary to employers. You apply to a role yourself, on the employer site.',
      },
      {
        heading: 'Your choices',
        text: 'Write to jobora2026@gmail.com to get a copy of your data, to correct it, or to delete your account and its CV summary. We answer within 30 days.',
      },
      {
        heading: 'Age',
        text: 'Jobora is for people aged 16 and over. We do not knowingly keep data from a younger child. Write to us and we remove it.',
      },
      {
        heading: 'Changes',
        text: 'If this policy changes, we update the date at the top of this page. A large change gets a note on the dashboard.',
      },
      { heading: 'Contact', text: 'Questions about privacy: jobora2026@gmail.com.' },
    ],
  },
  terms: {
    eyebrow: 'Terms of service',
    title: 'The rules of use.',
    intro:
      'These terms cover your use of Jobora. By creating an account or using the site, you agree to them. Last updated 12 December 2026.',
    points: [
      {
        heading: 'The service',
        text: 'Jobora is a free map of open roles. We show listings from other companies. We are not the employer and we do not take part in hiring.',
      },
      {
        heading: 'Your account',
        text: 'Use one account per person and give a real email address. Keep your password private. You are responsible for what happens under your account.',
      },
      {
        heading: 'Acceptable use',
        text: 'Do not copy the site in bulk, scrape it with robots, break its security, or use it for anything illegal. Do not post content that is false, hateful or belongs to someone else.',
      },
      {
        heading: 'Job listings',
        text: 'Listings come from third-party data. A role can close, change or be filled without notice. Check the details on the employer site before you apply.',
      },
      {
        heading: 'Applications',
        text: 'You apply on the employer site, under that employer’s own terms. We do not see your application and we cannot change its result.',
      },
      {
        heading: 'Content you send',
        text: 'Feedback and messages you send us may be used to improve Jobora. Do not send secrets or private data about other people.',
      },
      {
        heading: 'Availability',
        text: 'We work to keep Jobora online, but we do not promise that it never stops. We may change or pause a feature.',
      },
      {
        heading: 'Ending use',
        text: 'You may stop using Jobora at any time. We may close an account that breaks these terms. You can ask us to delete your data.',
      },
      {
        heading: 'Liability',
        text: 'Jobora is provided as it is. To the extent the law allows, we are not liable for a lost role, a lost application or a decision an employer makes.',
      },
      {
        heading: 'Changes to these terms',
        text: 'We may update these terms. The date at the top of this page shows the current version. Continued use means you accept the new version.',
      },
      { heading: 'Contact', text: 'Questions about these terms: jobora2026@gmail.com.' },
    ],
  },
}

/** Render an article body: blank lines split paragraphs, "## " makes a heading, "- " makes a list. */
function ArticleBody({ body }: { body: string }) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  return (
    <div className="site-article-body">
      {blocks.map((block, index) => {
        if (block.startsWith('## ')) {
          return <h3 key={index}>{block.slice(3).trim()}</h3>
        }
        const lines = block.split('\n').map((line) => line.trim())
        if (lines.every((line) => line.startsWith('- '))) {
          return (
            <ul key={index}>
              {lines.map((line, item) => (
                <li key={item}>{line.slice(2).trim()}</li>
              ))}
            </ul>
          )
        }
        return <p key={index}>{block}</p>
      })}
    </div>
  )
}

export default function SitePage({ slug }: { slug: Slug }) {
  const { navigate } = useRouter()
  const content = CONTENT[slug]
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
        <a className="brand site-page-brand" href="/" aria-label="Jobora home">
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

        {section && articles.length > 0 && (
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

        <button type="button" className="site-page-cta" onClick={() => navigate('/')}>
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
