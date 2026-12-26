const EARTH_RADIUS_KM = 6371;
const AVG_CITY_SPEED_KMH = 24; // ~2.5 min per km
const MIN_TRAVEL_MINUTES = 5;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function estimateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 0) return MIN_TRAVEL_MINUTES;
  const minutes = Math.ceil((distanceKm / AVG_CITY_SPEED_KMH) * 60);
  return Math.max(MIN_TRAVEL_MINUTES, minutes);
}

export function estimateDeliveryEtaMinutes(
  prepMinutes: number,
  distanceKm: number
): number {
  return Math.max(1, prepMinutes) + estimateTravelMinutes(distanceKm);
}
