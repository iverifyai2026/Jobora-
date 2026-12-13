/** Small HTML helpers shared by the Worker's page builders. */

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
