import { useEffect, useMemo, useRef, useState } from 'react'
import { MapPinOff } from 'lucide-react'
import maplibregl from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import type { Job } from '../data/jobs'
import { groupJobsByCity, groupJobsByCountry, jobCountLabel } from '../lib/cityCards'
import type { CardScope, CityGroup } from '../lib/cityCards'
import type { Bounds, JobViewport } from '../lib/jobsRepository'
import type { ColorTheme } from '../lib/theme'

/**
 * Free, key-less mapping stack:
 *  - MapLibre GL JS for rendering (open source, BSD)
 *  - OpenFreeMap "Liberty" style and vector tiles (free public service)
 *  - OpenStreetMap data, credited on screen
 */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const JOBS_SOURCE = 'jobs'

/** First camera on the globe: the sphere centred on Europe, Africa and the Atlantic. */
const GLOBE_CENTER: [number, number] = [10, 16]

/** MapLibre draws the globe about 165 px wide at zoom 0. */
const GLOBE_PX = 165

/**
 * Zoom for the globe: the sphere fills the map, so Europe and Africa are large
 * instead of a small ball in the middle of empty space. On a tall screen (a
 * phone) the height is the side that must be filled.
 */
function globeZoomFor(width: number, height: number): number {
  const side = height > width ? height * 0.98 : Math.min(width, height) * 0.94
  return Math.max(0, Math.log2(side / GLOBE_PX))
}

/**
 * First camera: Europe. It holds more city cards and more open roles than any
 * other region, so the map opens on a busy place with many cards instead of a
 * mostly empty planet. The visitor can still zoom out to the whole world.
 */
const OPENING_CENTER: [number, number] = [9, 48]

/** Longitude across the narrow side of a wide screen in the opening view. */
const OPENING_DEGREES = 26

/**
 * Laptops and larger screens get a flat map: the whole world at once, with no
 * horizon. Phones and small tablets keep the globe.
 */
const FLAT_MIN_WIDTH = 900

type Focus = { lat: number; lng: number; zoom: number; nonce: number }

/**
 * Above this zoom the visitor is looking at one city, so the job dots take
 * over and the city cards step aside.
 */
const CITY_CARD_MAX_ZOOM = 6.2

/**
 * Below this zoom a country does not fit on one screen, so its cities would sit
 * in a pile. The map then draws one card per country, with every role of that
 * country counted on it. Above it, the city cards come back.
 */
const COUNTRY_CARD_MAX_ZOOM = 5

/** Gap kept between two cards that share the screen. */
const CARD_GAP = 4

/**
 * Jobs that share one point are spread over a small ring around it, so each job
 * keeps its own dot instead of hiding under the next one. The radius grows with
 * the square root of the count, so the dots keep roughly the same gap.
 */
const SHARED_POINT_SPREAD = 0.0016
const SHARED_POINT_MAX_SPREAD = 0.01
/** The golden angle, so neighbouring dots never line up. */
const GOLDEN_ANGLE = 2.399963

/** One city card on the map, with the handle that moves and removes it. */
type CityCard = {
  marker: maplibregl.Marker
  element: HTMLButtonElement
  group: CityGroup
  width: number
  height: number
}

type Props = {
  jobs: Job[]
  selectedJobId: string | null
  onSelectJob: (job: Job) => void
  /** A city card was clicked: open the list of that city's jobs. */
  onOpenCity: (city: CityGroup) => void
  onViewportChange: (viewport: JobViewport) => void
  focus: Focus | null
  loading: boolean
  theme: ColorTheme
}

const EMPTY: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] }

/**
 * The Liberty style ships one bright cartography set. These palettes recolour
 * it into Jobora's palette, once for day and once for night, without forking
 * the provider's style.
 */
type MapPalette = {
  background: string
  waterFill: string
  parkFill: string
  buildingFill: string
  landFill: string
  boundary: string
  waterLine: string
  road: string
  roadCasing: string
  genericLine: string
  rasterOpacity: number
  rasterSaturation: number
  rasterContrast: number
  hillshadeExaggeration: number
  hillshadeShadow: string
  labelLand: string
  labelWater: string
  labelHalo: string
  pointFill: string
  pointStroke: string
  selectedFill: string
  selectedStroke: string
  selectedOpacity: number
}

