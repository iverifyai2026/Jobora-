import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { Button, Input, Select, Textarea } from '../ui'
import {
  COVER_STYLES,
  COVER_TONES,
  EMPTY_COVER_INPUT,
  buildCoverLetter,
} from './coverLetter'
import type {
  CoverLetterInput,
  CoverLetterStyle,
  CoverLetterTone,
} from './coverLetter'
import { createTextPdf, pdfFileName } from './pdf'

/** Cover letter builder: answers in, editable letter out. */
export default function CoverLetterBuilder() {
  const [input, setInput] = useState<CoverLetterInput>(EMPTY_COVER_INPUT)
  const [tone, setTone] = useState<CoverLetterTone>('formal')
  const [style, setStyle] = useState<CoverLetterStyle>('classic')
  const [letter, setLetter] = useState(() =>
    buildCoverLetter(EMPTY_COVER_INPUT, 'formal', 'classic'),
  )
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const copyTimer = useRef<number | null>(null)

  // A new answer, tone or template rewrites the letter. Edits in the box stay
  // until one of those changes.
  useEffect(() => {
    setLetter(buildCoverLetter(input, tone, style))
  }, [input, tone, style])

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    },
    [],
  )

  const update = (key: keyof CoverLetterInput, value: string) =>
    setInput((prev) => ({ ...prev, [key]: value }))

  const copyLetter = async () => {
    let ok = false
    try {
      await navigator.clipboard.writeText(letter)
      ok = true
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = letter
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        ok = document.execCommand('copy')
        document.body.removeChild(area)
      } catch {
        ok = false
      }
    }
    if (ok) {
      setCopied(true)
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
    } else {
      setError('Could not copy. Select the text in the box and copy it.')
    }
  }

  const downloadPdf = async () => {
    setDownloading(true)
    setError('')
    try {
      const pdf = await createTextPdf('helvetica')
      pdf.text(letter, { size: 11, lineHeight: 1.5 })
      pdf.save(pdfFileName('cover-letter', input.company))
    } catch {
      setError('Could not make the PDF. Please try again.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="tool-panel ui-card builder-panel">
      <div className="builder-layout">
        <div className="builder-col">
          <form className="builder-form" onSubmit={(event) => event.preventDefault()}>
            <section className="builder-section" aria-labelledby="cover-details-title">
              <h2 className="builder-section-title" id="cover-details-title">
                Your details
              </h2>
              <div className="tool-form">
                <Input
                  id="cover-name"
                  label="Your name"
                  type="text"
                  autoComplete="name"
                  value={input.name}
                  onChange={(event) => update('name', event.target.value)}
                />
                <Input
                  id="cover-role"
                  label="Job title applied for"
                  type="text"
                  value={input.jobTitle}
                  onChange={(event) => update('jobTitle', event.target.value)}
                />
                <Input
                  id="cover-company"
                  label="Company"
                  type="text"
                  value={input.company}
                  onChange={(event) => update('company', event.target.value)}
                />
                <Input
                  id="cover-manager"
                  label="Hiring manager's name"
                  type="text"
                  hint="Optional. Leave empty to write “Dear Hiring Manager”."
                  value={input.manager}
                  onChange={(event) => update('manager', event.target.value)}
                />
                <Input
                  id="cover-years"
                  label="Years of experience"
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g. 5"
                  value={input.years}
                  onChange={(event) => update('years', event.target.value)}
                />
                <Input
                  id="cover-skills"
                  label="Key skills"
                  type="text"
                  placeholder="e.g. SQL, reporting, clear writing"
                  hint="Separate skills with commas."
                  value={input.skills}
                  onChange={(event) => update('skills', event.target.value)}
                />
                <Textarea
                  id="cover-why"
                  label="Why this company"
                  rows={3}
                  placeholder="One or two lines about why you want to work there."
                  value={input.whyCompany}
                  onChange={(event) => update('whyCompany', event.target.value)}
                  containerClassName="tool-field-wide"
                />
              </div>
            </section>

            <section className="builder-section" aria-labelledby="cover-tone-title">
              <h2 className="builder-section-title" id="cover-tone-title">
                Tone and template
              </h2>
              <div className="tool-form">
                <Select
                  id="cover-tone"
                  label="Tone"
                  value={tone}
                  onChange={(event) => setTone(event.target.value as CoverLetterTone)}
                >
                  {COVER_TONES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <div className="builder-field">
                  <span className="builder-label">Template variation</span>
                  <div className="builder-pills" role="group" aria-label="Template variation">
                    {COVER_STYLES.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        title={option.hint}
                        className={`builder-pill${style === option.value ? ' is-active' : ''}`}
                        aria-pressed={style === option.value}
                        onClick={() => setStyle(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="ui-field-hint">
                    {COVER_STYLES.find((option) => option.value === style)?.hint}
                  </p>
                </div>
              </div>
            </section>
          </form>
        </div>

        <div className="builder-col builder-col--preview">
          <Textarea
            id="cover-letter"
            label="Your cover letter"
            className="cover-editor"
            rows={20}
            hint="Edit any line in this box. Copy and Download PDF use this text."
            value={letter}
            onChange={(event) => setLetter(event.target.value)}
          />
          <div className="builder-actions">
            <Button
              variant="primary"
              size="md"
              icon={
                copied ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Copy size={16} aria-hidden="true" />
                )
              }
              onClick={copyLetter}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon={<Download size={16} aria-hidden="true" />}
              onClick={downloadPdf}
              disabled={downloading}
            >
              {downloading ? 'Making PDF…' : 'Download PDF'}
            </Button>
          </div>
          {error && (
            <p className="tool-error" role="alert">
              {error}
            </p>
          )}
          <p className="tool-note">
            Everything runs in your browser. Your letter is not sent to a server or saved.
          </p>
        </div>
      </div>
    </div>
  )
}
