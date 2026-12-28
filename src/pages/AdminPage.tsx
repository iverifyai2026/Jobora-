import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import AccountMenu from '../components/AccountMenu'
import { BrandMark, Button, Input, Textarea, useToast } from '../components/ui'
import { ARTICLE_SECTIONS, deleteArticle, isAdmin, listArticles, saveArticle, uploadArticleImage } from '../lib/articles'
import type { Article, ArticleSection } from '../lib/articles'
import { useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'
import { DEFAULT_CTA, DEFAULT_FOOTER_LINKS, DEFAULT_HERO, getFooterLinks, getHomepageCta, getHomepageHero, saveFooterLinks, saveHomepageCta, saveHomepageHero } from '../lib/siteContent'
import type { FooterLink, HomepageCta, HomepageHero } from '../lib/siteContent'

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
  const [listSection, setListSection] = useState<ArticleSection | null>(null)
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [reloadKey, setReloadKey] = useState(0)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const [body, setBody] = useState('')
  const [published, setPublished] = useState(true)
  const [saving, setSaving] = useState(false)

  const [mode, setMode] = useState<'articles' | 'site'>('articles')
  const [cta, setCta] = useState<HomepageCta>(DEFAULT_CTA)
  const [hero, setHero] = useState<HomepageHero>(DEFAULT_HERO)
  const [footerLinks, setFooterLinks] = useState<FooterLink[]>(DEFAULT_FOOTER_LINKS)
  const [siteLoading, setSiteLoading] = useState(false)
  const [siteSaving, setSiteSaving] = useState(false)

  useEffect(() => {
    if (!admin) return
    let cancelled = false
    setListState('loading')
    listArticles(section)
      .then((rows) => {
        if (cancelled) return
        setArticles(rows)
        setListSection(section)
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

  useEffect(() => {
    if (!admin || mode !== 'site') return
    let cancelled = false
    setSiteLoading(true)
    Promise.all([getHomepageCta(), getHomepageHero(), getFooterLinks()])
      .then(([nextCta, nextHero, nextLinks]) => {
        if (cancelled) return
        setCta(nextCta)
        setHero(nextHero)
        setFooterLinks(nextLinks)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        console.error('[jobora] site content load failed', reason)
      })
      .finally(() => {
        if (!cancelled) setSiteLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [admin, mode])

  function resetForm() {
    setEditingId(null)
    setTitle('')
    setSummary('')
    setImageUrl('')
    setBody('')
    setPublished(true)
  }

  function startEdit(article: Article) {
    setEditingId(article.id)
    setTitle(article.title)
    setSummary(article.summary ?? '')
    setImageUrl(article.image_url ?? '')
    setBody(article.body)
    setPublished(article.published)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function onPickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || imageUploading) return
    setImageUploading(true)
    const result = await uploadArticleImage(file)
    setImageUploading(false)
    if (!result.ok) {
      toast(result.message, 'error')
      return
    }
    setImageUrl(result.url)
    toast('Image uploaded.', 'success')
  }

  function addFooterLink() {
    setFooterLinks((links) => [...links, { label: '', url: '' }])
  }

  function updateFooterLink(index: number, patch: Partial<FooterLink>) {
    setFooterLinks((links) => links.map((link, i) => (i === index ? { ...link, ...patch } : link)))
  }

  function removeFooterLink(index: number) {
    setFooterLinks((links) => links.filter((_, i) => i !== index))
  }

  async function onSaveSite() {
    if (siteSaving) return
    setSiteSaving(true)
    const heroResult = await saveHomepageHero(hero)
    const ctaResult = await saveHomepageCta(cta)
    const linksResult = await saveFooterLinks(footerLinks)
    if (!heroResult.ok) {
      toast(heroResult.message ?? 'Could not save the hero text.', 'error')
      setSiteSaving(false)
      return
    }
    setSiteSaving(false)
    if (!ctaResult.ok) {
      toast(ctaResult.message ?? 'Could not save the call to action.', 'error')
      return
    }
    if (!linksResult.ok) {
      toast(linksResult.message ?? 'Could not save the footer links.', 'error')
      return
    }
    toast('Site content saved.', 'success')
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
    if (imageUploading) {
      toast('Wait for the image to finish uploading.', 'error')
      return
    }

    setSaving(true)
    const result = await saveArticle({
      id: editingId ?? undefined,
      section,
      title,
      summary,
      image_url: imageUrl,
      body,
      published,
    })
    setSaving(false)

    if (!result.ok) {
      toast(result.message, 'error')
      return
    }

    toast(editingId ? 'Article updated.' : published ? 'Article published.' : 'Draft saved.', 'success')
    resetForm()
    setReloadKey((key) => key + 1)
  }

  async function onTogglePublish(article: Article) {
    const result = await saveArticle({
      id: article.id,
      section: article.section,
      title: article.title,
      summary: article.summary ?? '',
      image_url: article.image_url ?? '',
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
              <BrandMark />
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
            <BrandMark />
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

        <div className="admin-mode-tabs" role="tablist" aria-label="Editor mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'articles'}
            className={`ui-chip ui-chip--interactive${mode === 'articles' ? ' is-active' : ''}`}
            onClick={() => setMode('articles')}
          >
            Articles
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'site'}
            className={`ui-chip ui-chip--interactive${mode === 'site' ? ' is-active' : ''}`}
            onClick={() => setMode('site')}
          >
            Site content
          </button>
        </div>

        {mode === 'articles' && (
          <>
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

            <div className="admin-image-field">
              <label className="admin-image-label" htmlFor="article-image">
                Cover image (optional)
              </label>
              <div className="admin-image-pick">
                <input
                  id="article-image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  onChange={onPickImage}
                  disabled={imageUploading}
                />
                {imageUploading && <span className="admin-image-note">Uploading…</span>}
              </div>
              <p className="admin-image-hint">
                Shown as the thumbnail above the title on the blog list, then below the title on the article page. Max
                5 MB.
              </p>
              {imageUrl && (
                <div className="admin-image-preview">
                  <img src={imageUrl} alt="Article cover preview" />
                  <Button variant="secondary" size="sm" onClick={() => setImageUrl('')}>
                    Remove image
                  </Button>
                </div>
              )}
            </div>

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
              <Button variant="primary" type="submit" disabled={saving || imageUploading}>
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

          {listState === 'ready' && listSection === section && articles.length > 0 && (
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
          </>
        )}

        {mode === 'site' && (
          <section className="dash-card ui-card">
            <header className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Homepage hero</h2>
                <p className="dash-card-note">The heading and lead text at the top of the home page.</p>
              </div>
            </header>

            {siteLoading ? (
              <p className="dash-empty">Loading…</p>
            ) : (
              <div className="dash-form">
                <Input
                  id="hero-eyebrow"
                  label="Eyebrow"
                  type="text"
                  maxLength={60}
                  value={hero.eyebrow}
                  onChange={(event) => setHero((prev) => ({ ...prev, eyebrow: event.target.value }))}
                />
                <Input
                  id="hero-hook"
                  label="Heading"
                  type="text"
                  maxLength={160}
                  value={hero.hook}
                  onChange={(event) => setHero((prev) => ({ ...prev, hook: event.target.value }))}
                />
                <Textarea
                  id="hero-lead"
                  label="Lead text"
                  rows={4}
                  maxLength={400}
                  value={hero.lead}
                  onChange={(event) => setHero((prev) => ({ ...prev, lead: event.target.value }))}
                />
              </div>
            )}

            <header className="dash-card-head" style={{ marginTop: 24 }}>
              <div>
                <h2 className="dash-card-title">Homepage call to action</h2>
                <p className="dash-card-note">Text on the card in the top right of the home page.</p>
              </div>
            </header>

            {siteLoading ? (
              <p className="dash-empty">Loading…</p>
            ) : (
              <div className="dash-form">
                <Input
                  id="cta-title"
                  label="Title"
                  type="text"
                  maxLength={120}
                  value={cta.title}
                  onChange={(event) => setCta((prev) => ({ ...prev, title: event.target.value }))}
                />
                <Textarea
                  id="cta-text"
                  label="Text"
                  rows={4}
                  maxLength={400}
                  value={cta.text}
                  onChange={(event) => setCta((prev) => ({ ...prev, text: event.target.value }))}
                />
                <Input
                  id="cta-button"
                  label="Button label"
                  type="text"
                  maxLength={60}
                  value={cta.buttonLabel}
                  onChange={(event) => setCta((prev) => ({ ...prev, buttonLabel: event.target.value }))}
                />
                <Input
                  id="cta-note"
                  label="Note under the buttons"
                  type="text"
                  maxLength={120}
                  value={cta.note}
                  onChange={(event) => setCta((prev) => ({ ...prev, note: event.target.value }))}
                />
              </div>
            )}

            <header className="dash-card-head" style={{ marginTop: 24 }}>
              <div>
                <h2 className="dash-card-title">Footer links</h2>
                <p className="dash-card-note">Links shown under the job list. Add, edit or remove them.</p>
              </div>
            </header>

            {siteLoading ? (
              <p className="dash-empty">Loading…</p>
            ) : (
              <div className="dash-form">
                {footerLinks.map((link, index) => (
                  <div key={index} className="admin-row" style={{ alignItems: 'center' }}>
                    <div className="admin-row-main" style={{ display: 'grid', gap: 8 }}>
                      <Input
                        id={`footer-label-${index}`}
                        label="Label"
                        type="text"
                        maxLength={60}
                        value={link.label}
                        onChange={(event) => updateFooterLink(index, { label: event.target.value })}
                      />
                      <Input
                        id={`footer-url-${index}`}
                        label="URL"
                        type="text"
                        maxLength={300}
                        value={link.url}
                        onChange={(event) => updateFooterLink(index, { url: event.target.value })}
                      />
                    </div>
                    <div className="admin-row-actions">
                      <Button variant="danger" size="sm" onClick={() => removeFooterLink(index)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
                <Button variant="secondary" onClick={addFooterLink}>
                  Add link
                </Button>
              </div>
            )}

            <div className="dash-form-foot" style={{ marginTop: 16 }}>
              <Button variant="primary" disabled={siteSaving || siteLoading} onClick={onSaveSite}>
                {siteSaving ? 'Saving…' : 'Save site content'}
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
