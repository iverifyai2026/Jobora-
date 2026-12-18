import type { Job } from '../data/jobs'
import type { Bounds } from './jobsRepository'

/** How far from the visitor a role can be and still count as near. */
export const NEAR_ME_RADIUS_KM = 200

const EARTH_RADIUS_KM = 6371

export type NearPoint = { lat: number; lng: number }

/** Great-circle distance between two points, in kilometres. */
export function distanceKm(a: NearPoint, b: NearPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** True when the job has a pin and the pin is inside the radius. */
export function isNearJob(job: Job, point: NearPoint, radiusKm = NEAR_ME_RADIUS_KM): boolean {
  if (job.lat === null || job.lng === null) return false
  return distanceKm(point, { lat: job.lat, lng: job.lng }) <= radiusKm
}

/**
 * The box around the visitor that holds every point within the radius. The
 * API and the map repository both read jobs by a box, and the exact radius
 * test then trims the corners.
 */
export function nearMeBounds(point: NearPoint, radiusKm = NEAR_ME_RADIUS_KM): Bounds {
  const latDelta = (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI)
  const cos = Math.max(0.01, Math.cos((point.lat * Math.PI) / 180))
  const lngDelta = latDelta / cos
  const rawWest = point.lng - lngDelta
  const rawEast = point.lng + lngDelta
  return {
    // A box that crosses the date line takes the full width, so the wrap
    // around ±180 degrees still finds every job.
    west: rawWest < -180 ? -180 : rawWest,
    south: Math.max(-90, point.lat - latDelta),
    east: rawEast > 180 ? 180 : rawEast,
    north: Math.min(90, point.lat + latDelta),
  }
}

export type NearMeErrorCode = 'unsupported' | 'denied' | 'unavailable'

export class NearMeError extends Error {
  readonly code: NearMeErrorCode

  constructor(code: NearMeErrorCode, message: string) {
    super(message)
    this.name = 'NearMeError'
    this.code = code
  }
}

/** Ask the browser for the visitor's position. */
export function getVisitorPosition(): Promise<NearPoint> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.reject(new NearMeError('unsupported', 'This browser cannot share your location.'))
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      (error) => {
        if (error.code === 1) {
          reject(
            new NearMeError(
              'denied',
              'Location access is off. Allow location in your browser, then try again.',
            ),
          )
        } else {
          reject(new NearMeError('unavailable', 'Could not find your location. Try again.'))
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  })
}
