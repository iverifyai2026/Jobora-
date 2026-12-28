/**
 * The public pages of the site, in one place.
 *
 * The client renders these pages, and the Worker answers a search engine with
 * the same copy inside a full HTML document: title, description, canonical link
 * and the page text. One list keeps the two in step.
 *
 * Keep the wording short. Each page owns one idea, and the search result for
 * that page shows the `metaTitle` and the `metaDescription` below.
 */

export const SITE_ORIGIN = 'https://tryjobora.com'
export const SITE_NAME = 'Jobora'
export const SITE_EMAIL = 'jobora2026@gmail.com'

/** The day the public copy last changed. The sitemap reports it as lastmod. */
export const SITE_UPDATED = '2026-12-24'

export type PageKey =
  | 'jobs'
  | 'home'
  | 'lists'
  | 'about'
  | 'how-it-works'
  | 'blog'
  | 'pricing'
  | 'privacy'
  | 'terms'

export type PagePoint = { heading: string; text: string }

export type SitePageContent = {
  key: PageKey
  /** The one address search engines index. */
  path: string
  navLabel: string
  eyebrow: string
  title: string
  intro: string
  points: PagePoint[]
  metaTitle: string
  metaDescription: string
  priority: number
  changeFrequency: 'daily' | 'weekly' | 'monthly'
  index: boolean
}

