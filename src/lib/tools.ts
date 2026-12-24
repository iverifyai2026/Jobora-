/**
 * The Jobora tools, in one place.
 *
 * The client renders these pages and the Worker answers a search engine with
 * the same title, description, heading, how-it-works text and FAQs. One list
 * keeps the two in step, and it feeds the sitemap too.
 */

export type ToolFaq = {
  question: string
  answer: string
}

export type ToolKey = 'salary-converter' | 'time-zone-converter' | 'notice-period-calculator'

export type ToolEntry = {
  key: ToolKey
  path: string
  navLabel: string
  eyebrow: string
  /** The page H1. */
  title: string
  metaTitle: string
  metaDescription: string
  /** One line for the /tools index cards. */
  summary: string
  intro: string
  howItWorks: string
  faqs: ToolFaq[]
  priority: number
}

export type ToolIndexPage = {
  key: 'tools'
  path: string
  navLabel: string
  eyebrow: string
  title: string
  metaTitle: string
  metaDescription: string
  intro: string
  priority: number
}

export const TOOL_INDEX: ToolIndexPage = {
  key: 'tools',
  path: '/tools',
  navLabel: 'Tools',
  eyebrow: 'Free work tools',
  title: 'Free tools for pay, time zones and notice.',
  metaTitle: 'Free Work Tools: Salary, Time Zone & Notice Period | Jobora',
  metaDescription:
    'Free work tools from Jobora: convert salary, compare time zones with 9–5 overlap and find your notice period end date. All run in your browser.',
  intro:
    'Three free calculators for work: convert your pay, compare time zones and find your last working day. Each tool runs in your browser. No account and no data sent.',
  priority: 0.7,
}

export const TOOLS: ToolEntry[] = [
  {
    key: 'salary-converter',
    path: '/tools/salary-converter',
    navLabel: 'Salary converter',
    eyebrow: 'Salary converter',
    title: 'Salary Converter: Hourly to Annual',
    metaTitle: 'Salary Converter: Hourly to Annual Pay | Jobora',
    metaDescription:
      'Convert hourly, daily, weekly, monthly and annual pay in seconds. Free salary converter that runs in your browser. No sign-up, no ads.',
    summary: 'Convert hourly pay to annual, monthly, weekly and daily pay.',
    intro:
      'Change any pay rate into hourly, daily, weekly, monthly and annual pay. It takes a few seconds.',
    howItWorks:
      'Type the amount and pick its period. Enter the hours you work each week and the paid weeks in a year. The tool turns your pay into an annual figure, then divides it into hourly, daily, weekly and monthly pay. A day uses hours per week divided by five. It does not guess tax or deductions.',
    faqs: [
      {
        question: 'Is the salary converter free?',
        answer:
          'Yes. It runs in your browser and needs no account. Your numbers stay on your device.',
      },
      {
        question: 'How is hourly pay turned into annual pay?',
        answer:
          'The tool multiplies your hourly rate by the hours you work each week, then by the weeks you work each year. For 40 hours and 52 weeks, 25 an hour is 52,000 a year.',
      },
      {
        question: 'Does the result include tax?',
        answer:
          'No. It shows gross pay before tax and deductions. Your take-home pay is lower.',
      },
      {
        question: 'What if I work part time?',
        answer:
          'Change hours per week and weeks per year to match your contract. The tool uses those numbers for every result.',
      },
    ],
    priority: 0.7,
  },
  {
    key: 'time-zone-converter',
    path: '/tools/time-zone-converter',
    navLabel: 'Time zone converter',
    eyebrow: 'Time zone converter',
    title: 'Time Zone Converter: Find Shared Working Hours',
    metaTitle: 'Time Zone Converter with 9–5 Overlap | Jobora',
    metaDescription:
      'Convert a time between cities and see 9–5 working-hour overlap. Daylight saving is handled automatically. Free and runs in your browser.',
    summary: 'Compare a time across cities and highlight shared 9–5 hours.',
    intro:
      'Pick a city and a time, then see the same moment in other cities. Each city shows whether the time is inside 9–5 working hours.',
    howItWorks:
      'Pick the city and time you want to convert, then add up to five other cities. The tool reads each time zone from your browser with the Intl API, so daylight saving changes are included for the date you choose. It shows the local time in each city. A badge marks times inside 9–5, and each card shows the shared 9–5 window in your time and theirs.',
    faqs: [
      {
        question: 'Is the time zone converter free?',
        answer:
          'Yes. It works in your browser and needs no account. No data leaves your device.',
      },
      {
        question: 'Does it handle daylight saving?',
        answer:
          'Yes. It uses your browser’s built-in time zone data for the date you choose, so summer and winter offsets are correct.',
      },
      {
        question: 'What does the 9–5 badge mean?',
        answer:
          'The time in that city is between 09:00 and 17:00 local time. The overlap line shows the hours when both cities are inside 9–5.',
      },
      {
        question: 'Why do some cities have no shared hours?',
        answer:
          'Some cities are more than eight hours apart on the clock, so their 9–5 workdays never meet.',
      },
    ],
    priority: 0.7,
  },
  {
    key: 'notice-period-calculator',
    path: '/tools/notice-period-calculator',
    navLabel: 'Notice period calculator',
    eyebrow: 'Notice period calculator',
    title: 'Notice Period Calculator: Last Working Day',
    metaTitle: 'Notice Period Calculator: Find Your Last Working Day | Jobora',
    metaDescription:
      'Enter your resignation date and notice length to find your last working day. Option to count weekdays only. Free and runs in your browser.',
    summary: 'Find your last working day from a resignation date and notice length.',
    intro:
      'Enter your resignation date and notice length to find your last working day. Turn on the weekend option to count weekdays only.',
    howItWorks:
      'Type the date you hand in your notice, then pick days, weeks or months and the length of your notice. The notice starts the day after your resignation date. The tool adds the notice length to your resignation date to find the last day. With the weekend option on, it counts Monday to Friday only, and moves a weekend end date back to Friday. Always check your contract for the exact rules.',
    faqs: [
      {
        question: 'How is the last working day counted?',
        answer:
          'The notice starts the day after your resignation date. The last working day is your resignation date plus your notice length.',
      },
      {
        question: 'What does exclude weekends do?',
        answer:
          'For a notice in days, the tool counts Monday to Friday only. For weeks and months, it moves a last day on a weekend back to Friday.',
      },
      {
        question: 'Does it use calendar months?',
        answer:
          'Yes. One month from 31 January ends on the last day of February.',
      },
      {
        question: 'Is the result official?',
        answer:
          'No. It is a guide. Your contract and local law set your real notice period.',
      },
    ],
    priority: 0.7,
  },
]

const BY_PATH = new Map<string, ToolEntry | ToolIndexPage>()
BY_PATH.set(TOOL_INDEX.path, TOOL_INDEX)
for (const tool of TOOLS) BY_PATH.set(tool.path, tool)

export function normaliseToolPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  return (trimmed || '/').toLowerCase()
}

export function toolForPath(path: string): ToolEntry | ToolIndexPage | undefined {
  return BY_PATH.get(normaliseToolPath(path))
}

export function toolForSlug(slug: string): ToolEntry | undefined {
  return TOOLS.find((tool) => tool.key === normaliseToolPath(slug))
}
