import { useRouter } from '../lib/router'

type Slug = 'how-it-works' | 'about' | 'blog' | 'pricing'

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
}

export default function SitePage({ slug }: { slug: Slug }) {
  const { navigate } = useRouter()
  const content = CONTENT[slug]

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

        <button type="button" className="site-page-cta" onClick={() => navigate('/')}>
          Back to the map
        </button>
      </div>
    </div>
  )
}
