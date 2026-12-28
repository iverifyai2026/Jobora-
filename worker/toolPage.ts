/**
 * The HTML for /tools and every tool page in src/lib/tools.ts.
 *
 * Each tool page answers a search engine with its own title, description,
 * heading, how-it-works text, FAQs and related job links. The calculator runs
 * in the browser after React mounts and replaces this text.
 */
import { CATEGORY_LINKS, WORK_TYPE_LINKS } from '../src/lib/browseLinks'
import { SITE_ORIGIN, SITE_PAGES, normalisePath } from '../src/lib/seoPages'
import { TOOL_INDEX, TOOLS, toolForPath } from '../src/lib/tools'
import type { ToolEntry, ToolIndexPage } from '../src/lib/tools'
import { brandLinkHtml, escapeHtml } from './html'
import { HTML_HEADERS, readShell, renderDocument, siteFooterHtml } from './pages'
import type { Env } from './supabase'

function relatedJobsHtml(): string {
  const remote = WORK_TYPE_LINKS.find((link) => link.key === 'Remote')
  const links = [
    { label: 'Job list', href: '/lists' },
    { label: 'All jobs', href: '/' },
    { label: 'Job map', href: '/home' },
    ...(remote ? [{ label: remote.label, href: remote.href }] : []),
    ...CATEGORY_LINKS.slice(0, 6).map((link) => ({ label: link.label, href: link.href })),
  ]
  return `<section style="margin:0 0 30px">
    <h2 style="margin:0 0 10px;font-size:19px;color:#f7f9f4">Related jobs</h2>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#c8cec3">Ready to use this? See open roles on the Jobora job list.</p>
    <nav aria-label="Related jobs" style="display:flex;flex-wrap:wrap;gap:8px">${links
      .map(
        (link) =>
          `<a href="${escapeHtml(link.href)}" style="color:#c8cec3;text-decoration:none;border:1px solid #1f2a24;border-radius:999px;padding:7px 13px;font-size:14px">${escapeHtml(link.label)}</a>`,
      )
      .join('')}</nav>
  </section>`
}

function toolBody(entry: ToolEntry | ToolIndexPage): string {
  const nav = [
    ...SITE_PAGES.filter((page) => page.index).map((page) => ({
      path: page.path,
      label: page.navLabel,
    })),
    { path: TOOL_INDEX.path, label: TOOL_INDEX.navLabel },
  ]
    .map(
      (link) =>
        `<a href="${escapeHtml(link.path)}" style="color:#c8cec3;text-decoration:none">${escapeHtml(link.label)}</a>`,
    )
    .join('')

  let content: string
  if (entry.key === 'tools') {
    content = `<ul style="list-style:none;padding:0;margin:0 0 30px;display:grid;gap:14px">${TOOLS.map(
      (tool) =>
        `<li style="border:1px solid #1f2a24;border-radius:12px;padding:16px;background:#0d1110"><h2 style="margin:0 0 6px;font-size:18px;color:#f7f9f4"><a href="${tool.path}" style="color:#f7f9f4;text-decoration:none">${escapeHtml(tool.navLabel)}</a></h2><p style="margin:0 0 10px;font-size:14px;line-height:1.55;color:#c8cec3">${escapeHtml(tool.summary)}</p><a href="${tool.path}" style="color:#c6ff3f;text-decoration:none;font-size:14px;font-weight:600">Open tool</a></li>`,
    ).join('')}</ul>
    <section style="margin:0 0 30px">
      <h2 style="margin:0 0 10px;font-size:19px;color:#f7f9f4">Free, private and instant</h2>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#c8cec3">Every calculation and draft runs in your browser. We send none of your numbers or words to a server. The tools use no AI and no paid API, so they stay free.</p>
    </section>`
  } else {
    const faqs = entry.faqs
      .map(
        (faq) =>
          `<div style="padding:14px 0;border-top:1px solid #17201b"><h3 style="margin:0 0 6px;font-size:15px;color:#f7f9f4">${escapeHtml(faq.question)}</h3><p style="margin:0;font-size:14px;line-height:1.6;color:#c8cec3">${escapeHtml(faq.answer)}</p></div>`,
      )
      .join('')
    content = `<section style="margin:0 0 26px;border:1px solid #1f2a24;border-radius:12px;padding:18px;background:#0d1110">
      <h2 style="margin:0 0 8px;font-size:19px;color:#f7f9f4">How it works</h2>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#c8cec3">${escapeHtml(entry.howItWorks)}</p>
    </section>
    ${relatedJobsHtml()}
    <section style="margin:0 0 30px">
      <h2 style="margin:0 0 6px;font-size:19px;color:#f7f9f4">Questions, answered</h2>
      <div style="border:1px solid #1f2a24;border-radius:12px;padding:0 16px;background:#0d1110">${faqs}</div>
    </section>`
  }

  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:760px;margin:0 auto">
    ${brandLinkHtml()}
    <nav aria-label="Site pages" style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">${nav}</nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(entry.eyebrow)}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(entry.title)}</h1>
    <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(entry.intro)}</p>
    ${content}
    <p style="margin:0"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    ${siteFooterHtml()}
  </div>
</div>`
}

function toolJsonLd(entry: ToolEntry | ToolIndexPage): unknown {
  const canonical = `${SITE_ORIGIN}${entry.path}`
  const graph: unknown[] = [
    {
      '@type': 'WebPage',
      '@id': `${canonical}#page`,
      url: canonical,
      name: entry.metaTitle,
      description: entry.metaDescription,
      inLanguage: 'en',
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    },
  ]
  if ('faqs' in entry && entry.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: entry.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}

/** Answer /tools and /tools/<slug>, or null when the path is not a tool page. */
export async function handleToolPage(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const path = normalisePath(url.pathname)
  if (path !== '/tools' && !path.startsWith('/tools/')) return null

  const entry = toolForPath(normalisePath(url.pathname))
  if (!entry) return null

  const template = await readShell(request, env)
  if (!template) return null

  const html = renderDocument(template, {
    path: entry.path,
    metaTitle: entry.metaTitle,
    metaDescription: entry.metaDescription,
    index: true,
    jsonLd: toolJsonLd(entry),
    body: toolBody(entry),
  })

  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: HTML_HEADERS,
  })
}
