import { useEffect, useRef } from 'react'
import { ADS_ENABLED } from './AdsterraBanner'
import Chip from './ui/Chip'

const AD_SRC = 'https://bauval.org/21/4cd1997988278d224b6b33616e6b4e6c'
const AD_CONTAINER_ID = 'container-4cd1997988278d224b6b33616e6b4e6c'

type Props = {
  /** Changes when the list filter changes, so the ad loads into a fresh slot. */
  reloadKey: string
}

/**
 * Ads are hidden for now. Restore the sponsored card to show them again.
 */
export default function SponsoredAd({ reloadKey }: Props) {
  const slotRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slot = slotRef.current
    if (!ADS_ENABLED || !slot) return

    slot.innerHTML = ''
    document.querySelectorAll(`script[src="${AD_SRC}"]`).forEach((node) => node.remove())

    const script = document.createElement('script')
    script.async = true
    script.setAttribute('fetchpriority', 'high')
    script.setAttribute('data-cfasync', 'false')
    script.src = AD_SRC
    document.head.appendChild(script)

    return () => {
      script.remove()
      slot.innerHTML = ''
    }
  }, [reloadKey])

  if (!ADS_ENABLED) return null

  return (
    <aside className="job-card job-ad" aria-label="Sponsored">
      <div className="job-ad-head">
        <Chip className="job-ad-label">Sponsored</Chip>
      </div>
      <div id={AD_CONTAINER_ID} ref={slotRef} className="job-ad-slot" />
    </aside>
  )
}
