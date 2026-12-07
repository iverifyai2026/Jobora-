export type City = {
  id: string
  name: string
  country: string
  lat: number
  lng: number
  companies: number
  /** Small accent used for the city badge */
  accent: string
}

export const CITIES: City[] = [
  { id: 'london', name: 'London', country: 'United Kingdom', lat: 51.5074, lng: -0.1278, companies: 4329, accent: '#4f7cff' },
  { id: 'berlin', name: 'Berlin', country: 'Germany', lat: 52.52, lng: 13.405, companies: 1240, accent: '#f4b740' },
  { id: 'paris', name: 'Paris', country: 'France', lat: 48.8566, lng: 2.3522, companies: 1580, accent: '#7d6bff' },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Netherlands', lat: 52.3676, lng: 4.9041, companies: 980, accent: '#ff7a59' },
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal', lat: 38.7223, lng: -9.1393, companies: 620, accent: '#3fbf9a' },
  { id: 'madrid', name: 'Madrid', country: 'Spain', lat: 40.4168, lng: -3.7038, companies: 540, accent: '#e0563f' },
  { id: 'barcelona', name: 'Barcelona', country: 'Spain', lat: 41.3874, lng: 2.1686, companies: 700, accent: '#f08b3b' },
  { id: 'stockholm', name: 'Stockholm', country: 'Sweden', lat: 59.3293, lng: 18.0686, companies: 480, accent: '#4aa3df' },
  { id: 'copenhagen', name: 'Copenhagen', country: 'Denmark', lat: 55.6761, lng: 12.5683, companies: 310, accent: '#d4574a' },
  { id: 'tallinn', name: 'Tallinn', country: 'Estonia', lat: 59.437, lng: 24.7536, companies: 210, accent: '#4f7cff' },
  { id: 'warsaw', name: 'Warsaw', country: 'Poland', lat: 52.2297, lng: 21.0122, companies: 340, accent: '#d64d63' },
  { id: 'istanbul', name: 'Istanbul', country: 'Turkey', lat: 41.0082, lng: 28.9784, companies: 460, accent: '#e2653c' },
  { id: 'tel-aviv', name: 'Tel Aviv', country: 'Israel', lat: 32.0853, lng: 34.7818, companies: 720, accent: '#3fa8d9' },
  { id: 'dubai', name: 'Dubai', country: 'United Arab Emirates', lat: 25.2048, lng: 55.2708, companies: 890, accent: '#d9a441' },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', lat: 30.0444, lng: 31.2357, companies: 662, accent: '#c1763a' },
  { id: 'casablanca', name: 'Casablanca', country: 'Morocco', lat: 33.5731, lng: -7.5898, companies: 143, accent: '#e07a35' },
  { id: 'accra', name: 'Accra', country: 'Ghana', lat: 5.6037, lng: -0.187, companies: 220, accent: '#f2a53c' },
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', lat: 6.5244, lng: 3.3792, companies: 703, accent: '#3fa88c' },
  { id: 'abidjan', name: 'Abidjan', country: "Côte d'Ivoire", lat: 5.3599, lng: -4.0083, companies: 96, accent: '#e2873e' },
  { id: 'dakar', name: 'Dakar', country: 'Senegal', lat: 14.7167, lng: -17.4677, companies: 88, accent: '#d9863c' },
  { id: 'nairobi', name: 'Nairobi', country: 'Kenya', lat: -1.2921, lng: 36.8219, companies: 954, accent: '#5f9e57' },
  { id: 'kampala', name: 'Kampala', country: 'Uganda', lat: 0.3476, lng: 32.5825, companies: 140, accent: '#e0a13f' },
  { id: 'kigali', name: 'Kigali', country: 'Rwanda', lat: -1.9441, lng: 30.0619, companies: 118, accent: '#4f9f95' },
  { id: 'dar-es-salaam', name: 'Dar es Salaam', country: 'Tanzania', lat: -6.7924, lng: 39.2083, companies: 76, accent: '#d9a53f' },
  { id: 'hargeysa', name: 'Hargeysa', country: 'Somalia', lat: 9.56, lng: 44.065, companies: 2, accent: '#e07a35' },
  { id: 'cape-town', name: 'Cape Town', country: 'South Africa', lat: -33.9249, lng: 18.4241, companies: 449, accent: '#4a86b8' },
  { id: 'johannesburg', name: 'Johannesburg', country: 'South Africa', lat: -26.2041, lng: 28.0473, companies: 610, accent: '#c98b3f' },
  { id: 'le-port', name: 'Le Port', country: 'Réunion', lat: -20.9355, lng: 55.2927, companies: 2, accent: '#e07a35' },
  { id: 'bengaluru', name: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946, companies: 1480, accent: '#f0a23c' },
  { id: 'mumbai', name: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777, companies: 990, accent: '#e2714a' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198, companies: 1120, accent: '#3fb39b' },
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', lat: 35.6762, lng: 139.6503, companies: 860, accent: '#e0556b' },
  { id: 'seoul', name: 'Seoul', country: 'South Korea', lat: 37.5665, lng: 126.978, companies: 640, accent: '#4f86d9' },
  { id: 'sydney', name: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093, companies: 780, accent: '#3f9fc4' },
  { id: 'new-york', name: 'New York', country: 'United States', lat: 40.7128, lng: -74.006, companies: 2840, accent: '#5f7fd9' },
  { id: 'san-francisco', name: 'San Francisco', country: 'United States', lat: 37.7749, lng: -122.4194, companies: 3120, accent: '#e27452' },
  { id: 'austin', name: 'Austin', country: 'United States', lat: 30.2672, lng: -97.7431, companies: 760, accent: '#d9a13f' },
  { id: 'toronto', name: 'Toronto', country: 'Canada', lat: 43.6532, lng: -79.3832, companies: 1050, accent: '#d9644a' },
  { id: 'mexico-city', name: 'Mexico City', country: 'Mexico', lat: 19.4326, lng: -99.1332, companies: 520, accent: '#4fa38c' },
  { id: 'bogota', name: 'Bogotá', country: 'Colombia', lat: 4.711, lng: -74.0721, companies: 320, accent: '#e2a13f' },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazil', lat: -23.5505, lng: -46.6333, companies: 880, accent: '#5fa35f' },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', lat: -34.6037, lng: -58.3816, companies: 430, accent: '#5fa6d9' },
  { id: 'santiago', name: 'Santiago', country: 'Chile', lat: -33.4489, lng: -70.6693, companies: 240, accent: '#d9644a' },
  { id: 'auckland', name: 'Auckland', country: 'New Zealand', lat: -36.8485, lng: 174.7633, companies: 190, accent: '#4f9f86' },
]

export const cityById = new Map(CITIES.map((c) => [c.id, c]))
