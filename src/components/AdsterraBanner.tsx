import { X } from 'lucide-react'
import Chip from './ui/Chip'

/**
 * The Adsterra 300x250 code, kept exactly as given: the options, then the
 * loader. It runs inside its own frame, so `atOptions` stays local to the ad
 * and the loader can write its banner without touching the page.
 */
export const ADSTERRA_300X250_CODE = `<script>
  atOptions = {
    'key' : 'b4983dd369edaa943c446746b39ab489',
    'format' : 'iframe',
    'height' : 250,
    'width' : 300,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bauval.org/22/b4983dd369edaa943c446746b39ab489"></script>`

/**
 * One switch for every ad slot on the site. Set it to true to show the ads
 * again. While it is false, no ad script loads and no ad card renders.
 */
export const ADS_ENABLED = false

/**
 * The request had only the 300x250 code. Paste the 320x50 code here and the
 * slot under the company marquee starts to show it.
 */
export const ADSTERRA_320X50_CODE = ''

type Props = {
  code: string
  width: number
  height: number
  /** Change to load the ad again in a fresh frame, for example on a filter change. */
  reloadKey?: string
  className?: string
  /** When set, the card shows a close button. */
  onClose?: () => void
}

/**
 * One labelled Adsterra banner. The frame is rebuilt when the page or filter
 * changes, so the ad loads again in the new place. A new page mounts the
 * component again, which also loads the ad fresh.
 */
export default function AdsterraBanner({
  code,
  width,
  height,
  reloadKey = '',
  className = '',
  onClose,
}: Props) {
  if (!ADS_ENABLED) return null
  return (
    <aside
      className={`ad-card ad-card--${width}x${height}${className ? ` ${className}` : ''}`}
      aria-label="Sponsored"
    >
      <div className="ad-head">
        <Chip className="ad-label">Sponsored</Chip>
        {onClose && (
          <button type="button" className="ad-close" onClick={onClose} aria-label="Close sponsored ad">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="ad-slot" style={{ width, height }}>
        <iframe
          key={reloadKey}
          className="ad-frame"
          title="Advertisement"
          srcDoc={code}
          width={width}
          height={height}
          scrolling="no"
          frameBorder={0}
        />
      </div>
    </aside>
  )
}
