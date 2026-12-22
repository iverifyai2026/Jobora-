import { Plus } from 'lucide-react'
import './FaqSection.css'

type Entry = {
  question: string
  answer: string
}

const FAQ: Entry[] = [
  {
    question: 'What is the Jobora job board?',
    answer:
      'A public list of open roles from well-known employers and the Jobora database. Every card shows the company, the city and the salary when the employer publishes it.',
  },
  {
    question: 'Where do the jobs come from?',
    answer:
      'From the Jobora database and the public job boards of well-known employers. A role can close at any time.',
  },
  {
    question: 'Can I find remote jobs?',
    answer:
      'Yes. Open the filters, pick Work type and choose Remote. Remote roles also come first in the list.',
  },
  {
    question: 'Can I filter by role, work type or industry?',
    answer:
      'Yes. The filters cover role, work type, employment type, industry, country, funding stage and accelerator.',
  },
  {
    question: 'What happens when a job is filled?',
    answer:
      'It drops off the list. The boards update when an employer closes or changes a role, so a role can close at any time.',
  },
  {
    question: 'Is it free?',
    answer:
      'Yes. A free account opens every apply link and the company details behind it. No card is needed.',
  },
]

/**
 * Common questions, expanded in place. Each answer is in the page as text,
 * so a visitor and a search engine can read it without a click.
 */
export default function FaqSection() {
  return (
    <section className="site-faq" aria-labelledby="faq-title">
      <h2 className="site-faq-title" id="faq-title">
        Questions, <span className="site-faq-title-accent">answered</span>
      </h2>
      <div className="site-faq-list ui-card">
        {FAQ.map((entry) => (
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
