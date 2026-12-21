import { Fragment } from 'react'
import type { ReactNode } from 'react'

/**
 * Render an article body the way the editor stores it: blank lines split
 * paragraphs, "## " makes a heading and "- " makes a list. The Worker writes
 * the same rules to HTML for a crawler.
 *
 * An optional ad goes after the third paragraph. A post with fewer than three
 * paragraphs shows it at the end of the body.
 */
export default function ArticleBody({ body, ad }: { body: string; ad?: ReactNode }) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  let paragraphs = 0
  let adPlaced = false

  return (
    <div className="site-article-body">
      {blocks.map((block, index) => {
        let node: ReactNode
        let isParagraph = false

        if (block.startsWith('## ')) {
          node = <h3 key={index}>{block.slice(3).trim()}</h3>
        } else {
          const lines = block.split('\n').map((line) => line.trim())
          if (lines.every((line) => line.startsWith('- '))) {
            node = (
              <ul key={index}>
                {lines.map((line, item) => (
                  <li key={item}>{line.slice(2).trim()}</li>
                ))}
              </ul>
            )
          } else {
            isParagraph = true
            node = <p key={index}>{block}</p>
          }
        }

        if (isParagraph) paragraphs += 1
        const showAd = Boolean(ad) && !adPlaced && paragraphs === 3
        if (showAd) adPlaced = true

        return (
          <Fragment key={index}>
            {node}
            {showAd ? ad : null}
          </Fragment>
        )
      })}
      {ad && !adPlaced ? ad : null}
    </div>
  )
}
