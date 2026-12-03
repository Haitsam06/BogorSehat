export type TransportMode = "driving" | "cycling" | "foot";

export interface TitikKoordinat {
  lat: number;
  lng: number;
  label: string;
}

export interface LangkahRute {
  instruksi: string;
  jarakMeter: number;
  durasiDetik: number;
  namaJalan: string;
}

export interface HasilRute {
  coordinates: [number, number][];
  jarakMeter: number;
  durasiDetik: number;
  langkah: LangkahRute[];
  sumber: "osrm" | "estimasi";
  mode: TransportMode;
}

interface OsrmManeuver {
  type?: string;
  modifier?: string;
  exit?: number;
}

interface OsrmStep {
  distance?: number;
  duration?: number;
  name?: string;
  maneuver?: OsrmManeuver;
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      coordinates?: Array<[number, number]>;
    };
    legs?: Array<{
      steps?: OsrmStep[];
    }>;
  }>;
}

const MODIFIER_ID: Record<string, string> = {
  left: "Belok kiri",
  right: "Belok kanan",
  "slight left": "Serong kiri",
  "slight right": "Serong kanan",
  "sharp left": "Belok tajam ke kiri",
  "sharp right": "Belok tajam ke kanan",
  uturn: "Putar balik",
  straight: "Jalan lurus",
};

function terjemahkanLangkahOsrm(step: OsrmStep, index: number): string {
  const mType = step.maneuver?.type || "";
  const modifier = step.maneuver?.modifier || "";
  const jalan = step.name?.trim() ? ` ke ${step.name.trim()}` : "";
  const arah = MODIFIER_ID[modifier] || "Lanjut";

  if (mType === "depart") {
    return step.name?.trim()
      ? `Mulai perjalanan di ${step.name.trim()}`
      : index === 0
      ? "Mulai perjalanan menuju tujuan"
      : "Lanjutkan perjalanan";
  }
  if (mType === "arrive") {
    return "Tiba di fasilitas kesehatan tujuan";
  }
  if (mType === "roundabout" || mType === "rotary") {
    const keluar = step.maneuver?.exit ? ` keluar jalur ke-${step.maneuver.exit}` : "";
    return `Masuk bundaran${keluar}${jalan}`;
  }
  if (mType === "fork") {
    return `${arah} di persimpangan${jalan}`;
  }
  if (mType === "merge") {
    return `Bergabung ke jalur${jalan}`;
  }
  if (mType === "new name" || mType === "continue") {
    return step.name?.trim() ? `Terus ikuti ${step.name.trim()}` : "Terus lurus mengikuti jalan";
  }
  if (mType === "end of road") {
    return `${arah} di ujung jalan${jalan}`;
  }

  return `${arah}${jalan}`;
}

