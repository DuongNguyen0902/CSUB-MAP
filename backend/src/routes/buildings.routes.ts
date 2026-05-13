import { Router } from "express"
import { prisma } from "../prisma"

export const buildingsRouter = Router()

function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
) {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180

  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)

  const lat1 = toRad(aLat)
  const lat2 = toRad(bLat)

  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  return R * c
}

// GET /api/buildings/nearest?lat=35.123&lng=-119.123
buildingsRouter.get("/nearest", async (req, res) => {
  const lat = Number(req.query.lat)
  const lng = Number(req.query.lng)

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ message: "lat and lng are required" })
  }

  try {
    const buildings = await prisma.building.findMany({
      select: {
        id: true,
        slug: true,
        name: true,
        aliases: true,
        campus: true,
        centerLat: true,
        centerLng: true,
      },
    })

    if (!buildings.length) {
      return res.json({ item: null })
    }

    let nearest: null | {
      id: string
      slug: string
      name: string
      aliases: string[]
      campus: string
      center: { lat: number; lng: number }
      distanceMeters: number
    } = null

    for (const b of buildings) {
      const distance = haversineMeters(lat, lng, b.centerLat, b.centerLng)

      if (!nearest || distance < nearest.distanceMeters) {
        nearest = {
          id: b.id,
          slug: b.slug,
          name: b.name,
          aliases: b.aliases,
          campus: b.campus,
          center: {
            lat: b.centerLat,
            lng: b.centerLng,
          },
          distanceMeters: distance,
        }
      }
    }

    return res.json({ item: nearest })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ message: "Failed to find nearest building" })
  }
})

// GET /api/buildings?q=lib
buildingsRouter.get("/", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : ""

  try {
    if (!q) {
      const buildings = await prisma.building.findMany({
        orderBy: { name: "asc" },
        take: 200,
        select: {
          id: true,
          slug: true,
          name: true,
          aliases: true,
          campus: true,
          centerLat: true,
          centerLng: true,
        },
      })
      return res.json(buildings)
    }

    const buildings = await prisma.building.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { slug: { contains: q, mode: "insensitive" } },
          { aliases: { has: q } },
        ],
      },
      orderBy: { name: "asc" },
      take: 20,
      select: {
        id: true,
        slug: true,
        name: true,
        aliases: true,
        campus: true,
        centerLat: true,
        centerLng: true,
      },
    })

    return res.json(buildings)
  } catch (e) {
    console.error(e)
    return res.status(500).json({ message: "Failed to load buildings" })
  }
})