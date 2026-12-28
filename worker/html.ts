/** Small HTML helpers shared by the Worker's page builders. */

/**
 * The Jobora logo: a dark tile with a light ring and centre dot. It matches
 * /logo.svg and the React BrandMark, inlined so the server-rendered pages show
 * the mark before the app loads.
 */
const BRAND_LOGO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true" focusable="false" style="display:block;flex:none"><rect width="64" height="64" rx="14" fill="#07090a"/><circle cx="32" cy="32" r="14" fill="none" stroke="#F4F6F5" stroke-width="7"/><circle cx="32" cy="32" r="4.5" fill="#F4F6F5"/></svg>'

/** The Jobora brand mark and wordmark as a link to the home page. */
export function brandLinkHtml(): string {
  return `<a href="/home" style="display:inline-flex;align-items:center;gap:8px;color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">${BRAND_LOGO_SVG}jobora</a>`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Render an article body to plain HTML: blank lines split paragraphs, "## "
 * makes a heading and "- " makes a list. The client renders the same rules with
 * React components.
 */
export function articleBodyHtml(body: string): string {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  return blocks
    .map((block) => {
      if (block.startsWith('## ')) return `<h2>${escapeHtml(block.slice(3).trim())}</h2>`
      const lines = block.split('\n').map((line) => line.trim())
      if (lines.every((line) => line.startsWith('- '))) {
        return `<ul>${lines.map((line) => `<li>${escapeHtml(line.slice(2).trim())}</li>`).join('')}</ul>`
      }
      return `<p>${escapeHtml(block)}</p>`
    })
    .join('\n')
}