const MAP_PALETTES: Record<ColorTheme, MapPalette> = {
  dark: {
    background: '#06080a',
    waterFill: '#08120f',
    parkFill: '#0b150f',
    buildingFill: '#0a0e0b',
    landFill: '#080a09',
    boundary: '#26382d',
    waterLine: '#0e201a',
    road: '#151d18',
    roadCasing: '#101712',
    genericLine: '#121a15',
    rasterOpacity: 0.12,
    rasterSaturation: -0.9,
    rasterContrast: 0.1,
    hillshadeExaggeration: 0.2,
    hillshadeShadow: '#000000',
    labelLand: '#c7dccd',
    labelWater: '#3f6d5c',
    labelHalo: 'rgba(3, 6, 5, 0.92)',
    pointFill: '#c6ff3f',
    pointStroke: '#04120a',
    selectedFill: '#ffffff',
    selectedStroke: '#c6ff3f',
    selectedOpacity: 0.18,
  },
  light: {
    background: '#eef2e9',
    waterFill: '#cfe3e6',
    parkFill: '#dcebd2',
    buildingFill: '#e5eae0',
    landFill: '#f1f4ec',
    boundary: '#b6c4b1',
    waterLine: '#a9cdd2',
    road: '#ffffff',
    roadCasing: '#dde4d8',
    genericLine: '#d3dbcf',
    rasterOpacity: 0.18,
    rasterSaturation: -0.45,
    rasterContrast: 0.05,
    hillshadeExaggeration: 0.12,
    hillshadeShadow: '#cbd5c5',
    labelLand: '#415046',
    labelWater: '#567f88',
    labelHalo: 'rgba(247, 250, 244, 0.95)',
    pointFill: '#a9e521',
    pointStroke: '#2c4a12',
    selectedFill: '#0d1712',
    selectedStroke: '#4a8700',
    selectedOpacity: 0.16,
  },
}

/**
 * The globe's halo. It is a thin shader pass, so it costs almost nothing, and
 * it fades out before the camera reaches street level.
 */
const SKY: Record<ColorTheme, maplibregl.SkySpecification> = {
  dark: {
    'sky-color': '#050a08',
    'horizon-color': '#1b4636',
    'fog-color': '#08120f',
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 0.85, 7, 0],
  },
  light: {
    'sky-color': '#eef3ea',
    'horizon-color': '#bcd7dc',
    'fog-color': '#dde7db',
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 0.85, 7, 0],
  },
}

/**
 * Zoom for the opening frame. In Mercator the world is 512 px wide at zoom 0,
 * so the narrow side of the screen decides how much of it fits.
 * OPENING_DEGREES of longitude across that side puts London, Paris, Berlin,
 * Madrid and Amsterdam on screen together, with the city cards that count
 * their roles. The globe stays a sphere; it is simply zoomed to this place.
 */
function openingZoomFor(width: number, height: number): number {
  const side = Math.min(width, height) * 0.96
  const axis = (side / OPENING_DEGREES) * (360 / 512)
  return Math.max(0, Math.log2(axis))
}

function readViewport(map: maplibregl.Map): JobViewport {
  const bounds = map.getBounds()
  const box: Bounds = {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
  }
  return { bounds: box, zoom: map.getZoom() }
}

function setPaint(map: maplibregl.Map, layer: string, property: string, value: unknown) {
  try {
    map.setPaintProperty(layer, property, value as never)
  } catch {
    // A provider layer may reject the override; skip it.
  }
}

