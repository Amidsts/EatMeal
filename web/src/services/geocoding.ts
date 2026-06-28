export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
    { headers: { "Accept-Language": "en" } },
  );
  const data = await res.json();
  const { city, town, village, suburb, county, state } = data.address ?? {};
  const area = city ?? town ?? village ?? suburb ?? county ?? "";
  return [area, state].filter(Boolean).join(", ");
}
