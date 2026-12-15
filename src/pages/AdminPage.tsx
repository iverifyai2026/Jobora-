import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Globe } from 'lucide-react'
import AccountMenu from '../components/AccountMenu'
import { Button, Input, Textarea, useToast } from '../components/ui'
import { ARTICLE_SECTIONS, deleteArticle, isAdmin, listArticles, saveArticle } from '../lib/articles'
import type { Article, ArticleSection } from '../lib/articles'
import { useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'

/**
 * The article editor. Only the owner account reaches it, and the database
 * repeats the check on every write, so a hidden button is not the protection.
 */
export default function AdminPage() {
  const { user } = useAuth()
  const { navigate } = useRouter()
  const { toast } = useToast()
  const admin = isAdmin(user)

  const [section, setSection] = useState<ArticleSection>('blog')
  const [articles, setArticles] = useState<Article[]>([])
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [reloadKey, setReloadKey] = useState(0)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [body, setBody] = useState('')
  const [published, setPublished] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!admin) return
    let cancelled = false
    setListState('loading')
    listArticles(section)
      .then((rows) => {
        if (cancelled) return
        setArticles(rows)
        setListState('ready')
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        console.error('[jobora] article list failed', reason)
        setListState('error')
      })
    return () => {
      cancelled = true
    }
  }, [admin, section, reloadKey])

  function resetForm() {
    setEditingId(null)
    setTitle('')
    setSummary('')
    setBody('')
    setPublished(true)
  }

  function startEdit(article: Article) {
    setEditingId(article.id)
    setTitle(article.title)
    setSummary(article.summary ?? '')
    setBody(article.body)
    setPublished(article.published)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (title.trim().length < 3) {
      toast('Write a title of at least 3 characters.', 'error')
      return
    }
    if (body.trim().length < 20) {
      toast('Write at least 20 characters of text.', 'error')
      return
    }

    setSaving(true)
    const result = await saveArticle({
      id: editingId ?? undefined,
      section,
      title,
      summary,
      body,
      published,
    })
    setSaving(false)

    if (!result.ok) {
      toast(result.message, 'error')
      return
    }

    toast(editingId ? 'Article updated.' : 'Article published.', 'success')
    resetForm()
    setReloadKey((key) => key + 1)
  }

  async function onTogglePublish(article: Article) {
    const result = await saveArticle({
      id: article.id,
      section: article.section,
      title: article.title,
      summary: article.summary ?? '',
      body: article.body,
      published: !article.published,
    })
    if (!result.ok) {
      toast(result.message, 'error')
      return
    }
    toast(result.article.published ? 'Article is live.' : 'Article is a draft.', 'success')
    setReloadKey((key) => key + 1)
  }

  async function onDelete(article: Article) {
    if (!window.confirm(`Delete "${article.title}"? This cannot be undone.`)) return
    const result = await deleteArticle(article.id)
    if (!result.ok) {
      toast(result.message ?? 'Could not delete the article.', 'error')
      return
    }
    if (editingId === article.id) resetForm()
    toast('Article deleted.', 'success')
    setReloadKey((key) => key + 1)
  }

  if (!admin) {
    return (
      <div className="dash">
        <header className="dash-top">
          <a className="brand" href="/" aria-label="Jobora home">
            <span className="brand-mark" aria-hidden="true">
              <Globe size={18} strokeWidth={1.7} />
            </span>
            <span className="brand-name">jobora</span>
          </a>
          <div className="dash-top-right">
            <AccountMenu />
          </div>
        </header>
        <main className="dash-main">
          <section className="dash-head">
            <p className="dash-eyebrow">Editor</p>
            <h1 className="dash-title">This page is for the Jobora editor.</h1>
            <p className="dash-lead">
              Sign in with the Jobora owner account to write articles. Every other account can read the pages.
            </p>
          </section>
          <Button variant="primary" className="dash-map-open" onClick={() => navigate('/dashboard')}>
            Go to my dashboard
          </Button>
        </main>
      </div>
    )
  }

  const sectionLabel = ARTICLE_SECTIONS.find((entry) => entry.id === section)?.label ?? 'Blog'

  return (
    <div className="dash">
      <header className="dash-top">
        <a className="brand" href="/" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <Globe size={18} strokeWidth={1.7} />
          </span>
          <span className="brand-name">jobora</span>
        </a>
        <div className="dash-top-right">
          <Button variant="secondary" size="sm" onClick={() => navigate('/dashboard')}>
            My dashboard
          </Button>
          <AccountMenu />
        </div>
      </header>

      <main className="dash-main">
        <section className="dash-head">
          <p className="dash-eyebrow">Editor</p>
          <h1 className="dash-title">Write articles.</h1>
          <p className="dash-lead">
            An article appears on the page you pick, under the text that is already there. Save it as a draft until
            it is ready.
          </p>
        </section>

        <div className="admin-tabs" role="tablist" aria-label="Page to write for">
          {ARTICLE_SECTIONS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={section === entry.id}
              className={`ui-chip ui-chip--interactive${section === entry.id ? ' is-active' : ''}`}
              onClick={() => {
                setSection(entry.id)
                resetForm()
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">{editingId ? 'Edit article' : 'New article'}</h2>
              <p className="dash-card-note">
                This article goes on the {sectionLabel} page.{' '}
                <button type="button" className="link-btn" onClick={() => navigate(ARTICLE_SECTIONS.find((entry) => entry.id === section)?.path ?? '/blog')}>
                  Open the page
                </button>
              </p>
            </div>
          </header>

          <form className="dash-form" onSubmit={onSubmit}>
            <Input
              id="article-title"
              label="Title"
              type="text"
              maxLength={160}
              placeholder="How to read a job map"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />

            <Input
              id="article-summary"
              label="Short summary (optional)"
              type="text"
              maxLength={240}
              placeholder="One line that sits under the title"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
            />

            <Textarea
              id="article-body"
              label="Text"
              rows={14}
              maxLength={20000}
              placeholder={'Write the article here.\n\nLeave a blank line between paragraphs.\n\n## A heading\n\n- A list item'}
              hint="A blank line starts a new paragraph. Start a line with ## for a heading, or - for a list item."
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />

            <label className="admin-check">
              <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />
              <span>Publish now. Clear this box to keep the article as a draft.</span>
            </label>

            <div className="dash-form-foot">
              <Button variant="primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add article'}
              </Button>
              {editingId && (
                <Button variant="secondary" onClick={resetForm}>
                  Cancel edit
                </Button>
              )}
            </div>
          </form>
        </section>

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">Articles on {sectionLabel}</h2>
              <p className="dash-card-note">
                {listState === 'loading'
                  ? 'Loading…'
                  : `${articles.length} ${articles.length === 1 ? 'article' : 'articles'}.`}
              </p>
            </div>
          </header>

          {listState === 'error' && (
            <p className="dash-empty">Could not load the articles. Reload the page to try again.</p>
          )}

          {listState === 'ready' && articles.length === 0 && (
            <p className="dash-empty">No articles on this page yet. Write the first one above.</p>
          )}

          {articles.length > 0 && (
            <ul className="admin-list">
              {articles.map((article) => (
                <li key={article.id} className="admin-row">
                  <div className="admin-row-main">
                    <p className="admin-row-title">{article.title}</p>
                    <p className="admin-row-meta">
                      {article.published ? 'Live' : 'Draft'}
                      {article.summary ? ` · ${article.summary}` : ''}
                    </p>
                  </div>
                  <div className="admin-row-actions">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(article)}>
                      Edit
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => onTogglePublish(article)}>
                      {article.published ? 'Unpublish' : 'Publish'}
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => onDelete(article)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
