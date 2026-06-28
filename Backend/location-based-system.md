# Location-Based System

A location-based system works by storing coordinates (latitude and longitude) for each user or item, then querying which ones are close to each other.

---

## How coordinates work

Every point on earth has a latitude (north/south, -90 to 90) and longitude (east/west, -180 to 180). Two people are "nearby" if their coordinates are close to each other.

---

## How the system knows who is nearby

**1. User shares their location**
The app asks the user's device for their current GPS coordinates. The device returns something like `{ lat: 6.5244, lng: 3.3792 }` (Lagos). This gets sent to the server and stored.

**2. Database stores coordinates**
Each user record has a lat/lng column. When you want to find nearby users, you query the database for everyone within a certain distance.

**3. Distance calculation**
The standard formula is called the **Haversine formula** — it calculates the real-world distance between two lat/lng points accounting for the earth's curvature. Most databases (PostgreSQL with PostGIS, MySQL) have this built in.

```sql
-- Find all cooks within 5km of the user
SELECT * FROM users
WHERE ST_Distance(location, ST_Point(3.3792, 6.5244)) < 5000;
```

---

## Common approaches

| Approach | How it works |
|---|---|
| **Radius search** | Find everyone within X kilometres of a point |
| **Bounding box** | Find everyone inside a rectangle of coordinates (faster, less precise) |
| **Geohash** | Encode coordinates into a short string — nearby places share the same prefix, so you query by prefix |

---

## For a food app like EatMeal specifically

The flow would be:
1. Cook registers and provides their address → stored as lat/lng
2. User opens the app → device sends their current lat/lng
3. Server queries: *"find all cooks within 10km of this user"*
4. Only those cooks' meals appear in the user's feed

This is why location permission matters on the user's device — without it, the app can't personalise results by proximity.

---

## Asking for device location

In a web app (React), you use the browser's built-in Geolocation API:

```ts
navigator.geolocation.getCurrentPosition(
  (position) => {
    const { latitude, longitude } = position.coords;
    // send to server
  },
  (error) => {
    // user denied, or GPS unavailable
  }
);
```

The browser shows a permission prompt automatically. The user must accept it. If they deny, you fall back to asking them to type their location manually.

On a mobile app (React Native), you use a library like `expo-location` which does the same thing but talks to the device's GPS directly.

---

## Converting a text address to coordinates (Geocoding)

When the user types "Ikeja, Lagos, Nigeria" instead of sharing GPS, you need to turn that text into lat/lng. This is called **geocoding**.

You send the address string to a geocoding API, and it returns coordinates:

```
"Ikeja, Lagos, Nigeria" → { lat: 6.6018, lng: 3.3515 }
```

**Common geocoding APIs:**

| Service | Notes |
|---|---|
| **Google Maps Geocoding API** | Most accurate, paid after free tier |
| **OpenStreetMap Nominatim** | Free, open source, rate limited |
| **Mapbox Geocoding API** | Good free tier |
| **Positionstack** | Simple REST API, free tier available |

A basic call to Nominatim (free) looks like:

```
GET https://nominatim.openstreetmap.org/search
  ?q=Ikeja, Lagos, Nigeria
  &format=json
```

Returns:
```json
[{ "lat": "6.6018", "lon": "3.3515", "display_name": "Ikeja, Lagos..." }]
```

---

## Recommended approach for EatMeal

Offer both options:

1. **"Use my current location"** button → triggers GPS prompt → instant coordinates
2. **Text input** (place, state, country) → on submit, call a geocoding API → convert to coordinates → store

Both paths end with the same thing stored in the database: `{ lat, lng }`. The rest of the system (nearby search) doesn't care how the coordinates were obtained.
