export interface Variable {
  code: string;
  name: string;
  unit: string;
  kind: "meteo" | "pollutant";
  first_day: string;
  last_day: string;
}

export interface Station {
  id: number;
  source: "ideam" | "cdmb";
  name: string;
  municipality: string;
  lat: number;
  lon: number;
  elevation_m: number | null;
  variables: string[];
}

/** values[i][j]: valor en timestamps[i] de la estación stations[j]. */
export interface Frames {
  variable: string;
  unit: string;
  stations: number[];
  timestamps: string[];
  values: (number | null)[][];
}

export interface HeatSummary {
  scenes_used: number;
  scenes_discarded: number;
  first_scene: string | null;
  last_scene: string | null;
  periods: { period: string; scenes: number; cells: number }[];
}

/** Columnas alineadas: cells[i] tiene lst_c[i], anomaly_c[i] y n_scenes[i]. */
export interface HeatCells {
  period: string;
  cells: string[];
  lst_c: number[];
  anomaly_c: number[];
  n_scenes: number[];
}

export type EpisodeKind = "heat" | "pm25" | "o3" | "heavy_rain";

/** Tramo en que una o varias estaciones superaron un umbral. ends_at es exclusivo. */
export interface Episode {
  id: number;
  kind: EpisodeKind;
  variable: string;
  starts_at: string;
  ends_at: string;
  peak_value: number;
  peak_at: string;
  peak_station_id: number;
  stations: number[];
  threshold: number;
  severity: string;
  summary: string;
  calm_hours: number;
}

/**
 * De dónde salen los datos. Con la API (desarrollo y servidor propio) se piden a /api; en el sitio
 * estático (GitHub Pages) se leen archivos JSON generados con `halito export`, que tienen
 * exactamente las mismas respuestas.
 */
export const STATIC_SITE = import.meta.env.VITE_DATA_SOURCE === "static";
const DATA_ROOT = `${import.meta.env.BASE_URL}data/`;

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { signal });
  if (!response.ok) throw new Error(`La API respondió ${response.status}`);
  return (await response.json()) as T;
}

async function getFile<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${DATA_ROOT}${path}`, { signal });
  if (!response.ok) throw new Error(`No se encontró ${path} (${response.status})`);
  return (await response.json()) as T;
}

/** Lo que el sitio estático sabe de cada variable: unidad, columnas y meses publicados. */
export interface Manifest {
  generated_at: string;
  frames: Record<string, { unit: string; stations: number[]; months: string[] }>;
}

let manifest: Promise<Manifest> | undefined;
export const fetchManifest = () => (manifest ??= getFile<Manifest>("manifest.json"));

const months = new Map<string, Promise<Frames | null>>();

/** Un mes de una variable; null si no se publicó. Se guarda para no pedirlo dos veces. */
function monthFrames(variable: string, month: string): Promise<Frames | null> {
  const key = `${variable}/${month}`;
  let request = months.get(key);
  if (!request) {
    request = getFile<Frames>(`frames/${key}.json`).catch(() => null);
    months.set(key, request);
  }
  return request;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Las horas de [start, start + days) en el mismo formato que publica la API (−05:00). */
function hoursOf(start: string, days: number): string[] {
  const first = new Date(`${start}T00:00:00Z`);
  const hours: string[] = [];
  for (let day = 0; day < days; day++) {
    const date = new Date(first.getTime() + day * 86_400_000).toISOString().slice(0, 10);
    for (let hour = 0; hour < 24; hour++) hours.push(`${date}T${pad(hour)}:00:00-05:00`);
  }
  return hours;
}

/** Arma una semana (o cualquier rango) juntando los meses publicados que la cubren. */
async function staticFrames(variable: string, start: string, days: number): Promise<Frames> {
  const entry = (await fetchManifest()).frames[variable];
  if (!entry) throw new Error(`No hay datos publicados de ${variable}`);
  const timestamps = hoursOf(start, days);
  const needed = [...new Set(timestamps.map((t) => t.slice(0, 7)))];
  const parts = await Promise.all(needed.map((month) => monthFrames(variable, month)));
  const byHour = new Map<string, (number | null)[]>();
  for (const part of parts) {
    part?.timestamps.forEach((timestamp, i) => byHour.set(timestamp, part.values[i]!));
  }
  const empty = entry.stations.map(() => null);
  return {
    variable,
    unit: entry.unit,
    stations: entry.stations,
    timestamps,
    values: timestamps.map((timestamp) => byHour.get(timestamp) ?? empty),
  };
}

export const fetchVariables = () =>
  STATIC_SITE ? getFile<Variable[]>("variables.json") : get<Variable[]>("/variables");
export const fetchStations = () =>
  STATIC_SITE ? getFile<Station[]>("stations.json") : get<Station[]>("/stations");
export const fetchFrames = (variable: string, start: string, days: number, signal: AbortSignal) =>
  STATIC_SITE
    ? staticFrames(variable, start, days)
    : get<Frames>(`/frames?variable=${variable}&start=${start}&days=${days}`, signal);
export const fetchHeat = () =>
  STATIC_SITE ? getFile<HeatSummary>("heat.json") : get<HeatSummary>("/heat");
export const fetchHeatCells = (period: string, signal: AbortSignal) =>
  STATIC_SITE
    ? getFile<HeatCells>(`heat/${period}.json`, signal)
    : get<HeatCells>(`/heat/cells?period=${period}`, signal);
export const fetchEpisodes = () =>
  STATIC_SITE ? getFile<Episode[]>("episodes.json") : get<Episode[]>("/episodes");
