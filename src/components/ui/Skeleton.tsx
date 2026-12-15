import type { CSSProperties } from 'react'

type SkeletonProps = {
  width?: CSSProperties['width']
  height?: CSSProperties['height']
  radius?: CSSProperties['borderRadius']
  className?: string
}

/** Shimmer block used while content loads. */
export function Skeleton({ width = '100%', height = 12, radius, className = '' }: SkeletonProps) {
  return (
    <span
      className={`ui-skeleton${className ? ` ${className}` : ''}`}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  )
}

/** One job card placeholder. */
export function JobCardSkeleton() {
  return (
    <div className="ui-card job-card-skeleton" aria-hidden="true">
      <Skeleton width="58%" height={16} />
      <Skeleton width="32%" height={12} />
      <Skeleton width="46%" height={12} />
      <div className="job-card-skeleton-row">
        <Skeleton width={64} height={22} radius="999px" />
        <Skeleton width={84} height={22} radius="999px" />
        <Skeleton width={56} height={22} radius="999px" />
      </div>
    </div>
  )
}

/** A stack of job card placeholders. Pair it with a visually hidden loading label. */
export function JobListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="job-list-skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <JobCardSkeleton key={index} />
      ))}
    </div>
  )
}
