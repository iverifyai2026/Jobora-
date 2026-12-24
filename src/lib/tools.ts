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

export type ToolKey =
  | 'salary-converter'
  | 'time-zone-converter'
  | 'notice-period-calculator'
  | 'resume-builder'
  | 'cover-letter-builder'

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
  title: 'Free tools for pay, time zones, notice and your CV.',
  metaTitle: 'Free Work Tools: Salary, Time Zone, Notice, CV & Cover Letter | Jobora',
  metaDescription:
    'Free work tools from Jobora: salary converter, time zone overlap, notice period end date, resume builder and cover letter builder. All run in your browser.',
  intro:
    'Five free tools for work: convert your pay, compare time zones, find your last working day, build a resume and write a cover letter. Each tool runs in your browser. No account and no data sent.',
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
  {
    key: 'resume-builder',
    path: '/tools/resume-builder',
    navLabel: 'Resume builder',
    eyebrow: 'Resume builder',
    title: 'Resume Builder: Free ATS-Friendly CV',
    metaTitle: 'Free Resume Builder: ATS-Friendly CV in Your Browser | Jobora',
    metaDescription:
      'Build a clean, ATS-friendly resume in your browser. Two single-column templates, live preview, PDF download and no sign-up. Your data stays on your device.',
    summary: 'Build an ATS-friendly resume with a live preview and PDF download.',
    intro:
      'Fill in your details, pick one of two clean templates and download your resume as a PDF. Your progress saves in this browser.',
    howItWorks:
      'Type your details in each section: personal details, summary, work experience, education and skills. The preview updates as you type. Pick the Classic or Modern template. Both are single column, use standard fonts and contain no images, so an applicant tracking system can read the text. Download PDF makes a small file with text you can select. Your answers save in this browser only and never go to a server.',
    faqs: [
      {
        question: 'Is the resume builder free?',
        answer:
          'Yes. It runs in your browser and needs no account. No AI and no paid API are used.',
      },
      {
        question: 'Are the templates ATS-friendly?',
        answer:
          'Yes. Both templates use one column, standard fonts and no images or tables. The PDF holds real text, so a hiring system can read it.',
      },
      {
        question: 'Is my resume saved on a server?',
        answer:
          'No. Your answers stay in this browser only. Clear all removes them from this browser.',
      },
      {
        question: 'Can I come back and edit my resume later?',
        answer:
          'Yes. In the same browser, your answers load again when you open this page. Use Clear all to start fresh.',
      },
    ],
    priority: 0.7,
  },
  {
    key: 'cover-letter-builder',
    path: '/tools/cover-letter-builder',
    navLabel: 'Cover letter builder',
    eyebrow: 'Cover letter builder',
    title: 'Cover Letter Builder: Free and Simple',
    metaTitle: 'Free Cover Letter Builder: Formal & Friendly Tones | Jobora',
    metaDescription:
      'Write a cover letter in your browser. Add your details, pick a formal or friendly tone, edit the text, copy it or download a PDF. Free and no sign-up.',
    summary: 'Fill in your details, pick a tone and download a ready cover letter.',
    intro:
      'Answer a few short questions, pick a formal or friendly tone and get a cover letter you can edit, copy or download as a PDF.',
    howItWorks:
      'Type the role, the company and your key skills. Pick a tone and one of three letter variations. The tool fills the template with your words and writes the letter in the box below. Edit any line in the box. Copy puts the letter on your clipboard. Download PDF saves it as a PDF with text you can select. Everything runs in your browser. No data leaves your device.',
    faqs: [
      {
        question: 'Is the cover letter builder free?',
        answer:
          'Yes. It runs in your browser and needs no account. No AI and no paid API are used.',
      },
      {
        question: 'Which tone should I pick?',
        answer:
          'Formal suits banks, law firms and large companies. Friendly suits small teams and startups. You can switch tones at any time.',
      },
      {
        question: 'Is my letter sent to a server or saved?',
        answer:
          'No. The letter is made in your browser and is not sent or stored on a server. Copy or download it before you close the page.',
      },
      {
        question: 'Can I edit the letter?',
        answer:
          'Yes. Type in the text box to change any line. Copy and Download PDF use the text in the box. Changing a field or tone fills the letter again.',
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
