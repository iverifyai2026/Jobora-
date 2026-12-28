-- City positions for roles whose feed gives a city but no coordinates.
--
-- This file only creates the table. The data is public GeoNames data and it is
-- loaded by a script, so it can be refreshed without editing SQL:
--
--   node ingest/cityPoints.ts
--
-- `jobora_api_jobs` then gives a role with no latitude and longitude the centre
-- of its city, and labels it `city-record` so the interface can say where the
-- position came from.

create schema if not exists jobora;

create table if not exists jobora.city_points (
  name text not null,
  country text not null,
  lat double precision not null,
  lng double precision not null,
  population integer not null default 0,
  primary key (name, country)
);

create index if not exists city_points_name on jobora.city_points (name);

alter table jobora.city_points enable row level security;
