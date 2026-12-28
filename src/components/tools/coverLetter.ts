/** Cover letter answers, tones and the three text variations. */

export type CoverLetterTone = 'formal' | 'friendly'
export type CoverLetterStyle = 'classic' | 'short' | 'skills'

export type CoverLetterInput = {
  name: string
  jobTitle: string
  company: string
  manager: string
  skills: string
  years: string
  whyCompany: string
}

export const EMPTY_COVER_INPUT: CoverLetterInput = {
  name: '',
  jobTitle: '',
  company: '',
  manager: '',
  skills: '',
  years: '',
  whyCompany: '',
}

export const COVER_TONES: { value: CoverLetterTone; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'friendly', label: 'Friendly' },
]

export const COVER_STYLES: { value: CoverLetterStyle; label: string; hint: string }[] = [
  { value: 'classic', label: 'Classic', hint: 'Three short paragraphs.' },
  { value: 'short', label: 'Short', hint: 'Two short paragraphs, quick read.' },
  { value: 'skills', label: 'Skills first', hint: 'Opens with your skills as a list.' },
]

function splitSkills(skills: string): string[] {
  return skills
    .split(/[,;\n]/)
    .map((skill) => skill.trim().replace(/^[-•*]\s*/, ''))
    .filter(Boolean)
}

function joinSkills(skills: string[]): string {
  if (skills.length === 1) return skills[0]
  if (skills.length === 2) return `${skills[0]} and ${skills[1]}`
  return `${skills.slice(0, -1).join(', ')} and ${skills[skills.length - 1]}`
}

function sentence(text: string): string {
  const clean = text.trim()
  if (!clean) return ''
  const capped = clean.charAt(0).toUpperCase() + clean.slice(1)
  return /[.!?]$/.test(capped) ? capped : `${capped}.`
}

function yearsPhrase(years: string): string {
  const clean = years.trim()
  if (!clean) return '[number of] years'
  if (clean === '1') return '1 year'
  if (/^\d+$/.test(clean)) return `${clean} years`
  return clean
}

function todayText(): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())
}

/** Fill one template with the visitor's answers. Empty answers show in brackets. */
export function buildCoverLetter(
  input: CoverLetterInput,
  tone: CoverLetterTone,
  style: CoverLetterStyle,
  date = todayText(),
): string {
  const formal = tone === 'formal'
  const name = input.name.trim() || '[your name]'
  const jobTitle = input.jobTitle.trim() || '[job title]'
  const company = input.company.trim() || '[company]'
  const skills = splitSkills(input.skills)
  const skillsPhrase = skills.length > 0 ? joinSkills(skills) : '[your key skills]'
  const years = yearsPhrase(input.years)
  const why =
    sentence(input.whyCompany) ||
    `I am drawn to ${company} because [why you want to work there].`
  const greeting = input.manager.trim()
    ? `${formal ? 'Dear' : 'Hi'} ${input.manager.trim()},`
    : formal
      ? 'Dear Hiring Manager,'
      : 'Hi there,'
  const close = formal ? 'Sincerely,' : 'Best,'

  let body: string[]

  if (style === 'classic') {
    body = formal
      ? [
          `I am writing to apply for the ${jobTitle} role at ${company}. With ${years} of experience, I can bring ${skillsPhrase} to your team.`,
          why,
          `I would welcome the chance to discuss how my experience fits ${company}. Thank you for your time and consideration.`,
        ]
      : [
          `I'm excited to apply for the ${jobTitle} role at ${company}. I have ${years} of experience, and I'd bring ${skillsPhrase} to the team.`,
          why,
          `I'd love to talk about how I can help ${company}. Thanks so much for your time!`,
        ]
  } else if (style === 'short') {
    body = formal
      ? [
          `I am applying for the ${jobTitle} role at ${company}. With ${years} of experience and skills in ${skillsPhrase}, I am confident I can help your team from day one.`,
          why,
          'Thank you for your time. I look forward to hearing from you.',
        ]
      : [
          `I'd love to apply for the ${jobTitle} role at ${company}. I have ${years} of experience and I'm strong in ${skillsPhrase}.`,
          why,
          "Thanks for reading. I hope we can talk soon!",
        ]
  } else {
    const intro = formal
      ? `I am writing to apply for the ${jobTitle} role at ${company}. With ${years} of experience, I would bring these skills to your team:`
      : `I'd love to apply for the ${jobTitle} role at ${company}. I have ${years} of experience, and here is what I'd bring to your team:`
    const list =
      skills.length > 0
        ? skills.map((skill) => `- ${skill}`).join('\n')
        : `- ${skillsPhrase}`
    body = formal
      ? [
          `${intro}\n${list}`,
          why,
          `I would welcome the chance to discuss the role. Thank you for your time and consideration.`,
        ]
      : [`${intro}\n${list}`, why, `I'd love to talk about the role. Thanks for your time!`]
  }

  return [date, greeting, ...body, `${close}\n${name}`].join('\n\n')
}
