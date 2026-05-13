import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { createStyles } from "./HomePage.styles"
import { MaterialCommunityIcons } from "@expo/vector-icons"
import { useFocusEffect, useNavigation } from "@react-navigation/native"
import { useTheme } from "../NAV/ThemeProvider"
import * as Location from "expo-location"
import MapView, { Marker, Region } from "react-native-maps"

const API_BASE = "https://ezequiel-unfractious-serafina.ngrok-free.dev"
const NEAR_BUILDING_THRESHOLD_METERS = 60

type LatLng = { latitude: number; longitude: number }
const categories = ["Library", "Housing", "Union", "Admin West"] as const


/* Type is type safety, not using to run logic but to check data type */

/* Building type using to check data of building in HOMEPAGE */
type Building = {
  id: string
  name: string
  subtitle: string
  distance: string
  icon: string
}

/* Response type from backend when search building, using to check data type of response and use in HOMEPAGE */
type PlaceResult = {
  id: string
  place_name: string
  center: [number, number]
  place_type?: string[]
  properties?: { category?: string }
  text?: string
}

/* Used for navigation to a building (from search or events) */
type NavPlace = {
  id: string
  title: string
  latitude: number
  longitude: number
}

/* Dbenvent type is data of event taken from backend, using to check data type of event and use in HOMEPAGE */
type DbEvent = {
  id: string
  title: string
  organization: string
  startAt: string
  endAt: string
  roomNote: string | null
  building: {
    id: string
    name: string
    slug: string
    centerLat: number
    centerLng: number
  }
}

/* EventCards type is data of event after mapping from DbEvent, using to check data type of event card and use in HOMEPAGE */
type EventCards = {
  id: string
  title: string
  department?: string
  time: string
  location: string
  icon?: string
  isLive: boolean
  navPlace: NavPlace
}

/* NearestBuildingResponse type is response from backend when request nearest building, using to check data type of response and use in HOMEPAGE */
type NearestBuildingResponse = {
  item?: {
    id: string
    slug: string
    name: string
    aliases?: string[]
    campus?: string
    center: {
      lat: number
      lng: number
    }
    distanceMeters?: number
  } | null
}

const buildingsData: Building[] = [
  { id: "fav_library", name: "Library", subtitle: "Main Campus Library", distance: "—", icon: "📚" },
  { id: "fav_union", name: "Student Union", subtitle: "Student Union", distance: "—", icon: "🍽️" },
  { id: "fav_sci3", name: "SCIENCE 3", subtitle: "NSME", distance: "—", icon: "🔬" },
  { id: "fav_gym", name: "Campus Gym", subtitle: "Fitness Center", distance: "—", icon: "🏋️‍♂️" },
]

// Formats a number to always have 2 digits(5 → "05")
function pad2(n: number) {
  return String(n).padStart(2, "0")
}

