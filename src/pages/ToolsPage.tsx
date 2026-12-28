import { useMemo } from 'react'
import { ArrowUpRight, CalendarClock, Clock, FileUser, PenLine, Plus, Wallet } from 'lucide-react'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import CoverLetterBuilder from '../components/tools/CoverLetterBuilder'
import NoticePeriodCalculator from '../components/tools/NoticePeriodCalculator'
import ResumeBuilder from '../components/tools/ResumeBuilder'
import RelatedJobs from '../components/tools/RelatedJobs'
import SalaryConverter from '../components/tools/SalaryConverter'
import TimeZoneConverter from '../components/tools/TimeZoneConverter'
import '../components/tools/tools.css'
import { Button, EmptyState } from '../components/ui'
import { useRouter } from '../lib/router'
import { TOOLS, TOOL_INDEX, toolForSlug } from '../lib/tools'
import type { ToolEntry } from '../lib/tools'

const TOOL_ICONS = {
  'salary-converter': Wallet,
  'time-zone-converter': Clock,
  'notice-period-calculator': CalendarClock,
  'resume-builder': FileUser,
  'cover-letter-builder': PenLine,
} as const

function ToolQuestions({ tool }: { tool: ToolEntry }) {
  return (
    <section className="site-faq tool-section" aria-labelledby="tool-faq-title">
      <h2 className="site-faq-title" id="tool-faq-title">
        Questions, <span className="site-faq-title-accent">answered</span>
      </h2>
      <div className="site-faq-list ui-card">
        {tool.faqs.map((entry) => (
          <details className="site-faq-item" key={entry.question}>
            <summary className="site-faq-question">
              <span>{entry.question}</span>
              <span className="site-faq-icon" aria-hidden="true">
                <Plus size={18} />
              </span>
            </summary>
            <p className="site-faq-answer">{entry.answer}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

/** /tools: the index that lists every free tool. */
export function ToolsIndexPage() {
  const { navigate } = useRouter()

  return (
    <div className="site-page tools-page">
      <SiteHeader />
      <div className="site-page-inner">
        <section className="site-hero ui-card">
          <p className="site-page-eyebrow">{TOOL_INDEX.eyebrow}</p>
          <h1 className="site-page-title">{TOOL_INDEX.title}</h1>
          <p className="site-page-intro">{TOOL_INDEX.intro}</p>
        </section>

        <section className="tool-grid" aria-label="Free work tools">
          {TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.key]
            return (
              <a
                key={tool.key}
                className="tool-card ui-card"
                href={tool.path}
                onClick={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  event.preventDefault()
                  navigate(tool.path)
                }}
              >
                <span className="tool-card-icon" aria-hidden="true">
                  <Icon size={19} />
                </span>
                <h2 className="tool-card-title">{tool.navLabel}</h2>
                <p className="tool-card-text">{tool.summary}</p>
                <span className="tool-card-cta">
                  Open tool
                  <ArrowUpRight size={15} aria-hidden="true" />
                </span>
              </a>
            )
          })}
        </section>

        <section className="tool-section" aria-labelledby="tools-free-title">
          <h2 className="tool-section-title" id="tools-free-title">
            Free, private and instant
          </h2>
          <p className="tool-section-text">
            Every calculation and draft runs in your browser. We send none of your numbers or
            words to a server. The tools use no AI and no paid API, so they stay free.
          </p>
        </section>

        <SiteFooter />
      </div>
    </div>
  )
}

function ToolBody({ tool }: { tool: ToolEntry }) {
  if (tool.key === 'salary-converter') return <SalaryConverter />
  if (tool.key === 'time-zone-converter') return <TimeZoneConverter />
  if (tool.key === 'notice-period-calculator') return <NoticePeriodCalculator />
  if (tool.key === 'resume-builder') return <ResumeBuilder />
  return <CoverLetterBuilder />
}

/** /tools/<tool>: one calculator, its how-it-works text, FAQs and related jobs. */
export default function ToolPage({ slug }: { slug: string }) {
  const { navigate } = useRouter()
  const tool = useMemo(() => toolForSlug(slug), [slug])

  if (!tool) {
    return (
      <div className="site-page tools-page">
        <SiteHeader />
        <div className="site-page-inner">
          <section className="site-hero ui-card">
            <EmptyState title="This tool does not exist.">
              Open the tools page to see every free tool.
            </EmptyState>
          </section>
          <Button variant="primary" size="lg" onClick={() => navigate('/tools')}>
            All tools
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="site-page tools-page">
      <SiteHeader />
      <div className="site-page-inner">
        <section className="site-hero ui-card">
          <p className="site-page-eyebrow">{tool.eyebrow}</p>
          <h1 className="site-page-title">{tool.title}</h1>
          <p className="site-page-intro">{tool.intro}</p>
        </section>

        <ToolBody tool={tool} />

        <section className="tool-section ui-card" aria-labelledby="how-it-works-title">
          <h2 className="tool-section-title" id="how-it-works-title">
            How it works
          </h2>
          <p className="tool-section-text">{tool.howItWorks}</p>
        </section>

        <RelatedJobs />

        <ToolQuestions tool={tool} />

        <div className="tool-back-row">
          <Button variant="secondary" size="md" onClick={() => navigate('/tools')}>
            All tools
          </Button>
        </div>

        <SiteFooter />
      </div>
    </div>
  )
}
