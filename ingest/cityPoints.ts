/**
 * City positions for the map.
 *
 * Some job feeds publish a city name but no latitude and longitude. The map
 * still has to show those roles, so this script loads the free GeoNames city
 * list into `jobora.city_points`, and `jobora_api_jobs` uses it: a role with no
 * coordinates takes the position of its city.
 *
 *   node ingest/cityPoints.ts
 *
 * The list is GeoNames "cities15000": every city with more than 15,000 people,
 * about 34,000 places. It is public data (Creative Commons Attribution 4.0),
 * so the map credits GeoNames next to OpenStreetMap. Nothing is invented: the
 * position is the city's own centre, never a guess.
 *
 * Environment:
 *   SUPABASE_DB_URL   session pooler connection string, as for `npm run mirror`
 */

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import pg from 'pg'

const SOURCE = 'https://download.geonames.org/export/dump/cities15000.zip'
const ZIP_PATH = '/tmp/jobora-cities15000.zip'
const BATCH = 5_000

type City = { name: string; country: string; lat: number; lng: number; population: number }

function loadEnvFiles(): void {
  for (const file of ['.env', '.env.local']) {
    try {
      process.loadEnvFile?.(file)
    } catch {
      // The variable may come from the real environment instead.
    }
  }
}

function connectionString(): string {
  const raw = (process.env.SUPABASE_DB_URL ?? '').trim()
  if (!raw) {
    throw new Error(
      'SUPABASE_DB_URL is not set. Add it under Settings → Project settings → Secrets ' +
        '(or export it in the shell); never commit it to the repository.',
    )
  }
  return raw
}

async function download(): Promise<string> {
  const response = await fetch(SOURCE)
  if (!response.ok) throw new Error(`GeoNames download failed: ${response.status}`)
  writeFileSync(ZIP_PATH, Buffer.from(await response.arrayBuffer()))
  // The dump ships as a zip with one tab-separated text file.
  return execFileSync('unzip', ['-p', ZIP_PATH, 'cities15000.txt'], {
    maxBuffer: 128 * 1024 * 1024,
  }).toString()
}

/** Parse the dump and keep the busiest place for every city name and country. */
function parse(text: string): City[] {
  const byKey = new Map<string, City>()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const parts = line.split('\t')
    // geonameid, name, ascii name, alternates, lat, lng, ..., country code (8), ..., population (14)
    const lat = Number(parts[4])
    const lng = Number(parts[5])
    const country = (parts[8] ?? '').toUpperCase()
    const population = Number(parts[14] ?? 0)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !country) continue
    for (const name of new Set([parts[1], parts[2]].filter(Boolean))) {
      const key = `${name.trim().toLowerCase()}|${country}`
      const kept = byKey.get(key)
      if (!kept || population > kept.population) {
        byKey.set(key, {
          name: name.trim().toLowerCase(),
          country,
          lat,
          lng,
          population: Number.isFinite(population) ? population : 0,
        })
      }
    }
  }
  return [...byKey.values()]
}

const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS jobora;
CREATE TABLE IF NOT EXISTS jobora.city_points (
  name text NOT NULL,
  country text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  population integer NOT NULL DEFAULT 0,
  PRIMARY KEY (name, country)
);
CREATE INDEX IF NOT EXISTS city_points_name ON jobora.city_points (name);
ALTER TABLE jobora.city_points ENABLE ROW LEVEL SECURITY;
`

async function main(): Promise<void> {
  loadEnvFiles()
  console.log('reading the GeoNames city list')
  const cities = parse(await download())
  console.log(`${cities.length} city positions`)

  const client = new pg.Client({ connectionString: connectionString(), ssl: { rejectUnauthorized: false } })
  await client.connect()
  try {
    await client.query(SCHEMA)
    for (let start = 0; start < cities.length; start += BATCH) {
      const batch = cities.slice(start, start + BATCH)
      await client.query(
        `INSERT INTO jobora.city_points (name, country, lat, lng, population)
         SELECT * FROM unnest($1::text[], $2::text[], $3::float8[], $4::float8[], $5::int[])
         ON CONFLICT (name, country) DO UPDATE
           SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, population = EXCLUDED.population`,
        [
          batch.map((city) => city.name),
          batch.map((city) => city.country),
          batch.map((city) => city.lat),
          batch.map((city) => city.lng),
          batch.map((city) => city.population),
        ],
      )
    }
    const { rows } = await client.query<{ count: string }>('SELECT count(*) FROM jobora.city_points')
    console.log(`stored ${rows[0].count} city positions`)
  } finally {
    await client.end()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