// Formats a Start Date object in form of "YYYY-MM-DD"
function toYYYYMMDD(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

// Converst date data string
function localYYYYMMDD(input: string | Date) {
  const d = typeof input === "string" ? new Date(input) : input
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

// Transform "2026-04-05T09:05:00Z" to "9:05 AM - 11:30 AM"
function formatTimeLabel(startIso: string, endIso: string) {
  const s = new Date(startIso)
  const e = new Date(endIso)

  const fmt = (d: Date) => {
    let h = d.getHours()
    const m = d.getMinutes()
    const ampm = h >= 12 ? "PM" : "AM"
    h = h % 12
    if (h === 0) h = 12
    return `${h}:${pad2(m)} ${ampm}`
  }

  return `${fmt(s)} - ${fmt(e)}`
}

// Check if current time is between startIso and endIso
function isLiveNow(startIso: string, endIso: string) {
  const now = Date.now()
  const s = new Date(startIso).getTime()
  const e = new Date(endIso).getTime()
  return now >= s && now <= e
}

// Pick an emoji icon based on organization name, using simple keyword matching
function pickIconForOrg(org?: string) {
  const o = (org ?? "").toLowerCase()
  if (o.includes("gym") || o.includes("rec")) return "🏋️‍♂️"
  if (o.includes("art")) return "🎨"
  if (o.includes("cs") || o.includes("tech") || o.includes("engineering")) return "💻"
  if (o.includes("data")) return "📊"
  if (o.includes("yoga")) return "🧘‍♀️"
  return "🎟️"
}

// Haversine formula to calculate distance in meters between two lat/lng points
function haversineMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180

  const dLat = toRad(b.latitude - a.latitude)
  const dLng = toRad(b.longitude - a.longitude)

  const lat1 = toRad(a.latitude)
  const lat2 = toRad(b.latitude)

  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  return R * c
}

// Format distance in meters to a human-readable string with both metric and imperial units
function formatDistance(meters: number) {
  const miles = meters / 1609.344
  if (meters < 1000) {
    return `${Math.round(meters)}m • ${miles.toFixed(1)}mi`
  }
  return `${(meters / 1000).toFixed(1)}km • ${miles.toFixed(1)}mi`
}

// Calculate distance in meters between two lat/lng points using the haversine formula
function distanceMeters(a: LatLng, b: LatLng) {
  return haversineMeters(a, b)
}

export function HomePage() {
  //take page navigation then navigate to jump to that page
  const navigation = useNavigation<any>()

  // Get theme from ThemeProvider to use in styles and components
  const { theme } = useTheme()

  // Create style object using the current theme
  const styles = createStyles(theme)

  // save the category of search, default is "Library"
  const [category, setCategory] = useState<(typeof categories)[number]>("Library")

  // Save the sring in search box, default is empty string
  const [query, setQuery] = useState("")

  // Placeholder text for search input
  const placeholder = "Search for classes, buildings,..."

  //save the place user save to chose to navigate, default is null (not chose any place)
  const [selectedPlaceForDirections, setSelectedPlaceForDirections] = useState<NavPlace | null>(null)

  // save the search results from backend, default is empty array
  const [results, setResults] = useState<PlaceResult[]>([])

  // see if the app is currently searching for places, default is false
  const [searching, setSearching] = useState(false)

  // see if the search input is focused, default is false
  const [searchFocus, setSearchFocus] = useState(false)

  // save the id of selected search result, default is null (not chose any result)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Ref to store debounce timer for search input, so that we can clear it when needed to avoid unnecessary search requests, default is null (no timer).
  const debounceRef = useRef<any>(null)

  // Label to show in "You are near ___" banner, default is "..." (unknown)
  const [nearLabel, setNearLabel] = useState("...")

  // Save user's current location as latitude and longitude, default is null (unknown)
  const [userLocation, setUserLocation] = useState<LatLng | null>(null)

  // Flag to indicate whether to clear search input and results when returning from map, default is false (don't clear).
  const [clearOnReturn, setClearOnReturn] = useState(false)

  // Save today's events loaded from backend, default is empty array (no events).
  const [todayEvents, setTodayEvents] = useState<EventCards[]>([])
  
  //See if we are currently loading today's events from backend, default is false (not loading).
  const [loadingToday, setLoadingToday] = useState(false)

  // Save the id of building that is currently being loaded for routing, so that we can show loading state on that building card. Default is null (no building is loading).
  const [favRouting, setFavRouting] = useState<string | null>(null)

  // Cache of NavPlace for favorite buildings by their id, so that we don't have to fetch from backend again when user tap the same building card. Default is empty object (no cache).
  const [favPlacesById, setFavPlacesById] = useState<Record<string, NavPlace>>({})

  // Cache of distance label for favorite buildings by their id, so that we can show distance without delay. Default is empty object (no cache).
  const [favDistanceById, setFavDistanceById] = useState<Record<string, string>>({})

  // Cache of loading state for favorite buildings by their id, so that we can show loading state on building cards when we are fetching NavPlace for them. Default is empty object (no cache).
  const [favLoadingById, setFavLoadingById] = useState<Record<string, boolean>>({})

  // Reset all the state link to search
  const clearHomeSearch = useCallback(() => {
    setQuery("")
    setResults([])
    setSelectedId(null)
    setSelectedPlaceForDirections(null)
    setSearchFocus(false)
  }, [])

  // When HP is focus back, test if we need to clear the search
  useFocusEffect(
    useCallback(() => {
      if (!clearOnReturn) return
      clearHomeSearch()
      setClearOnReturn(false)
    }, [clearOnReturn, clearHomeSearch])
  )

  const searchPlaces = useCallback(async (text: string) => {
  
    // trim the search query and if it's empty, clear results and return early
    const q = text.trim()
    if (!q) {
      setResults([])
      return
    }

    try {
      // set lodading state 
      setSearching(true)

      //create URL
      const url = `${API_BASE}/api/buildings/search?q=${encodeURIComponent(q)}&limit=12`

      // fetch
      const res = await fetch(url)

      // if respone fail, clear results and return early
      if (!res.ok) {
        setResults([])
        return
      }
      // parse response data
      const data = await res.json()

      // normolize the response data to an array of items
      const rawItems = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : []

      // transform raw backend data to format frontend want
      const mapped: PlaceResult[] = rawItems.map((item: any) => ({
        id: item.id,
        place_name: item.name,
        center: [item.center?.lng ?? item.centerLng, item.center?.lat ?? item.centerLat],
        place_type: ["building"],
        text: item.name,
      }))

      setResults(
        mapped.filter(
          (item) =>
            typeof item.center?.[0] === "number" &&
            typeof item.center?.[1] === "number"
        )
      )
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }, [])
// Debounce the search input so that we don't send a search request on every keystroke, but only after user stop typing for 250ms. Also only search when the search input is focused, to avoid sending search requests when we programmatically change the query.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (searchFocus) searchPlaces(query)
    }, 250)

    return () => debounceRef.current && clearTimeout(debounceRef.current)
  }, [query, searchFocus, searchPlaces])