function applyJoboraTheme(map: maplibregl.Map, palette: MapPalette) {
  for (const layer of map.getStyle().layers ?? []) {
    const tags = `${layer.id} ${'source-layer' in layer ? String(layer['source-layer']) : ''}`.toLowerCase()
    try {
      if (layer.type === 'background') {
        map.setPaintProperty(layer.id, 'background-color', palette.background)
      } else if (layer.type === 'fill') {
        const color = /water|ocean|river|lake|bay/.test(tags)
          ? palette.waterFill
          : /park|wood|grass|forest|landcover|golf|cemetery|pitch/.test(tags)
            ? palette.parkFill
            : /building/.test(tags)
              ? palette.buildingFill
              : palette.landFill
        map.setPaintProperty(layer.id, 'fill-color', color)
        // Liberty outlines parks in bright green; keep every fill edge matched.
        map.setPaintProperty(layer.id, 'fill-outline-color', color)
      } else if (layer.type === 'line') {
        const color = /boundary|admin/.test(tags)
          ? palette.boundary
          : /water|river|stream|ocean/.test(tags)
            ? palette.waterLine
            : /casing|rail/.test(tags)
              ? palette.roadCasing
              : /road|highway|street|bridge|tunnel/.test(tags)
                ? palette.road
                : palette.genericLine
        map.setPaintProperty(layer.id, 'line-color', color)
      } else if (layer.type === 'raster') {
        // The Liberty style ships a Natural Earth shaded-relief raster.
        map.setPaintProperty(layer.id, 'raster-opacity', palette.rasterOpacity)
        map.setPaintProperty(layer.id, 'raster-saturation', palette.rasterSaturation)
        map.setPaintProperty(layer.id, 'raster-contrast', palette.rasterContrast)
      } else if (layer.type === 'hillshade') {
        map.setPaintProperty(layer.id, 'hillshade-exaggeration', palette.hillshadeExaggeration)
        map.setPaintProperty(layer.id, 'hillshade-shadow-color', palette.hillshadeShadow)
      } else if (layer.type === 'symbol') {
        if (/poi|transit/.test(tags)) {
          map.setLayoutProperty(layer.id, 'visibility', 'none')
          continue
        }
        // Place names follow the English interface: one Latin name, no second
        // line in the local script.
        if (layer.id.startsWith('label_')) {
          map.setLayoutProperty(layer.id, 'text-field', [
            'coalesce',
            ['get', 'name:en'],
            ['get', 'name:latin'],
            ['get', 'name'],
          ] as never)
        }
        const isWater = /water|marine|ocean/.test(tags)
        map.setPaintProperty(layer.id, 'text-color', isWater ? palette.labelWater : palette.labelLand)
        map.setPaintProperty(layer.id, 'text-halo-color', palette.labelHalo)
        map.setPaintProperty(layer.id, 'text-halo-width', 1.2)
      }
    } catch {
      // A few provider layers reject paint overrides; skip them.
    }
  }

  // Job layers are created once, so restyle them alongside the basemap.
  setPaint(map, 'job-points', 'circle-color', palette.pointFill)
  setPaint(map, 'job-points', 'circle-stroke-color', palette.pointStroke)
  setPaint(map, 'job-selected', 'circle-color', palette.selectedFill)
  setPaint(map, 'job-selected', 'circle-opacity', palette.selectedOpacity)
  setPaint(map, 'job-selected', 'circle-stroke-color', palette.selectedStroke)
}

function addJobLayers(map: maplibregl.Map, palette: MapPalette) {
  // One dot per job. No clustering: a visitor sees every role at its own place,
  // and jobs that share a point are spread out before they reach the map.
  map.addSource(JOBS_SOURCE, {
    type: 'geojson',
    data: EMPTY,
    promoteId: 'id',
  })

  map.addLayer({
    id: 'job-glow',
    type: 'circle',
    source: JOBS_SOURCE,
    paint: {
      'circle-radius': 13,
      'circle-color': '#c6ff3f',
      // The city cards speak for the world view; dots fade in as the visitor zooms.
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 4.6, 0, 5.6, 0.14],
      'circle-blur': 1,
    },
  })

  map.addLayer({
    id: 'job-points',
    type: 'circle',
    source: JOBS_SOURCE,
    paint: {
      'circle-radius': 6,
      'circle-color': palette.pointFill,
      'circle-stroke-color': palette.pointStroke,
      'circle-stroke-width': 2,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3.6, 0, 5, 1],
    },
  })

  map.addLayer({
    id: 'job-selected',
    type: 'circle',
    source: JOBS_SOURCE,
    filter: ['==', ['get', 'id'], ''],
    paint: {
      'circle-radius': 11,
      'circle-color': palette.selectedFill,
      'circle-opacity': palette.selectedOpacity,
      'circle-stroke-color': palette.selectedStroke,
      'circle-stroke-width': 2.5,
    },
  })
}

