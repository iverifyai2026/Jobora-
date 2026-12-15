import { CITIES } from './cities'

export type Role =
  | 'Engineering'
  | 'Design'
  | 'Product'
  | 'Data'
  | 'Sales'
  | 'Marketing'
  | 'Operations'
  | 'Finance'

export type WorkArrangement = 'Remote' | 'Hybrid' | 'On-site'

export type EmploymentType = 'Full-time' | 'Contract' | 'Part-time' | 'Internship'

export type Industry =
  | 'AI / ML'
  | 'Fintech'
  | 'Healthtech'
  | 'Climate'
  | 'Developer tools'
  | 'Marketplace'
  | 'Logistics'
  | 'Edtech'
  | 'Commerce'

/**
 * A job as supplied by the Jobora job database.
 *
 * Coordinates come from the job record itself. When a record has no coordinates
 * yet, `lat`/`lng` are `null` and `locationSource` is `'unresolved'` — the map
 * must never invent a position for those jobs.
 *
 * Fields the feed does not publish (role family, industry, seniority, salary,
 * posting date) are `null` for live listings rather than being guessed.
 */
export type Job = {
  id: string
  title: string
  company: string
  cityId: string
  city: string
  country: string
  lat: number | null
  lng: number | null
  locationSource: 'job-record' | 'city-record' | 'unresolved'
  employmentType: EmploymentType | null
  workArrangement: WorkArrangement | null
  role: Role | null
  industry: Industry | null
  seniority: 'Junior' | 'Mid' | 'Senior' | 'Staff' | null
  salary: string | null
  /** Original application URL on the employer's or job board's site */
  url: string
  /** Hiring contact, shown only to signed-in visitors */
  contactEmail?: string | null
  postedDaysAgo: number | null
  hiringNow: boolean
  /** Funding labels, when the job board records them */
  yc: string | null
  accelerator: string | null
  source: 'demo' | 'live'
}

const ROLES: Role[] = ['Engineering', 'Design', 'Product', 'Data', 'Sales', 'Marketing', 'Operations', 'Finance']
const WORK_ARRANGEMENTS: WorkArrangement[] = ['Remote', 'Hybrid', 'On-site']
const EMPLOYMENT_TYPES: EmploymentType[] = ['Full-time', 'Full-time', 'Full-time', 'Contract', 'Part-time', 'Internship']
const INDUSTRIES: Industry[] = [
  'AI / ML',
  'Fintech',
  'Healthtech',
  'Climate',
  'Developer tools',
  'Marketplace',
  'Logistics',
  'Edtech',
  'Commerce',
]

const TITLES: Record<Role, string[]> = {
  Engineering: ['Frontend Engineer', 'Backend Engineer', 'Full-stack Engineer', 'Mobile Engineer', 'Platform Engineer', 'DevOps Engineer'],
  Design: ['Product Designer', 'Brand Designer', 'Design Lead', 'UX Researcher'],
  Product: ['Product Manager', 'Technical Product Manager', 'Product Lead'],
  Data: ['Data Scientist', 'Data Analyst', 'ML Engineer', 'Analytics Engineer'],
  Sales: ['Account Executive', 'Sales Development Rep', 'Head of Sales'],
  Marketing: ['Growth Marketer', 'Content Lead', 'Lifecycle Marketer'],
  Operations: ['Operations Manager', 'Customer Success Lead', 'People Partner'],
  Finance: ['Finance Analyst', 'Finance Manager', 'Revenue Accountant'],
}

const YC_BATCHES = ['YC W26', 'YC S25', 'YC W25', 'YC S24', 'YC W24']
const ACCELERATORS = ['Techstars', '500 Global', 'Antler', 'Seedcamp']

const NAME_A = [
  'Northline',
  'Kobo',
  'Meridian',
  'Cedar',
  'Aster',
  'Halcyon',
  'Onyx',
  'Petal',
  'Arcadia',
  'Bluebird',
  'Tandem',
  'Kite',
  'Relay',
  'Lumen',
  'Sundial',
  'Quartz',
  'Basalt',
  'Wren',
  'Atlas',
  'Fern',
  'Juniper',
  'Marlin',
  'Nyala',
  'Orbit',
  'Pulse',
]
const NAME_B = ['Labs', 'AI', 'Systems', 'Health', 'Pay', 'Cloud', 'Studio', 'Works', 'Data', 'Finance', 'Logistics', 'Learning']

/**
 * Well-known employers. Demonstration listings use these names so the board
 * and its company strip show familiar companies before the live database is
 * connected. Every one of these roles is labelled as demonstration data.
 */