export function hitungJarakHaversineMeter(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatJarakRute(meter: number): string {
  if (meter < 1000) {
    return `${Math.round(meter)} m`;
  }
  return `${(meter / 1000).toFixed(1)} km`;
}

export function formatDurasiRute(detik: number): string {
  const totalMenit = Math.max(1, Math.round(detik / 60));
  if (totalMenit < 60) {
    return `${totalMenit} mnt`;
  }
  const jam = Math.floor(totalMenit / 60);
  const sisaMenit = totalMenit % 60;
  return sisaMenit > 0 ? `${jam} jam ${sisaMenit} mnt` : `${jam} jam`;
}

async function fetchOsrmEndpoint(
  url: string,
  signal?: AbortSignal
): Promise<OsrmRouteResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as OsrmRouteResponse;
    if (data.code !== "Ok" || !data.routes || data.routes.length === 0) {
      return null;
    }
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export async function cariRuteJalan(
  asal: TitikKoordinat,
  tujuan: TitikKoordinat,
  mode: TransportMode = "driving",
  signal?: AbortSignal
): Promise<HasilRute> {
  const coordsParam = `${asal.lng},${asal.lat};${tujuan.lng},${tujuan.lat}`;
  const osrmProfile = mode === "cycling" ? "bike" : mode === "foot" ? "foot" : "driving";
  const osmDeFolder = mode === "cycling" ? "routed-bike" : mode === "foot" ? "routed-foot" : "routed-car";

  const kandidatUrl = [
    `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordsParam}?overview=full&geometries=geojson&steps=true`,
    `https://routing.openstreetmap.de/${osmDeFolder}/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&steps=true`,
  ];

  for (const url of kandidatUrl) {
    if (signal?.aborted) break;
    const data = await fetchOsrmEndpoint(url, signal);
    const route = data?.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (route && rawCoords && rawCoords.length >= 2) {
      const coordinates: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
      const rawSteps = route.legs?.[0]?.steps ?? [];
      const langkah: LangkahRute[] = rawSteps
        .map((step, idx) => ({
          instruksi: terjemahkanLangkahOsrm(step, idx),
          jarakMeter: step.distance ?? 0,
          durasiDetik: step.duration ?? 0,
          namaJalan: step.name?.trim() || "",
        }))
        .filter((s, idx, arr) => s.jarakMeter > 5 || idx === 0 || idx === arr.length - 1);

      return {
        coordinates,
        jarakMeter: route.distance ?? hitungJarakHaversineMeter(asal.lat, asal.lng, tujuan.lat, tujuan.lng),
        durasiDetik: route.duration ?? 60,
        langkah,
        sumber: "osrm",
        mode,
      };
    }
  }

  // Fallback estimasi garis lurus apabila layanan rute publik sedang tidak terjangkau
  const jarakMeter = hitungJarakHaversineMeter(asal.lat, asal.lng, tujuan.lat, tujuan.lng);
  const kecepatanMeterPerDetik =
    mode === "foot" ? 5000 / 3600 : mode === "cycling" ? 15000 / 3600 : 28000 / 3600;
  const durasiDetik = Math.max(60, jarakMeter / kecepatanMeterPerDetik);

  return {
    coordinates: [
      [asal.lat, asal.lng],
      [tujuan.lat, tujuan.lng],
    ],
    jarakMeter,
    durasiDetik,
    langkah: [
      {
        instruksi: `Menuju langsung ke ${tujuan.label}`,
        jarakMeter,
        durasiDetik,
        namaJalan: "",
      },
      {
        instruksi: "Tiba di fasilitas kesehatan tujuan",
        jarakMeter: 0,
        durasiDetik: 0,
        namaJalan: "",
      },
    ],
    sumber: "estimasi",
    mode,
  };
}

export function buildGoogleMapsDirectionsUrl(params: {
  destinationLat: number;
  destinationLng: number;
  originLat?: number | null;
  originLng?: number | null;
}): string {
  const destLat = Number(params.destinationLat);
  const destLng = Number(params.destinationLng);
  if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
    return "https://www.google.com/maps";
  }

  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set(
    "destination",
    `${destLat.toFixed(6)},${destLng.toFixed(6)}`
  );
  url.searchParams.set("travelmode", "driving");

  if (
    typeof params.originLat === "number" &&
    typeof params.originLng === "number" &&
    Number.isFinite(params.originLat) &&
    Number.isFinite(params.originLng)
  ) {
    url.searchParams.set(
      "origin",
      `${params.originLat.toFixed(6)},${params.originLng.toFixed(6)}`
    );
  }

  return url.toString();
}

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
}

export async function cariLokasiBogor(
  query: string,
  signal?: AbortSignal
): Promise<TitikKoordinat[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      `${q}, Bogor`
    )}&viewbox=106.35,-6.28,107.25,-6.85&bounded=1&limit=5&accept-language=id`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimItem[];
    return data
      .map((item) => ({
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        label: item.display_name.split(",").slice(0, 2).join(", ").trim(),
      }))
      .filter((item) => !Number.isNaN(item.lat) && !Number.isNaN(item.lng));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}
