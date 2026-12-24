/**
 * A small text PDF writer on top of jsPDF.
 *
 * Both builders write real text, so a reader can select and copy the words in
 * the PDF. jsPDF loads only when the visitor clicks Download PDF, so the tool
 * pages stay light.
 */

export type PdfFont = 'helvetica' | 'times'

type Rgb = [number, number, number]

export type PdfTextOptions = {
  size?: number
  style?: 'normal' | 'bold' | 'italic' | 'bolditalic'
  color?: Rgb
  align?: 'left' | 'center'
  /** Line height as a multiple of the font size. */
  lineHeight?: number
  gapBefore?: number
  gapAfter?: number
  indent?: number
  /** Extra left space for wrapped lines, as in a bullet list. */
  hanging?: number
}

export type TextPdf = {
  text(value: string, options?: PdfTextOptions): void
  rule(options?: { color?: Rgb; gapAfter?: number }): void
  save(fileName: string): void
}

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89

/** Standard PDF fonts cover basic Latin only, so curly marks become plain ones. */
function plainText(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
}

export async function createTextPdf(font: PdfFont, margin = 48): Promise<TextPdf> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  const contentWidth = PAGE_WIDTH - margin * 2
  let y = margin

  const ensure = (height: number) => {
    if (y + height > PAGE_HEIGHT - margin) {
      doc.addPage()
      y = margin
    }
  }

  return {
    text(value, options = {}) {
      const size = options.size ?? 10.5
      const style = options.style ?? 'normal'
      const color = options.color ?? [17, 17, 17]
      const align = options.align ?? 'left'
      const lineHeight = (options.lineHeight ?? 1.4) * size
      const indent = options.indent ?? 0
      const hanging = options.hanging ?? 0
      const clean = plainText(value).replace(/\r/g, '').trim()
      if (!clean) return

      if (options.gapBefore) y += options.gapBefore
      doc.setFont(font, style)
      doc.setFontSize(size)
      doc.setTextColor(color[0], color[1], color[2])

      for (const paragraph of clean.split('\n')) {
        const wrapWidth = Math.max(40, contentWidth - indent - hanging)
        const wrapped = (doc.splitTextToSize(paragraph || ' ', wrapWidth) as string[]) ?? []
        wrapped.forEach((line, index) => {
          ensure(lineHeight)
          const lineIndent = indent + (index === 0 ? 0 : hanging)
          const x = align === 'center' ? PAGE_WIDTH / 2 : margin + lineIndent
          doc.text(line, x, y + size, { align })
          y += lineHeight
        })
      }
      if (options.gapAfter) y += options.gapAfter
    },
    rule(options = {}) {
      ensure(8)
      const color = options.color ?? [180, 180, 180]
      doc.setDrawColor(color[0], color[1], color[2])
      doc.setLineWidth(0.6)
      doc.line(margin, y, PAGE_WIDTH - margin, y)
      y += options.gapAfter ?? 8
    },
    save(fileName) {
      doc.save(fileName)
    },
  }
}

/** A safe file name from the visitor's words. */
export function pdfFileName(prefix: string, name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug ? `${prefix}-${slug}.pdf` : `${prefix}.pdf`
}
