// Generates matching map and globe coordinates from geographic boundaries.

import {
  geoBounds,
  geoContains,
  geoEquirectangular,
  geoPath,
} from 'd3-geo'
import { feature } from 'topojson-client'
import worldData from 'world-atlas/countries-110m.json'

type Point3 = [number, number, number]

export interface ParticleData {
  mapPositions: Float32Array
  globePositions: Float32Array
  sizes: Float32Array
  count: number
}

const topology = worldData as unknown as Parameters<typeof feature>[0]

const countries = feature(
  topology,
  topology.objects.countries
)

const land = countries.type === 'FeatureCollection'
  ? countries.features
  : [countries]

const landMaskWidth = 1440
const landMaskHeight = 720

function createLandMask(): Uint8ClampedArray | null {
  if (typeof OffscreenCanvas === 'undefined') return null

  const canvas = new OffscreenCanvas(landMaskWidth, landMaskHeight)
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Unable to create the world particle land mask')
  }

  const projection = geoEquirectangular()
    .scale(landMaskWidth / (2 * Math.PI))
    .translate([landMaskWidth / 2, landMaskHeight / 2])

  context.beginPath()
  geoPath(projection, context)(countries)
  context.fill()

  return context.getImageData(
    0,
    0,
    landMaskWidth,
    landMaskHeight
  ).data
}

const landMask = createLandMask()
const landBounds = landMask
  ? null
  : land.map((country) => geoBounds(country))

function isLand(lon: number, lat: number): boolean {
  if (landMask) {
    const x = Math.max(
      0,
      Math.min(
        landMaskWidth - 1,
        Math.floor(((lon + 180) / 360) * landMaskWidth)
      )
    )
    const y = Math.max(
      0,
      Math.min(
        landMaskHeight - 1,
        Math.floor(((90 - lat) / 180) * landMaskHeight)
      )
    )

    return landMask[(y * landMaskWidth + x) * 4 + 3] > 0
  }

  if (!landBounds) {
    throw new Error('World particle land bounds are unavailable')
  }

  for (let index = 0; index < land.length; index++) {
    const [[west, south], [east, north]] = landBounds[index]
    const withinLongitude = west <= east
      ? lon >= west && lon <= east
      : lon >= west || lon <= east

    if (
      withinLongitude &&
      lat >= south &&
      lat <= north &&
      geoContains(land[index], [lon, lat])
    ) {
      return true
    }
  }

  return false
}

function toSphere(longitude: number, latitude: number, radius: number): Point3 {
  const lon = longitude * Math.PI / 180
  const lat = latitude * Math.PI / 180

  return [
    radius * Math.cos(lat) * Math.sin(lon),
    radius * Math.sin(lat),
    radius * Math.cos(lat) * Math.cos(lon),
  ]
}

export function generateWorldParticles(
  targetCount = 12000
): ParticleData {
  const map: number[] = []
  const globe: number[] = []
  const sizes: number[] = []

  const candidates: Array<[number, number]> = []

  // A deterministic grid gives a stable geographic silhouette.
  // Jitter is added only after a point has passed the land test.
  const step = Math.sqrt(64800 / (targetCount * 3.3))

  for (let lat = -85; lat <= 85; lat += step) {
    for (let lon = -180; lon <= 180; lon += step) {
      if (isLand(lon, lat)) {
        candidates.push([lon, lat])
      }
    }
  }

  // Select particles across the complete map rather than
  // concentrating them in one geographic region.
  const stride = Math.max(1, candidates.length / targetCount)

  for (
    let index = 0;
    index < candidates.length && map.length / 3 < targetCount;
    index += stride
  ) {
    const [longitude, latitude] = candidates[Math.floor(index)]

    const jitterLon = (Math.random() - 0.5) * step * 0.55
    const jitterLat = (Math.random() - 0.5) * step * 0.55

    const lon = longitude + jitterLon
    const lat = latitude + jitterLat

    if (!isLand(lon, lat)) continue

    const x = (lon / 180) * 4.9
    const y = (lat / 90) * 2.45

    // Slight depth variation creates a dimensional map.
    const z = (Math.random() - 0.5) * 0.035

    map.push(x, y, z)
    globe.push(...toSphere(lon, lat, 4.9))

    sizes.push(0.65 + Math.random() * 0.75)
  }

  return {
    mapPositions: new Float32Array(map),
    globePositions: new Float32Array(globe),
    sizes: new Float32Array(sizes),
    count: map.length / 3,
  }
}