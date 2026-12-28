import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, Plus, Trash2 } from 'lucide-react'
import { Button, Input, Textarea } from '../ui'
import { createTextPdf, pdfFileName } from './pdf'
import {
  clearSavedResume,
  dateRange,
  defaultResume,
  detailLines,
  educationHasContent,
  loadResume,
  newEducationEntry,
  newWorkEntry,
  saveResume,
  skillList,
  workHasContent,
} from './resumeData'
import type {
  EducationEntry,
  ResumeData,
  ResumeTemplate,
  WorkEntry,
} from './resumeData'

const TEMPLATES: { value: ResumeTemplate; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'modern', label: 'Modern' },
]

function contactList(data: ResumeData): string[] {
  return [
    data.email.trim(),
    data.phone.trim(),
    data.location.trim(),
    data.links.trim(),
  ].filter(Boolean)
}

function workTitle(entry: WorkEntry): string {
  return entry.role.trim() || entry.company.trim()
}

function workSubtitle(entry: WorkEntry): string {
  return entry.role.trim() ? entry.company.trim() : ''
}

function educationTitle(entry: EducationEntry): string {
  return entry.qualification.trim() || entry.school.trim()
}

function educationSubtitle(entry: EducationEntry): string {
  return entry.qualification.trim() ? entry.school.trim() : ''
}