// When user change the search input, update the query state, clear selected search result and place for directions, but don't clear the search results yet because we will debounce the search.
  const onChangeQuery = useCallback((t: string) => {
    setQuery(t)
    setSelectedId(null)
    setSelectedPlaceForDirections(null)
  }, [])
//  Load today's events from backend, transform them to format frontend want, and save to state. Also handle loading state and error state.
  const loadTodayEvents = useCallback(async () => {
    setLoadingToday(true)
    try {
      const now = new Date()
      const y = new Date(now)
      y.setDate(now.getDate() - 1)
      const t = new Date(now)
      t.setDate(now.getDate() + 1)

      const from = toYYYYMMDD(y)
      const to = toYYYYMMDD(t)

      const url = `${API_BASE}/api/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      const res = await fetch(url)
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        Alert.alert("Error", data?.error ?? "Failed to load today's events")
        setTodayEvents([])
        return
      }

      const items: DbEvent[] = Array.isArray(data?.items) ? data.items : []
      const todayLocal = toYYYYMMDD(new Date())
      const onlyToday = items.filter((ev) => localYYYYMMDD(ev.startAt) === todayLocal)

      const mapped: EventCards[] = onlyToday.map((ev) => {
        const b = ev.building
        const room = ev.roomNote?.trim()
        const location = room ? `${b?.name ?? "Unknown"} • ${room}` : `${b?.name ?? "Unknown"}`

        return {
          id: ev.id,
          title: ev.title,
          department: ev.organization,
          time: formatTimeLabel(ev.startAt, ev.endAt),
          location,
          icon: pickIconForOrg(ev.organization),
          isLive: isLiveNow(ev.startAt, ev.endAt),
          navPlace: {
            id: b.id,
            title: b.name,
            latitude: b.centerLat,
            longitude: b.centerLng,
          },
        }
      })

      setTodayEvents(mapped)
    } catch (e: any) {
      Alert.alert("Network error", e?.message ?? "Failed to connect to server")
      setTodayEvents([])
    } finally {
      setLoadingToday(false)
    }
  }, [])
// Load today's events when the component is first mounted
  useEffect(() => {
    loadTodayEvents()
  }, [loadTodayEvents])
// When user tap an event's "Navigate There" button, navigate to map with route_to intent to that event's location, and set clearOnReturn to true so that when user come back to HP we can clear the search input and results.
  const handleNavigate = useCallback(
    (ev: EventCards) => {
      navigation.navigate("Map", {
        intent: { type: "route_to", place: ev.navPlace },
      })
      setClearOnReturn(true)
    },
    [navigation]
  )
// When user tap "View All" on events section, try to navigate to Events screen. We will try multiple possible route names and patterns to maximize the chance of finding the correct route, and if all fail we will show an alert and log the navigation state for debugging.
  const goToEvents = useCallback(() => {
    const TAB_CANDIDATES = ["Events", "Event", "EventsTab", "EventTab"]
    const SCREEN_CANDIDATES = ["EventHome", "EventsHome", "EventPage", "EventsPage"]

    const chain: any[] = []
    let cur: any = navigation as any
    while (cur) {
      chain.push(cur)
      cur = cur.getParent?.()
    }

    const tryNav = (navObj: any, fn: () => void) => {
      try {
        fn()
        return true
      } catch {
        return false
      }
    }

    for (const navObj of chain) {
      for (const name of [...TAB_CANDIDATES, ...SCREEN_CANDIDATES]) {
        const ok = tryNav(navObj, () => navObj.navigate(name))
        if (ok) return
      }
    }

    for (const navObj of chain) {
      for (const tabName of TAB_CANDIDATES) {
        for (const screenName of SCREEN_CANDIDATES) {
          const ok = tryNav(navObj, () => navObj.navigate(tabName, { screen: screenName }))
          if (ok) return
        }
      }
    }

    const root = chain[chain.length - 1]
    const state = root?.getState?.()
    Alert.alert("View All failed", "Không tìm thấy route Events. Mở console để xem routes thật.")
    console.log("ROOT NAV STATE:", JSON.stringify(state, null, 2))
  }, [navigation])
// When user tap "Go" button after selecting a place from search results, if no place is selected show an alert, otherwise navigate to map with route_to intent to the selected place, and set clearOnReturn to true so that when user come back to HP we can clear the search input and results.
  const onPressGo = useCallback(() => {
    if (!selectedPlaceForDirections) {
      Alert.alert("Pick a destination", "Search and tap a building first, then press Go.")
      return
    }

    navigation.navigate("Map", {
      intent: { type: "route_to", place: selectedPlaceForDirections },
    })

    setClearOnReturn(true)
  }, [navigation, selectedPlaceForDirections])
// When user tap "My Location" card, navigate to map with intent to show user's location, and set clearOnReturn to true so that when user come back to HP we can clear the search input and results.
  const onPressMyLocation = useCallback(() => {
    navigation.navigate("Map", { intent: { type: "my_location" } })
    setClearOnReturn(true)
  }, [navigation])
// Given a building name, fetch from backend to find the building's location and return it as a NavPlace. This is used for favorite buildings cards, because we only have the building name in the frontend, but we need latitude and longitude to navigate to that building, so we have to fetch from backend to get the location data. We will also cache the results in favPlacesById state to avoid fetching again when user tap the same building card.
  const getNavPlaceFromBuildingName = useCallback(async (name: string): Promise<NavPlace | null> => {
    try {
      const url = `${API_BASE}/api/buildings/search?q=${encodeURIComponent(name)}&limit=8`
      const res = await fetch(url)
      if (!res.ok) return null

      const data = await res.json().catch(() => ({}))
      const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : []
      if (!items.length) return null

      const needle = name.toLowerCase()
      const pick =
        items.find((x: any) => String(x?.name ?? "").toLowerCase() === needle) ??
        items.find((x: any) => String(x?.name ?? "").toLowerCase().includes(needle)) ??
        items[0]

      const lat = pick?.center?.lat ?? pick?.centerLat
      const lng = pick?.center?.lng ?? pick?.centerLng
      const title = String(pick?.name ?? name)
      const id = String(pick?.id ?? name)

      if (typeof lat !== "number" || typeof lng !== "number") return null
      return { id, title, latitude: lat, longitude: lng }
    } catch {
      return null
    }
  }, [])
// Given user's current location, fetch from backend to find the nearest building and return its name to show in "You are near ___" banner. We will also check the distance between user's location and the nearest building's location, if it's within a certain threshold we will show the building name, otherwise we will return null to show "You are near ..." because we don't want to show a building name that is too far away from user's actual location. This is to avoid confusion when user is actually closer to another building but we show a different building name because of some inaccuracy in location data or building data.
  const getNearestBuildingLabelFromData = useCallback(
    async (coords: LatLng): Promise<string | null> => {
      try {
        const url =
          `${API_BASE}/api/buildings/nearest?lat=${encodeURIComponent(String(coords.latitude))}` +
          `&lng=${encodeURIComponent(String(coords.longitude))}`

        const res = await fetch(url)
        if (!res.ok) return null

        const data: NearestBuildingResponse = await res.json().catch(
          () => ({} as NearestBuildingResponse)
        )

        const item = data?.item
        if (!item) return null

        const center = item.center
        if (
          typeof center?.lat !== "number" ||
          typeof center?.lng !== "number"
        ) {
          return null
        }

        const meters =
          typeof item.distanceMeters === "number"
            ? item.distanceMeters
            : distanceMeters(coords, {
                latitude: center.lat,
                longitude: center.lng,
              })

        if (meters <= NEAR_BUILDING_THRESHOLD_METERS) {
          return item.name
        }

        return null
      } catch {
        return null
      }
    },
    []
  )
// On component mount, for each favorite building in buildingsData, if we don't have a cached NavPlace for that building in favPlacesById, we will fetch from backend to get the NavPlace and save it in favPlacesById state. We will also set loading state for each building in favLoadingById state while
  useEffect(() => {
    let cancelled = false

    ;(async () => {
      for (const b of buildingsData) {
        if (favPlacesById[b.id]) continue

        setFavLoadingById((prev) => ({ ...prev, [b.id]: true }))
        const place = await getNavPlaceFromBuildingName(b.name)
        if (cancelled) return

        setFavLoadingById((prev) => ({ ...prev, [b.id]: false }))

        if (place) {
          setFavPlacesById((prev) => ({ ...prev, [b.id]: place }))
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [favPlacesById, getNavPlaceFromBuildingName])
// Whenever user's location or favPlacesById cache changes, we will recalculate the distance from user's location to each favorite building and save the formatted distance label in favDistanceById state, so that we can show the distance on each building card without delay. If we don't have user's location or the building's NavPlace, we will skip calculating distance for that building.
  useEffect(() => {
    if (!userLocation) return

    const next: Record<string, string> = {}

    for (const b of buildingsData) {
      const place = favPlacesById[b.id]
      if (!place) continue

      const meters = haversineMeters(userLocation, {
        latitude: place.latitude,
        longitude: place.longitude,
      })

      next[b.id] = formatDistance(meters)
    }

    setFavDistanceById(next)
  }, [userLocation, favPlacesById])
// When user tap a favorite building card, we will first set favRouting state to that building's id to show loading state on that card, then we will try to get the NavPlace for that building from cache or fetch from backend if not in cache, then navigate to map with route_to intent to that place, and set clearOnReturn to true so that when user come back to HP we can clear the search input and results. If we fail to get the NavPlace for that building, we will show an alert.
  const onPressFavoriteBuilding = useCallback(
    async (b: Building) => {
      setFavRouting(b.id)

      const cached = favPlacesById[b.id]
      const place = cached ?? (await getNavPlaceFromBuildingName(b.name))

      setFavRouting(null)

      if (!place) {
        Alert.alert("Not found", `Can't find "${b.name}" in database yet.`)
        return
      }

      if (!cached) setFavPlacesById((prev) => ({ ...prev, [b.id]: place }))

      navigation.navigate("Map", { intent: { type: "route_to", place } })
      setClearOnReturn(true)
    },
    [favPlacesById, getNavPlaceFromBuildingName, navigation]
  )
