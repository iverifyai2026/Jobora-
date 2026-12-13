import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import type { Job } from '../data/jobs'
import { groupJobsByCity, jobCountLabel } from '../lib/cityCards'
import type { CityGroup } from '../lib/cityCards'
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

/** Cards drawn at the same time. Enough to read the map, few enough to stay calm. */
const MAX_VISIBLE_CARDS = 16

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
  clusterStroke: string
  clusterInk: string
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
    clusterStroke: 'rgba(198, 255, 63, 0.35)',
    clusterInk: '#0a1206',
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
    clusterStroke: 'rgba(78, 122, 22, 0.3)',
    clusterInk: '#0a1206',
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
  setPaint(map, 'job-clusters', 'circle-stroke-color', palette.clusterStroke)
  setPaint(map, 'job-cluster-count', 'text-color', palette.clusterInk)
  setPaint(map, 'job-selected', 'circle-color', palette.selectedFill)
  setPaint(map, 'job-selected', 'circle-opacity', palette.selectedOpacity)
  setPaint(map, 'job-selected', 'circle-stroke-color', palette.selectedStroke)
}

function addJobLayers(map: maplibregl.Map, palette: MapPalette) {
  map.addSource(JOBS_SOURCE, {
    type: 'geojson',
    data: EMPTY,
    cluster: true,
    clusterRadius: 48,
    clusterMaxZoom: 12,
    promoteId: 'id',
  })

  map.addLayer({
    id: 'job-glow',
    type: 'circle',
    source: JOBS_SOURCE,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-radius': 13,
      'circle-color': '#c6ff3f',
      // The city cards speak for the world view; dots fade in as the visitor zooms.
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 4.6, 0, 5.6, 0.14],
      'circle-blur': 1,
    },
  })

  map.addLayer({
    id: 'job-clusters',
    type: 'circle',
    source: JOBS_SOURCE,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': ['step', ['get', 'point_count'], '#c6ff3f', 12, '#a8f52a', 60, '#7fdc14'],
      'circle-radius': ['step', ['get', 'point_count'], 16, 12, 20, 60, 26],
      // The city cards already say how busy a place is, so the cluster bubbles
      // wait until the cards have stepped aside.
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 5.4, 0, 6.4, 0.92],
      'circle-stroke-color': palette.clusterStroke,
      'circle-stroke-width': 6,
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 5.4, 0, 6.4, 0.25],
    },
  })

  map.addLayer({
    id: 'job-cluster-count',
    type: 'symbol',
    source: JOBS_SOURCE,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-size': 12,
      'text-font': ['Noto Sans Bold'],
      'text-allow-overlap': true,
    },
    paint: {
      'text-color': palette.clusterInk,
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.4, 0, 6.4, 1],
    },
  })

  map.addLayer({
    id: 'job-points',
    type: 'circle',
    source: JOBS_SOURCE,
    filter: ['!', ['has', 'point_count']],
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
        layoutRef.current()
      })
    }
    map.on('move', scheduleLayout)
    map.on('zoom', scheduleLayout)

    map.on('click', 'job-clusters', (event) => {
      const feature = event.features?.[0]
      if (!feature) return
      const clusterId = feature.properties?.cluster_id as number | undefined
      const coordinates = (feature.geometry as Point).coordinates as [number, number]
      if (clusterId === undefined) return
      const source = map.getSource(JOBS_SOURCE) as maplibregl.GeoJSONSource
      source.getClusterExpansionZoom(clusterId).then((zoom) => {
        map.easeTo({ center: coordinates, zoom, duration: 500 })
      })
    })

    map.on('click', 'job-points', (event) => {
      const feature = event.features?.[0]
      const id = feature?.properties?.id as string | undefined
      if (!id) return
      const job = jobsRef.current.find((entry) => entry.id === id)
      if (job) selectRef.current(job)
    })

    for (const layer of ['job-clusters', 'job-points']) {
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
    for (const job of jobs) {
      if (job.lat === null || job.lng === null) continue
      features.push({
        type: 'Feature',
        id: job.id,
        geometry: { type: 'Point', coordinates: [job.lng, job.lat] },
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

  const cityGroups = useMemo(() => groupJobsByCity(jobs), [jobs])

  /**
   * Keep the busiest city cards that fit: no overlap, no card cut by the edge
   * of the map, and never more than MAX_VISIBLE_CARDS at once. The rest wait
   * hidden and appear when the globe turns their way.
   */
  const layoutCards = () => {
    const map = mapRef.current
    if (!map || cityCards.current.length === 0) return
    const tooClose = map.getZoom() > CITY_CARD_MAX_ZOOM
    // On the globe (mobile and small tablets) every card in the visible part
    // of the sphere stays on screen; only the far side of the globe is hidden.
    const showAllOnGlobe = !flatRef.current
    const canvas = map.getCanvas()
    const viewWidth = canvas.clientWidth
    const viewHeight = canvas.clientHeight
    const margin = 6
    // The filter card floats over the map. A card under it would peek through
    // the gaps between the chips, so keep the whole band clear.
    const bar = document.querySelector('.filterbar')
    const barBottom = bar
      ? bar.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 8
      : 0
    const placed: Array<{ left: number; right: number; top: number; bottom: number }> = []
    const byCount = [...cityCards.current].sort((a, b) => b.group.count - a.group.count)
    // The note, the legend and the credits float over the bottom edge, so a
    // card there would sit behind them.
    const canvasBox = canvas.getBoundingClientRect()
    const bottomLimit = ['.data-note', '.map-legend', '.map-credit']
      .map((selector) => document.querySelector(selector))
      .reduce((limit, element) => {
        if (!element) return limit
        return Math.min(limit, element.getBoundingClientRect().top - canvasBox.top - 8)
      }, viewHeight - margin)

    // On the globe every card in view stays visible. Cards that sit on top of
    // each other are nudged apart so they keep their city's place instead of
    // piling up, while never leaving the visible part of the sphere.
    const nudgeRadii = [0, 14, 28, 42]
    const nudgeAngles = [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (deg * Math.PI) / 180)

    for (const card of byCount) {
      const point = map.project(card.marker.getLngLat())
      const width = card.width || card.element.offsetWidth || 150
      const height = card.height || card.element.offsetHeight || 52

      let chosenOx = 0
      let chosenOy = 0
      let chosenBox = {
        left: point.x - width / 2,
        right: point.x + width / 2,
        top: point.y - height / 2,
        bottom: point.y + height / 2,
      }
      let resolved = false

      if (showAllOnGlobe) {
        outer: for (const radius of nudgeRadii) {
          const angles = radius === 0 ? [0] : nudgeAngles
          for (const angle of angles) {
            const ox = radius === 0 ? 0 : Math.round(Math.cos(angle) * radius)
            const oy = radius === 0 ? 0 : Math.round(Math.sin(angle) * radius)
            const box = {
              left: point.x - width / 2 + ox,
              right: point.x + width / 2 + ox,
              top: point.y - height / 2 + oy,
              bottom: point.y + height / 2 + oy,
            }
            const inside =
              box.left >= margin &&
              box.right <= viewWidth - margin &&
              box.top >= Math.max(margin, barBottom) &&
              box.bottom <= Math.min(viewHeight - margin, bottomLimit)
            const overlaps = placed.some(
              (other) =>
                box.left < other.right + 8 &&
                box.right + 8 > other.left &&
                box.top < other.bottom + 6 &&
                box.bottom + 6 > other.top,
            )
            if (inside && !overlaps) {
              chosenOx = ox
              chosenOy = oy
              chosenBox = box
              resolved = true
              break outer
            }
          }
        }
        if (!resolved) {
          // Nothing fits without overlap. Keep the card at its city and let it
          // show anyway, so every city keeps its own place on the map. The
          // overlap is brief: the visitor can zoom out a step and the cards
          // fall back into their own spots.
          chosenOx = 0
          chosenOy = 0
          chosenBox = {
            left: point.x - width / 2,
            right: point.x + width / 2,
            top: point.y - height / 2,
            bottom: point.y + height / 2,
          }
        }
      } else {
        // A wide screen shows a flat map, so the visitor reads the cards at
        // the true city positions. No offset there.
        chosenBox = {
          left: point.x - width / 2,
          right: point.x + width / 2,
          top: point.y - height / 2,
          bottom: point.y + height / 2,
        }
      }

      const box = chosenBox
      const inside =
        box.left >= margin &&
        box.right <= viewWidth - margin &&
        box.top >= Math.max(margin, barBottom) &&
        box.bottom <= Math.min(viewHeight - margin, bottomLimit)
      const overlaps = showAllOnGlobe
        ? false
        : placed.some(
            (other) =>
              box.left < other.right + 8 &&
              box.right + 8 > other.left &&
              box.top < other.bottom + 6 &&
              box.bottom + 6 > other.top,
          )
      // MapLibre marks a marker hidden by the globe; it must not take a slot.
      const covered = card.element.classList.contains('maplibregl-marker-covered')
      const show =
        !tooClose &&
        inside &&
        !overlaps &&
        !covered &&
        (showAllOnGlobe || placed.length < MAX_VISIBLE_CARDS)
      card.element.classList.toggle('is-culled', !show)
      // Keep the card visually near its city while avoiding overlap.
      card.element.style.setProperty('--card-ox', `${chosenOx}px`)
      card.element.style.setProperty('--card-oy', `${chosenOy}px`)
      if (show) placed.push(box)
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

    // Cities with the fewest roles are added first, so busy cities draw on top.
    for (const group of [...cityGroups].reverse()) {
      const label = jobCountLabel(group.count)
      const element = document.createElement('button')
      element.type = 'button'
      // Cards start hidden; the first layout pass shows the ones that fit.
      element.className = 'city-card is-culled'
      element.dataset.city = group.key
      element.title = `${group.name}, ${group.country} · ${label}`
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
        <div className="map-empty">
          <strong>No open roles in this area</strong>
          <span>Pan the map or clear a filter to see more jobs.</span>
        </div>
      )}
    </div>
  )
}