/** The white page preview. Single column, standard fonts, no images. */
function ResumePreview({ data }: { data: ResumeData }) {
  const contact = contactList(data)
  const skills = skillList(data.skills)
  const work = data.work.filter(workHasContent)
  const education = data.education.filter(educationHasContent)
  const summary = data.summary.trim()
  const headline = data.headline.trim()
  const empty = !data.fullName.trim() && contact.length === 0 && !headline && !summary && work.length === 0 && education.length === 0 && skills.length === 0

  return (
    <article
      className={`resume-sheet resume-sheet--${data.template}`}
      aria-label="Resume preview"
    >
      <header className="resume-head">
        <h2 className="resume-name">{data.fullName.trim() || 'Your Name'}</h2>
        {headline && <p className="resume-headline">{headline}</p>}
        {contact.length > 0 && <p className="resume-contact">{contact.join(' · ')}</p>}
      </header>

      {empty && (
        <p className="resume-empty">Fill in the form to see your resume here.</p>
      )}

      {summary && (
        <section className="resume-section">
          <h3 className="resume-section-title">Summary</h3>
          <p className="resume-text">{summary}</p>
        </section>
      )}

      {work.length > 0 && (
        <section className="resume-section">
          <h3 className="resume-section-title">Work experience</h3>
          {work.map((entry) => {
            const title = workTitle(entry)
            const subtitle = workSubtitle(entry)
            const dates = dateRange(entry.start, entry.end)
            const lines = detailLines(entry.details)
            return (
              <div className="resume-item" key={entry.id}>
                <div className="resume-item-head">
                  <div>
                    {title && <p className="resume-item-title">{title}</p>}
                    {subtitle && <p className="resume-item-sub">{subtitle}</p>}
                  </div>
                  {dates && <p className="resume-item-dates">{dates}</p>}
                </div>
                {lines.length > 0 && (
                  <ul className="resume-bullets">
                    {lines.map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </section>
      )}

      {education.length > 0 && (
        <section className="resume-section">
          <h3 className="resume-section-title">Education</h3>
          {education.map((entry) => {
            const title = educationTitle(entry)
            const subtitle = educationSubtitle(entry)
            const dates = dateRange(entry.start, entry.end)
            return (
              <div className="resume-item" key={entry.id}>
                <div className="resume-item-head">
                  <div>
                    {title && <p className="resume-item-title">{title}</p>}
                    {subtitle && <p className="resume-item-sub">{subtitle}</p>}
                  </div>
                  {dates && <p className="resume-item-dates">{dates}</p>}
                </div>
              </div>
            )
          })}
        </section>
      )}

      {skills.length > 0 && (
        <section className="resume-section">
          <h3 className="resume-section-title">Skills</h3>
          <p className="resume-text">{skills.join(', ')}</p>
        </section>
      )}
    </article>
  )
}

/** Build the PDF from the same data, as real selectable text. */
async function downloadResumePdf(data: ResumeData): Promise<void> {
  const classic = data.template === 'classic'
  const pdf = await createTextPdf(classic ? 'helvetica' : 'times')
  const ink: [number, number, number] = [17, 17, 17]
  const muted: [number, number, number] = [85, 85, 85]
  const align = classic ? ('center' as const) : ('left' as const)

  pdf.text(data.fullName.trim() || 'Your Name', {
    size: classic ? 20 : 22,
    style: 'bold',
    align,
    gapAfter: 2,
  })
  if (data.headline.trim()) {
    pdf.text(data.headline.trim(), { size: 11.5, align, color: muted, gapAfter: 2 })
  }
  const contact = contactList(data).join(' · ')
  if (contact) {
    pdf.text(contact, { size: 10, align, color: muted, gapAfter: 4 })
  }

  const heading = (label: string) => {
    pdf.text(label.toUpperCase(), { size: 11, style: 'bold', gapBefore: 14, gapAfter: 3 })
    pdf.rule({ color: classic ? ink : [150, 150, 150], gapAfter: 7 })
  }

  if (data.summary.trim()) {
    heading('Summary')
    pdf.text(data.summary, { size: 10.5, lineHeight: 1.45 })
  }

  const work = data.work.filter(workHasContent)
  if (work.length > 0) {
    heading('Work experience')
    work.forEach((entry) => {
      const title = workTitle(entry)
      if (title) pdf.text(title, { size: 11, style: 'bold', gapBefore: 6 })
      const meta = [workSubtitle(entry), dateRange(entry.start, entry.end)]
        .filter(Boolean)
        .join(' · ')
      if (meta) pdf.text(meta, { size: 10, style: 'italic', color: muted })
      for (const line of detailLines(entry.details)) {
        pdf.text(`• ${line}`, { size: 10.5, indent: 8, hanging: 11, lineHeight: 1.4 })
      }
    })
  }

  const education = data.education.filter(educationHasContent)
  if (education.length > 0) {
    heading('Education')
    education.forEach((entry) => {
      const title = educationTitle(entry)
      if (title) pdf.text(title, { size: 11, style: 'bold', gapBefore: 6 })
      const meta = [educationSubtitle(entry), dateRange(entry.start, entry.end)]
        .filter(Boolean)
        .join(' · ')
      if (meta) pdf.text(meta, { size: 10, color: muted })
    })
  }

  const skills = skillList(data.skills)
  if (skills.length > 0) {
    heading('Skills')
    pdf.text(skills.join(', '), { size: 10.5, lineHeight: 1.45 })
  }

  pdf.save(pdfFileName('resume', data.fullName))
}

/** Resume builder: form and live preview, saved in this browser only. */
export default function ResumeBuilder() {
  const [data, setData] = useState<ResumeData>(loadResume)
  const [view, setView] = useState<'form' | 'preview'>('form')
  const [downloading, setDownloading] = useState(false)
  const [pdfError, setPdfError] = useState('')

  useEffect(() => {
    saveResume(data)
  }, [data])

  const update = (patch: Partial<ResumeData>) => setData((prev) => ({ ...prev, ...patch }))
  const updateWork = (id: string, patch: Partial<WorkEntry>) =>
    setData((prev) => ({
      ...prev,
      work: prev.work.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    }))
  const updateEducation = (id: string, patch: Partial<EducationEntry>) =>
    setData((prev) => ({
      ...prev,
      education: prev.education.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    }))

  const clearAll = () => {
    clearSavedResume()
    setData(defaultResume())
    setPdfError('')
  }

  const downloadPdf = async () => {
    setDownloading(true)
    setPdfError('')
    try {
      await downloadResumePdf(data)
    } catch {
      setPdfError('Could not make the PDF. Please try again.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="tool-panel ui-card builder-panel">
      <div className="builder-toggle" role="group" aria-label="Resume view">
        <button
          type="button"
          className={`builder-toggle-btn${view === 'form' ? ' is-active' : ''}`}
          aria-pressed={view === 'form'}
          onClick={() => setView('form')}
        >
          Form
        </button>
        <button
          type="button"
          className={`builder-toggle-btn${view === 'preview' ? ' is-active' : ''}`}
          aria-pressed={view === 'preview'}
          onClick={() => setView('preview')}
        >
          Preview
        </button>
      </div>

      <div className="builder-layout">
        <div className="builder-col" data-hidden={view !== 'form'}>
          <form
            className="builder-form"
            onSubmit={(event: FormEvent) => event.preventDefault()}
          >
            <section className="builder-section" aria-labelledby="resume-personal-title">
              <h2 className="builder-section-title" id="resume-personal-title">
                Personal details
              </h2>
              <div className="tool-form">
                <Input
                  id="resume-name"
                  label="Full name"
                  type="text"
                  autoComplete="name"
                  value={data.fullName}
                  onChange={(event) => update({ fullName: event.target.value })}
                />
                <Input
                  id="resume-headline"
                  label="Headline"
                  type="text"
                  placeholder="e.g. Frontend Developer"
                  value={data.headline}
                  onChange={(event) => update({ headline: event.target.value })}
                />
                <Input
                  id="resume-email"
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={data.email}
                  onChange={(event) => update({ email: event.target.value })}
                />
                <Input
                  id="resume-phone"
                  label="Phone"
                  type="tel"
                  autoComplete="tel"
                  value={data.phone}
                  onChange={(event) => update({ phone: event.target.value })}
                />
                <Input
                  id="resume-location"
                  label="Location"
                  type="text"
                  placeholder="City, Country"
                  value={data.location}
                  onChange={(event) => update({ location: event.target.value })}
                />
                <Input
                  id="resume-links"
                  label="Links"
                  type="text"
                  placeholder="linkedin.com/in/you"
                  value={data.links}
                  onChange={(event) => update({ links: event.target.value })}
                />
              </div>
            </section>

            <section className="builder-section" aria-labelledby="resume-summary-title">
              <h2 className="builder-section-title" id="resume-summary-title">
                Summary
              </h2>
              <Textarea
                id="resume-summary"
                label="Short professional summary"
                rows={4}
                placeholder="Two or three lines about your experience and what you do best."
                value={data.summary}
                onChange={(event) => update({ summary: event.target.value })}
              />
            </section>

            <section className="builder-section" aria-labelledby="resume-work-title">
              <div className="builder-section-head">
                <h2 className="builder-section-title" id="resume-work-title">
                  Work experience
                </h2>
              </div>
              {data.work.map((entry, index) => (
                <div className="builder-entry" key={entry.id}>
                  <div className="builder-entry-head">
                    <span className="builder-entry-label">Role {index + 1}</span>
                    <button
                      type="button"
                      className="builder-remove"
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          work: prev.work.filter((item) => item.id !== entry.id),
                        }))
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                  <Input
                    id={`${entry.id}-role`}
                    label="Job title"
                    type="text"
                    value={entry.role}
                    onChange={(event) => updateWork(entry.id, { role: event.target.value })}
                  />
                  <Input
                    id={`${entry.id}-company`}
                    label="Company"
                    type="text"
                    value={entry.company}
                    onChange={(event) => updateWork(entry.id, { company: event.target.value })}
                  />
                  <Input
                    id={`${entry.id}-start`}
                    label="Start"
                    type="text"
                    placeholder="e.g. Jan 2022"
                    value={entry.start}
                    onChange={(event) => updateWork(entry.id, { start: event.target.value })}
                  />
                  <Input
                    id={`${entry.id}-end`}
                    label="End"
                    type="text"
                    placeholder="e.g. Present"
                    value={entry.end}
                    onChange={(event) => updateWork(entry.id, { end: event.target.value })}
                  />
                  <Textarea
                    id={`${entry.id}-details`}
                    label="What you did"
                    rows={3}
                    hint="One achievement per line. Each line becomes a bullet."
                    value={entry.details}
                    onChange={(event) => updateWork(entry.id, { details: event.target.value })}
                  />
                </div>
              ))}
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={15} aria-hidden="true" />}
                  onClick={() => update({ work: [...data.work, newWorkEntry()] })}
                >
                  Add role
                </Button>
              </div>
            </section>

            <section className="builder-section" aria-labelledby="resume-education-title">
              <h2 className="builder-section-title" id="resume-education-title">
                Education
              </h2>
              {data.education.map((entry, index) => (
                <div className="builder-entry" key={entry.id}>
                  <div className="builder-entry-head">
                    <span className="builder-entry-label">Study {index + 1}</span>
                    <button
                      type="button"
                      className="builder-remove"
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          education: prev.education.filter((item) => item.id !== entry.id),
                        }))
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                  <Input
                    id={`${entry.id}-qualification`}
                    label="Qualification"
                    type="text"
                    placeholder="e.g. BSc Computer Science"
                    value={entry.qualification}
                    onChange={(event) =>
                      updateEducation(entry.id, { qualification: event.target.value })
                    }
                  />
                  <Input
                    id={`${entry.id}-school`}
                    label="School"
                    type="text"
                    value={entry.school}
                    onChange={(event) => updateEducation(entry.id, { school: event.target.value })}
                  />
                  <Input
                    id={`${entry.id}-edu-start`}
                    label="Start"
                    type="text"
                    placeholder="e.g. 2018"
                    value={entry.start}
                    onChange={(event) => updateEducation(entry.id, { start: event.target.value })}
                  />
                  <Input
                    id={`${entry.id}-edu-end`}
                    label="End"
                    type="text"
                    placeholder="e.g. 2021"
                    value={entry.end}
                    onChange={(event) => updateEducation(entry.id, { end: event.target.value })}
                  />
                </div>
              ))}
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus size={15} aria-hidden="true" />}
                  onClick={() =>
                    update({ education: [...data.education, newEducationEntry()] })
                  }
                >
                  Add education
                </Button>
              </div>
            </section>

            <section className="builder-section" aria-labelledby="resume-skills-title">
              <h2 className="builder-section-title" id="resume-skills-title">
                Skills
              </h2>
              <Textarea
                id="resume-skills"
                label="Key skills"
                rows={3}
                hint="Separate skills with commas."
                placeholder="Project management, SQL, clear writing"
                value={data.skills}
                onChange={(event) => update({ skills: event.target.value })}
              />
            </section>
          </form>

          <div className="builder-actions">
            <Button
              variant="primary"
              size="md"
              icon={<Download size={16} aria-hidden="true" />}
              onClick={downloadPdf}
              disabled={downloading}
            >
              {downloading ? 'Making PDF…' : 'Download PDF'}
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon={<Trash2 size={16} aria-hidden="true" />}
              onClick={clearAll}
            >
              Clear all
            </Button>
          </div>

          {pdfError && (
            <p className="tool-error" role="alert">
              {pdfError}
            </p>
          )}

          <p className="tool-note">
            Your answers save in this browser only. They are never sent to a server.
          </p>
        </div>

        <div className="builder-col builder-col--preview" data-hidden={view !== 'preview'}>
          <div className="builder-preview-head">
            <span className="builder-label">Template</span>
            <div className="builder-pills" role="group" aria-label="Resume template">
              {TEMPLATES.map((template) => (
                <button
                  key={template.value}
                  type="button"
                  className={`builder-pill${data.template === template.value ? ' is-active' : ''}`}
                  aria-pressed={data.template === template.value}
                  onClick={() => update({ template: template.value })}
                >
                  {template.label}
                </button>
              ))}
            </div>
          </div>
          <ResumePreview data={data} />
        </div>
      </div>
    </div>
  )
}