// On component mount, we will request user's permission to access location and try to get user's current location. If we get the location successfully, we will save it in userLocation state and also fetch from backend to get the nearest building label to show in "You are near ___" banner. If we fail to get location or nearest building, we will just show "You are near ..." in the banner.
  useEffect(() => {
    let cancelled = false

    ;(async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync()

        if (status !== "granted") {
          if (!cancelled) setNearLabel("...")
          return
        }

        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        })

        if (cancelled) return

        const coords = {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        }

        setUserLocation(coords)

        const nearestLabel = await getNearestBuildingLabelFromData(coords)

        if (!cancelled) {
          setNearLabel(nearestLabel ?? "...")
        }
      } catch {
        if (!cancelled) setNearLabel("...")
      }
    })()

    return () => {
      cancelled = true
    }
  }, [getNearestBuildingLabelFromData])
// Calculate the region to show in the mini map on "My Location" card. If we have user's location, we will center the map on user's location, otherwise if we have a selected place for directions, we will center the map on that place, otherwise we will return undefined to show a fallback UI in the mini map.
  const miniMapRegion: Region | undefined = userLocation
    ? {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.0035,
        longitudeDelta: 0.0035,
      }
    : selectedPlaceForDirections
      ? {
          latitude: selectedPlaceForDirections.latitude,
          longitude: selectedPlaceForDirections.longitude,
          latitudeDelta: 0.0035,
          longitudeDelta: 0.0035,
        }
      : undefined

  return (
    // The main container of the homepage, using SafeAreaView to avoid notch and status bar, and setting background color from theme. We also use ScrollView to make the content scrollable when it exceeds the screen height, and hide the vertical scroll indicator for cleaner look.
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>R</Text>
            </View>
            <Text style={styles.headerTitle}>CSUB</Text>
          </View>

          <View style={styles.pill}>
            <Text style={styles.pillText}>RAMP</Text>
          </View>
        </View>

        <View style={styles.locationBanner}>
          <MaterialCommunityIcons
            name="map-marker"
            size={16}
            color={theme.accent}
            style={styles.locationIcon}
          />
          <Text style={styles.locationText}>You are near {nearLabel}</Text>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <MaterialCommunityIcons name="magnify" size={20} color={theme.text} />
            <TextInput
              style={styles.searchInput}
              placeholder={placeholder}
              value={query}
              onChangeText={onChangeQuery}
              onFocus={() => setSearchFocus(true)}
              onBlur={() => setSearchFocus(false)}
              placeholderTextColor={theme.muted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              onSubmitEditing={onPressGo}
            />
          </View>

          <TouchableOpacity
            style={[styles.goBtn, !selectedPlaceForDirections && styles.goBtnDisabled]}
            onPress={onPressGo}
            activeOpacity={0.85}
          >
            <Text style={styles.goBtnText}>Go</Text>
          </TouchableOpacity>
        </View>

        {searchFocus && (results.length > 0 || searching) && (
          <View style={styles.suggestionsWrap}>
            <View style={styles.suggestionsCard}>
              <View style={styles.suggestionsHeader}>
                <Text style={styles.suggestionsTitle}>Suggestions</Text>
                <Text style={styles.suggestionsSubtitle}>
                  {searching ? "Searching..." : "Tap a building to set destination"}
                </Text>
              </View>

              {results.map((r) => {
                const [lng, lat] = r.center
                const title = r.place_name
                const isSelected = selectedId === r.id

                return (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => {
                      setSelectedId(r.id)
                      setSelectedPlaceForDirections({
                        id: r.id,
                        title,
                        latitude: lat,
                        longitude: lng,
                      })
                      setQuery(title)
                      setSearchFocus(false)
                      setResults([])
                    }}
                    style={[
                      styles.suggestionItem,
                      isSelected && styles.suggestionItemSelected,
                    ]}
                  >
                    <Text style={styles.suggestionName} numberOfLines={2}>
                      {title}
                    </Text>
                    <Text style={styles.suggestionMeta} numberOfLines={1}>
                      building
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {categories.map((c) => {
            const active = category === c
            return (
              <TouchableOpacity
                key={c}
                onPress={() => {
                  setCategory(c)
                  setQuery(c)
                  setSearchFocus(true)
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {c}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        <View style={styles.quickRow}>
          <TouchableOpacity
            style={styles.primaryCard}
            onPress={onPressMyLocation}
            activeOpacity={0.92}
          >
            {miniMapRegion ? (
              <MapView
                style={styles.miniMap}
                region={miniMapRegion}
                pointerEvents="none"
                scrollEnabled={false}
                zoomEnabled={false}
                rotateEnabled={false}
                pitchEnabled={false}
              >
                {userLocation && (
                  <Marker
                    coordinate={{
                      latitude: userLocation.latitude,
                      longitude: userLocation.longitude,
                    }}
                    title="You"
                  />
                )}

                {selectedPlaceForDirections && (
                  <Marker
                    coordinate={{
                      latitude: selectedPlaceForDirections.latitude,
                      longitude: selectedPlaceForDirections.longitude,
                    }}
                    title={selectedPlaceForDirections.title}
                  />
                )}
              </MapView>
            ) : (
              <View style={styles.miniMapFallback}>
                <MaterialCommunityIcons
                  name="map-outline"
                  size={34}
                  color="#FFFFFF"
                />
                <Text style={styles.miniMapFallbackTitle}>Open Map</Text>
              </View>
            )}

            <View style={styles.miniMapNote}>
              <MaterialCommunityIcons
                name="map-marker-radius"
                size={12}
                color={theme.accent}
              />
              <Text style={styles.miniMapNoteText} numberOfLines={1}>
                Near {nearLabel}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today's Events</Text>
          <View style={styles.livePill}>
            <Text style={styles.livePillText}>LIVE</Text>
          </View>

          <TouchableOpacity
            style={styles.viewAllBtn}
            onPress={goToEvents}
            activeOpacity={0.85}
          >
            <Text style={styles.viewAllText}>View All</Text>
          </TouchableOpacity>
        </View>

        {loadingToday ? (
          <View style={{ paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" }}>
            <ActivityIndicator color={theme.accent} />
            <Text style={{ marginTop: 6, opacity: 0.7, color: theme.muted }}>
              Loading today's events…
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.eventsRow}
          >
            {todayEvents.length === 0 ? (
              <View
                style={[
                  styles.eventCard,
                  { justifyContent: "center", alignItems: "center" },
                ]}
              >
                <Text style={styles.eventTitle}>No events today</Text>
                <Text style={styles.eventSubtitle}>Try View All for other days</Text>
              </View>
            ) : (
              todayEvents.map((ev) => (
                <View key={ev.id} style={styles.eventCard}>
                  <View style={styles.eventTop}>
                    <View style={styles.eventIconCircle}>
                      <Text style={styles.eventIconEmoji}>{ev.icon}</Text>
                    </View>
                    <View style={[styles.badge, ev.isLive ? styles.badgeLive : styles.badgeNow]}>
                      <Text style={styles.badgeText}>
                        {ev.isLive ? "LIVE" : "OPEN NOW"}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.eventTitle} numberOfLines={1}>
                    {ev.title}
                  </Text>

                  {!!ev.department && (
                    <Text style={styles.eventSubtitle} numberOfLines={1}>
                      {ev.department}
                    </Text>
                  )}

                  <View style={styles.metaRow}>
                    <Text style={styles.metaIcon}>🕒</Text>
                    <Text style={styles.metaText} numberOfLines={1}>
                      {ev.time}
                    </Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={styles.metaIcon}>📍</Text>
                    <Text style={styles.metaText} numberOfLines={1}>
                      {ev.location}
                    </Text>
                  </View>

                  <TouchableOpacity style={styles.eventBtn} onPress={() => handleNavigate(ev)}>
                    <Text style={styles.eventBtnText}>Navigate There</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Favorite Buildings</Text>
        </View>

        <View style={styles.grid}>
          {buildingsData.map((building) => {
            const loading = !!favLoadingById[building.id]
            const routing = favRouting === building.id
            const distanceLabel = favDistanceById[building.id] ?? building.distance

            return (
              <TouchableOpacity
                key={building.id}
                style={styles.buildingCard}
                onPress={() => onPressFavoriteBuilding(building)}
                activeOpacity={0.85}
                disabled={routing}
              >
                <View style={styles.buildingTop}>
                  <View style={styles.buildingIcon}>
                    <Text style={styles.buildingEmoji}>{building.icon}</Text>
                  </View>
                </View>

                <Text style={styles.buildingName} numberOfLines={1}>
                  {building.name}
                </Text>

                <Text style={styles.buildingSubtitle} numberOfLines={1}>
                  {building.subtitle}
                </Text>

                <Text style={styles.buildingDistance}>
                  {routing ? "Routing..." : loading ? "Loading..." : distanceLabel}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}