export default function MapView({
  jobs,
  selectedJobId,
  onSelectJob,
  onOpenCity,
  onViewportChange,
  focus,
  loading,
  theme,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [ready, setReady] = useState(false)
  const cityCards = useRef<CityCard[]>([])
  const layoutRef = useRef<() => void>(() => {})
  /** "country" on the zoomed-out map, "city" when a country fills the view. */
  const [scope, setScope] = useState<CardScope>('country')
  /** True while the map is the flat world view used on large screens. */
  const flatRef = useRef(false)

  const selectRef = useRef(onSelectJob)
  const openCityRef = useRef(onOpenCity)
  const viewportRef = useRef(onViewportChange)
  const jobsRef = useRef(jobs)
  const themeRef = useRef(theme)
  useEffect(() => {
    selectRef.current = onSelectJob
    openCityRef.current = onOpenCity
    viewportRef.current = onViewportChange
    jobsRef.current = jobs
    themeRef.current = theme
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const flat = container.clientWidth >= FLAT_MIN_WIDTH
    flatRef.current = flat
    const map = new maplibregl.Map({
      container,
      style: STYLE_URL,
      center: flat ? OPENING_CENTER : GLOBE_CENTER,
      zoom: flat
        ? openingZoomFor(container.clientWidth, container.clientHeight)
        : globeZoomFor(container.clientWidth, container.clientHeight),
      minZoom: 0,
      maxZoom: 18,
      // A globe can be tilted far enough to see the horizon; a flat map stays flat.
      maxPitch: flat ? 0 : 85,
      attributionControl: false,
      // Drag spins the globe. The flat map has no rotation to drag.
      dragRotate: !flat,
      // Copies of the flat world would only repeat continents on a wide screen.
      renderWorldCopies: !flat,
      // Tiles and markers appear as soon as they arrive; a fade only delays them.
      fadeDuration: 0,
    })
    mapRef.current = map

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    // The filter card floats over the top-right corner, so the scale lives
    // with the zoom buttons instead of hiding behind the card.
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 96, unit: 'metric' }), 'bottom-right')
    if (!flat) map.touchZoomRotate.enableRotation()

    // Home view: the busiest region, framed on a wide screen and as a sphere
    // on a phone. It comes back after a resize as long as the visitor has not
    // zoomed in on a place.
    let worldFit = 0
    const goHome = () => {
      if (flatRef.current) {
        map.jumpTo({
          center: OPENING_CENTER,
          zoom: openingZoomFor(container.clientWidth, container.clientHeight),
        })
      } else {
        map.jumpTo({
          center: GLOBE_CENTER,
          zoom: globeZoomFor(container.clientWidth, container.clientHeight),
        })
      }
      worldFit = map.getZoom()
    }

    // When the window changes size, keep the whole world in frame as long as
    // the visitor has not zoomed in on a place. Crossing the wide-screen limit
    // swaps the globe for the flat map and back.
    const onResize = () => {
      const nowFlat = container.clientWidth >= FLAT_MIN_WIDTH
      if (nowFlat !== flatRef.current) {
        flatRef.current = nowFlat
        map.setProjection({ type: nowFlat ? 'mercator' : 'globe' })
        map.setMaxPitch(nowFlat ? 0 : 85)
        if (nowFlat) map.dragRotate.disable()
        else map.dragRotate.enable()
        // The flat map has no horizon, so its sky is not drawn.
        if (nowFlat) map.jumpTo({ pitch: 0, bearing: 0 })
        else map.setSky(SKY[themeRef.current])
        goHome()
        return
      }
      if (map.getZoom() <= worldFit + 0.01) goHome()
    }
    map.on('resize', onResize)

    let moveTimer: number | undefined
    const emitViewport = () => {
      window.clearTimeout(moveTimer)
      moveTimer = window.setTimeout(() => viewportRef.current(readViewport(map)), 180)
    }

    map.on('load', () => {
      const palette = MAP_PALETTES[themeRef.current]
      // Large screens show the flat world; small ones show the sphere.
      map.setProjection({ type: flatRef.current ? 'mercator' : 'globe' })
      if (!flatRef.current) map.setSky(SKY[themeRef.current])
      addJobLayers(map, palette)
      applyJoboraTheme(map, palette)
      worldFit = map.getZoom()
      setScope(map.getZoom() < COUNTRY_CARD_MAX_ZOOM ? 'country' : 'city')
      setReady(true)
      viewportRef.current(readViewport(map))
    })
    map.on('moveend', emitViewport)

    // City cards overlap when several cities sit close together; this keeps the
    // busiest cards and hides the rest until the visitor zooms in.
    let layoutFrame = 0
    const scheduleLayout = () => {
      if (layoutFrame) return
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0
        // Crossing the limit swaps country cards for city cards and back.
        const next: CardScope = map.getZoom() < COUNTRY_CARD_MAX_ZOOM ? 'country' : 'city'
        setScope((prev) => (prev === next ? prev : next))
        layoutRef.current()
      })
    }
    map.on('move', scheduleLayout)
    map.on('zoom', scheduleLayout)

    map.on('click', 'job-points', (event) => {
      const feature = event.features?.[0]
      const id = feature?.properties?.id as string | undefined
      if (!id) return
      const job = jobsRef.current.find((entry) => entry.id === id)
      if (job) selectRef.current(job)
    })

    for (const layer of ['job-points']) {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = ''
      })
    }

    map.on('error', (event) => {
      const message = event.error?.message ?? ''
      if (/style|tile|network|fetch/i.test(message)) {
        console.warn('[jobora] map resource error:', message)
      }
    })

    return () => {
      map.off('resize', onResize)
      map.off('move', scheduleLayout)
      map.off('zoom', scheduleLayout)
      cancelAnimationFrame(layoutFrame)
      window.clearTimeout(moveTimer)
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  // Day/night switch: repaint the basemap, the sky and the job markers in place.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    applyJoboraTheme(map, MAP_PALETTES[theme])
    if (!flatRef.current) map.setSky(SKY[theme])
  }, [theme, ready])

  const collection = useMemo<FeatureCollection<Point>>(() => {
    const features: FeatureCollection<Point>['features'] = []
    // Jobs that share one point would hide each other, so they are laid out on
    // a small spiral around it. Each job keeps its own dot near its own city.
    const shared = new Map<string, Job[]>()
    for (const job of jobs) {
      if (job.lat === null || job.lng === null) continue
      const key = `${job.lat.toFixed(4)},${job.lng.toFixed(4)}`
      const list = shared.get(key)
      if (list) list.push(job)
      else shared.set(key, [job])
    }

    const add = (job: Job, lng: number, lat: number) => {
      features.push({
        type: 'Feature',
        id: job.id,
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: {
          id: job.id,
          title: job.title,
          company: job.company,
          city: job.city,
          country: job.country,
          salary: job.salary,
          employmentType: job.employmentType,
          workArrangement: job.workArrangement,
        },
      })
    }

    for (const list of shared.values()) {
      const first = list[0]
      if (list.length === 1) {
        add(first, first.lng as number, first.lat as number)
        continue
      }
      const lat = first.lat as number
      const lng = first.lng as number
      const radius = Math.min(
        SHARED_POINT_MAX_SPREAD,
        SHARED_POINT_SPREAD * Math.sqrt(list.length),
      )
      // Longitude degrees are shorter away from the equator, so widen them.
      const lngScale = 1 / Math.max(0.25, Math.cos((lat * Math.PI) / 180))
      list.forEach((job, index) => {
        const angle = index * GOLDEN_ANGLE
        const distance = radius * Math.sqrt((index + 1) / list.length)
        add(job, lng + distance * Math.cos(angle) * lngScale, lat + distance * Math.sin(angle))
      })
    }

    return { type: 'FeatureCollection', features }
  }, [jobs])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const source = map.getSource(JOBS_SOURCE) as maplibregl.GeoJSONSource | undefined
    if (!source) return
    source.setData(collection)
  }, [collection, ready])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    map.setFilter('job-selected', ['==', ['get', 'id'], selectedJobId ?? ''])
  }, [selectedJobId, ready])

  const cityGroups = useMemo(
    () => (scope === 'country' ? groupJobsByCountry(jobs) : groupJobsByCity(jobs)),
    [jobs, scope],
  )

  /**
   * Cards sit on their own place, but a crowded place cannot hold them all.
   * Where cards would land on top of each other, the card with the most roles
   * stays and the lighter ones wait for a closer zoom. A card outside the
   * frame, or on the far side of the globe, is hidden.
   */
  const layoutCards = () => {
    const map = mapRef.current
    if (!map || cityCards.current.length === 0) return
    const tooClose = map.getZoom() > CITY_CARD_MAX_ZOOM
    const canvas = map.getCanvas()
    const viewWidth = canvas.clientWidth
    const viewHeight = canvas.clientHeight
    const margin = 6
    const placed: { left: number; top: number; right: number; bottom: number }[] = []

    // Busiest first, so the card that matters most wins a crowded point.
    for (const card of [...cityCards.current].sort((a, b) => b.group.count - a.group.count)) {
      const point = map.project(card.marker.getLngLat())
      const width = card.width || card.element.offsetWidth || 150
      const height = card.height || card.element.offsetHeight || 52
      const inside =
        point.x - width / 2 >= margin &&
        point.x + width / 2 <= viewWidth - margin &&
        point.y - height / 2 >= margin &&
        point.y + height / 2 <= viewHeight - margin
      // MapLibre marks a marker hidden by the globe.
      const covered = card.element.classList.contains('maplibregl-marker-covered')
      const box = {
        left: point.x - width / 2 - CARD_GAP,
        top: point.y - height / 2 - CARD_GAP,
        right: point.x + width / 2 + CARD_GAP,
        bottom: point.y + height / 2 + CARD_GAP,
      }
      const crowded = placed.some(
        (other) =>
          box.left < other.right &&
          box.right > other.left &&
          box.top < other.bottom &&
          box.bottom > other.top,
      )
      const hidden = tooClose || !inside || covered || crowded
      card.element.classList.toggle('is-culled', hidden)
      if (!hidden) placed.push(box)
      card.element.style.setProperty('--card-ox', '0px')
      card.element.style.setProperty('--card-oy', '0px')
    }
  }

  useEffect(() => {
    layoutRef.current = layoutCards
  })

  // Build one card per city. Markers move with the map for free, and the
  // four-corner round shell is CSS only, so no WebGL work is added.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    for (const card of cityCards.current) card.marker.remove()
    cityCards.current = []

    // Cards with the fewest roles are added first, so busy cards draw on top.
    for (const group of [...cityGroups].reverse()) {
      const label = jobCountLabel(group.count)
      const element = document.createElement('button')
      element.type = 'button'
      // Cards start hidden; the first layout pass shows the ones that fit.
      element.className = 'city-card is-culled'
      element.dataset.city = group.key
      element.title =
        group.scope === 'country' ? `${group.name} · ${label}` : `${group.name}, ${group.country} · ${label}`
      element.setAttribute('aria-label', `${group.name}, ${label}. Open the job list.`)

      const pill = document.createElement('span')
      pill.className = 'city-card-pill'

      const photo = document.createElement('img')
      photo.className = 'city-card-photo'
      photo.src = group.photo
      photo.alt = ''
      photo.width = 36
      photo.height = 36
      photo.decoding = 'async'
      photo.loading = 'lazy'

      const body = document.createElement('span')
      body.className = 'city-card-body'
      const name = document.createElement('span')
      name.className = 'city-card-name'
      name.textContent = group.name
      const count = document.createElement('span')
      count.className = 'city-card-count'
      count.textContent = label
      body.appendChild(name)
      body.appendChild(count)

      pill.appendChild(photo)
      pill.appendChild(body)
      element.appendChild(pill)

      // The card opens the city's job list instead of moving the camera, so a
      // visitor can read the roles without losing the view of the globe.
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        openCityRef.current(group)
      })

      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([group.lng, group.lat])
        .addTo(map)

      cityCards.current.push({ marker, element, group, width: 0, height: 0 })
    }

    const measure = requestAnimationFrame(() => {
      for (const card of cityCards.current) {
        card.width = card.element.offsetWidth
        card.height = card.element.offsetHeight
      }
      layoutRef.current()
    })

    return () => {
      cancelAnimationFrame(measure)
      for (const card of cityCards.current) card.marker.remove()
      cityCards.current = []
    }
  }, [cityGroups, ready])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !focus) return
    map.easeTo({ center: [focus.lng, focus.lat], zoom: focus.zoom, duration: 900 })
  }, [focus, ready])

  return (
    <div className="map-stage">
      <div className="map" ref={containerRef} aria-label="Global map of open jobs" role="application" />

      <div className="map-credit">
        ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>{' '}
        contributors · Tiles by{' '}
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>
        ·{' '}
        <a href="https://maplibre.org" target="_blank" rel="noreferrer">
          MapLibre
        </a>
      </div>

      {loading && (
        <div className="map-loading" role="status">
          <span className="spinner" />
          Updating map
        </div>
      )}

      {!loading && jobs.length === 0 && (
        <div className="map-empty" role="status">
          <span className="map-empty-icon" aria-hidden="true">
            <MapPinOff size={18} />
          </span>
          <span className="map-empty-copy">
            <strong>No open roles in this area</strong>
            <span>Pan the map or clear a filter to see more jobs.</span>
          </span>
        </div>
      )}
    </div>
  )
}