export const WELL_KNOWN_EMPLOYERS = [
  'Google',
  'Amazon',
  'Microsoft',
  'Apple',
  'Meta',
  'Netflix',
  'Spotify',
  'Stripe',
  'Shopify',
  'Uber',
  'Airbnb',
  'Booking.com',
  'Revolut',
  'Monzo',
  'Salesforce',
  'Adobe',
  'NVIDIA',
  'OpenAI',
  'GitHub',
  'Atlassian',
  'Canva',
  'Figma',
  'Klarna',
  'Wise',
  'SAP',
  'IBM',
  'Oracle',
  'Intel',
  'Cisco',
  'PayPal',
  'Cloudflare',
  'Datadog',
  'Intercom',
  'Zalando',
  'Bolt',
  'Grab',
  'Nubank',
  'Rakuten',
  'Samsung',
  'Siemens',
  'Unilever',
  'Shell',
  'HSBC',
  'JPMorgan Chase',
  'Goldman Sachs',
  'Visa',
  'Mastercard',
  'Accenture',
  'Deloitte',
  'Tesla',
  'Moderna',
  'AstraZeneca',
  'Sony',
  'Infosys',
  'Flipkart',
  'Maersk',
  'DHL',
  'Anthropic',
  'Databricks',
  'MongoDB',
  'Coinbase',
  'Reddit',
  'Pinterest',
  'Notion',
  'GitLab',
  'Dropbox',
  'Instacart',
  'Twitch',
  'Discord',
  'Asana',
  'Gusto',
  'Ramp',
  'Linear',
]

const BIG_COMPANIES = WELL_KNOWN_EMPLOYERS

function hash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SALARY_BANDS: Record<NonNullable<Job['seniority']>, [number, number]> = {
  Junior: [45, 72],
  Mid: [70, 110],
  Senior: [105, 165],
  Staff: [150, 230],
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** How many demonstration listings each city carries. Sized to exercise clustering. */
function demoJobCount(companies: number): number {
  if (companies < 10) return 2
  if (companies < 200) return 8
  if (companies < 700) return 20
  if (companies < 1500) return 34
  return 52
}

function buildJobsForCity(cityId: string, seed: number): Job[] {
  const city = CITIES.find((entry) => entry.id === cityId)
  if (!city) return []

  const rnd = mulberry32(seed)
  const pick = <T,>(items: T[]): T => items[Math.floor(rnd() * items.length)]
  const count = demoJobCount(city.companies)
  const usedCompanies = new Set<string>()
  const jobs: Job[] = []

  const companyName = () => {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const name = `${pick(NAME_A)} ${pick(NAME_B)}`
      if (!usedCompanies.has(name)) {
        usedCompanies.add(name)
        return name
      }
    }
    return `${pick(NAME_A)} ${pick(NAME_B)} ${usedCompanies.size}`
  }

  // About one listing in three carries a well-known employer, so the company
  // strip has names a visitor recognises.
  const companyPool = Array.from({ length: Math.max(2, Math.ceil(count / 1.7)) }, () =>
    rnd() > 0.66 ? pick(BIG_COMPANIES) : companyName(),
  )

  for (let i = 0; i < count; i += 1) {
    const role = pick(ROLES)
    const roll = rnd()
    const seniority: Job['seniority'] = roll > 0.78 ? 'Staff' : roll > 0.5 ? 'Senior' : roll > 0.2 ? 'Mid' : 'Junior'
    const band = SALARY_BANDS[seniority]
    const low = Math.round((band[0] + rnd() * (band[1] - band[0]) * 0.4) / 5) * 5
    const high = low + Math.round((20 + rnd() * 45) / 5) * 5
    const ycRoll = rnd()
    const accRoll = rnd()
    const company = companyPool[i % companyPool.length]

    // A small share of listings have not been geocoded yet. They are stored as
    // unresolved and never placed at a guessed coordinate.
    const unresolved = rnd() > 0.94
    const workArrangement: WorkArrangement = unresolved ? 'Remote' : pick(WORK_ARRANGEMENTS)
    const coords = unresolved
      ? { lat: null, lng: null }
      : {
          // Coordinates from the job record, offset a few hundred metres from the
          // city centre so markers do not stack exactly on top of each other.
          lat: city.lat + (rnd() - 0.5) * 0.09,
          lng: city.lng + (rnd() - 0.5) * 0.11,
        }

    jobs.push({
      id: `${cityId}-${i}`,
      title: pick(TITLES[role]),
      company,
      cityId,
      city: city.name,
      country: city.country,
      lat: coords.lat,
      lng: coords.lng,
      locationSource: unresolved ? 'unresolved' : 'job-record',
      employmentType: pick(EMPLOYMENT_TYPES),
      workArrangement,
      role,
      industry: pick(INDUSTRIES),
      seniority,
      salary: rnd() > 0.16 ? `$${low}k – $${high}k` : null,
      url: `https://jobs.example.com/${slug(company)}/${city.id}-${i}`,
      contactEmail: `careers@${slug(company)}.example`,
      postedDaysAgo: 1 + Math.floor(rnd() * 29),
      hiringNow: rnd() > 0.22,
      yc: ycRoll > 0.58 ? pick(YC_BATCHES) : null,
      accelerator: accRoll > 0.82 ? pick(ACCELERATORS) : null,
      source: 'demo',
    })
  }

  return jobs
}

/**
 * Demonstration listings, used only while the Jobora database is empty or
 * unreachable. They are flagged `source: 'demo'` and labelled in the UI.
 */
export const DEMO_JOBS: Job[] = CITIES.flatMap((city) => buildJobsForCity(city.id, hash(city.id)))

export const ROLE_OPTIONS = ROLES
export const WORK_TYPE_OPTIONS = WORK_ARRANGEMENTS
export const EMPLOYMENT_TYPE_OPTIONS = ['Full-time', 'Contract', 'Part-time', 'Internship'] as const
export const INDUSTRY_OPTIONS = INDUSTRIES
export const YC_OPTIONS = YC_BATCHES
export const ACCELERATOR_OPTIONS = ACCELERATORS
