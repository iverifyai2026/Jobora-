/**
 * Render an article body the way the editor stores it: blank lines split
 * paragraphs, "## " makes a heading and "- " makes a list. The Worker writes
 * the same rules to HTML for a crawler.
 */
export default function ArticleBody({ body }: { body: string }) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  return (
    <div className="site-article-body">
      {blocks.map((block, index) => {
        if (block.startsWith('## ')) {
          return <h3 key={index}>{block.slice(3).trim()}</h3>
        }
        const lines = block.split('\n').map((line) => line.trim())
        if (lines.every((line) => line.startsWith('- '))) {
          return (
            <ul key={index}>
              {lines.map((line, item) => (
                <li key={item}>{line.slice(2).trim()}</li>
              ))}
            </ul>
          )
        }
        return <p key={index}>{block}</p>
      })}
    </div>
  )
}