export const SITE_PAGES: SitePageContent[] = [
  {
    key: 'jobs',
    path: '/',
    navLabel: 'Jobs',
    eyebrow: 'Global job board',
    title: 'Green job opportunities from around the world.',
    intro:
      'The list starts with remote roles, then the roles that publish a salary. Every card shows the company and the location. Open an apply link with a free account.',
    points: [
      {
        heading: 'Remote roles first',
        text: 'Work from anywhere comes before the rest, so the list starts with the roles that have no commute.',
      },
      {
        heading: 'Salary and place',
        text: 'Each card shows the city and the country, and the salary when the employer publishes one.',
      },
      {
        heading: 'Apply in one click',
        text: 'The apply link is public. A free account opens it, and keeps the role while you sign up.',
      },
    ],
    metaTitle: 'Jobora: Remote Jobs & Global Job Map with Salaries',
    metaDescription:
      'Browse remote and worldwide jobs on an interactive map. See company, city and salary upfront. Free to apply, no hidden fees.',
    priority: 1,
    changeFrequency: 'daily',
    index: true,
  },
  {
    key: 'home',
    path: '/home',
    navLabel: 'Job map',
    eyebrow: 'Global job map',
    title: 'Every open role, on one map.',
    intro:
      'Jobora shows open roles on a world map. Move the map to the place where you want to work, then open a city card to read the roles.',
    points: [
      {
        heading: 'Start with a place',
        text: 'The map loads the roles inside the area you see. Zoom in to a city to narrow the view.',
      },
      {
        heading: 'Read the city cards',
        text: 'Each card shows how many roles a city has. Open one to see its companies and job titles.',
      },
      {
        heading: 'Look for free',
        text: 'Browsing costs nothing. Make an account when you want the company details and the application link.',
      },
    ],
    metaTitle: 'The global job map of open roles | Jobora',
    metaDescription:
      'See open roles on a world map. Find hiring cities, companies and job titles by place, then open a city to read every role. Free to browse.',
    priority: 0.9,
    changeFrequency: 'daily',
    index: true,
  },
  {
    key: 'lists',
    path: '/lists',
    navLabel: 'Job list',
    eyebrow: 'Job list',
    title: 'Every open role, in one list.',
    intro:
      'The list shows the newest roles from every city. It also shows the roles that have no map pin yet.',
    points: [
      {
        heading: 'Newest first',
        text: 'The list starts with the role that was posted most recently.',
      },
      {
        heading: 'No pin needed',
        text: 'A role with no coordinates still appears here, so no open job is left out.',
      },
      {
        heading: 'The same filters',
        text: 'The filter card works on the list in the same way as on the map.',
      },
    ],
    metaTitle: 'Open job list — the newest roles worldwide | Jobora',
    metaDescription:
      'Read the newest open roles from every city in one list. Filter by role, work type and industry. The list includes roles that have no map pin yet.',
    priority: 0.9,
    changeFrequency: 'daily',
    index: true,
  },
  {
    key: 'how-it-works',
    path: '/howitworks',
    navLabel: 'How it works',
    eyebrow: 'How it works',
    title: 'Find a role on the map.',
    intro: 'Jobora shows open roles on a world map. Move the map to the place you want to work.',
    points: [
      {
        heading: '1. Move the map',
        text: 'The map loads the roles inside the area you see. Zoom in for a city.',
      },
      {
        heading: '2. Filter the roles',
        text: 'Use the filter card to pick a role, work type or industry.',
      },
      {
        heading: '3. Open a city',
        text: 'Tap a city card to see every role in that city.',
      },
      {
        heading: '4. Apply',
        text: 'Create a free account to unlock the company details and the application link.',
      },
    ],
    metaTitle: 'How Jobora works — find a role on the map',
    metaDescription:
      'Move the map, filter the roles, open a city and apply. Four short steps show how to find a job on Jobora, the world map of open roles.',
    priority: 0.8,
    changeFrequency: 'monthly',
    index: true,
  },
  {
    key: 'about',
    path: '/aboutus',
    navLabel: 'About us',
    eyebrow: 'About us',
    title: 'A job map, not a job board.',
    intro:
      'Jobora puts open roles on a map, so you can see where the work is before you read a single job title.',
    points: [
      {
        heading: 'Place first',
        text: 'Most job sites start with a title. Jobora starts with a place.',
      },
      {
        heading: 'Clear data',
        text: 'We show the city, the company and the hiring status on the map itself.',
      },
      {
        heading: 'No noise',
        text: 'No feeds and no messages from recruiters. Some pages carry a small ad to keep Jobora free.',
      },
    ],
    metaTitle: 'About Jobora — a job map, not a job board',
    metaDescription:
      'Jobora shows open roles on a world map, so you can see where the work is. Read what the site does and how it reads a job listing.',
    priority: 0.7,
    changeFrequency: 'monthly',
    index: true,
  },
  {
    key: 'blog',
    path: '/blog',
    navLabel: 'Blog',
    eyebrow: 'Blog',
    title: 'Notes on work and place.',
    intro:
      'We write about the cities that hire, the roles that move, and how to read a job map.',
    points: [
      {
        heading: 'Notes from the map',
        text: 'Short posts about the cities that hire, the roles that move, and the data behind the map.',
      },
      {
        heading: 'Read one post',
        text: 'Open a post to read it on its own page. Every post has its own address.',
      },
    ],
    metaTitle: 'Blog — notes on work and place | Jobora',
    metaDescription:
      'Notes on the cities that hire, the roles that move, and how to read a job map. The Jobora blog.',
    priority: 0.6,
    changeFrequency: 'weekly',
    index: true,
  },
  {
    key: 'pricing',
    path: '/pricing',
    navLabel: 'Pricing',
    eyebrow: 'Pricing',
    title: 'Free to join.',
    intro: 'A Jobora account costs nothing. There is no card and no trial.',
    points: [
      {
        heading: 'Free account',
        text: 'See every role, the company details and the application link.',
      },
      { heading: 'No card', text: 'We never ask for payment details.' },
      {
        heading: 'No limits',
        text: 'Browse as many cities and roles as you need.',
      },
    ],
    metaTitle: 'Pricing — Jobora is free to join',
    metaDescription:
      'A Jobora account is free. See every role, the company details and the application link. No card and no trial.',
    priority: 0.5,
    changeFrequency: 'monthly',
    index: true,
  },
  {
    key: 'privacy',
    path: '/privacy',
    navLabel: 'Privacy policy',
    eyebrow: 'Privacy policy',
    title: 'Your data, in plain words.',
    intro:
      'This page says what Jobora collects, why it collects it, and how you can remove it. Last updated 25 December 2026.',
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
        heading: 'Ads',
        text: 'Some pages show ads from Monetag. The ad script runs in your browser and can set its own cookies. The tool pages and the job pages show no ads.',
      },
      {
        heading: 'What we never do',
        text: 'We do not sell your data. We do not send your CV summary to employers. You apply to a role yourself, on the employer site.',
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
    metaTitle: 'Privacy policy | Jobora',
    metaDescription:
      'What Jobora collects, why it collects it, where it is stored and how to remove it. Read the Jobora privacy policy in plain words.',
    priority: 0.3,
    changeFrequency: 'monthly',
    index: true,
  },
  {
    key: 'terms',
    path: '/terms',
    navLabel: 'Terms of service',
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
    metaTitle: 'Terms of service | Jobora',
    metaDescription:
      'The rules of use for Jobora: your account, acceptable use, job listings, applications, availability and liability. Read the terms in plain words.',
    priority: 0.3,
    changeFrequency: 'monthly',
    index: true,
  },
]

const BY_PATH = new Map<string, SitePageContent>()
for (const page of SITE_PAGES) BY_PATH.set(page.path, page)
// The root shows the map too, but it points at /home as the one address.
BY_PATH.set('/', SITE_PAGES[0])

/**
 * Older addresses keep working. The Worker answers them with a permanent
 * redirect to the page that replaced them, so a shared link never breaks and
 * search engines move to the new address.
 */
export const PATH_ALIASES: Record<string, string> = {
  '/map': '/home',
  '/index.html': '/home',
  '/about': '/aboutus',
  '/how-it-works': '/howitworks',
  '/list': '/lists',
}

/** "/lists/" and "/lists" are the same page. Case does not matter. */
export function normalisePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  return (trimmed || '/').toLowerCase()
}

export function pageForPath(path: string): SitePageContent | undefined {
  return BY_PATH.get(normalisePath(path))
}

export function pageForKey(key: PageKey): SitePageContent {
  const page = SITE_PAGES.find((entry) => entry.key === key)
  if (!page) throw new Error(`No page content for ${key}`)
  return page
}
