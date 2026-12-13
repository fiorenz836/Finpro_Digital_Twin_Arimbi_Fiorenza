// Server lokal: menyajikan folder public/ dan menggabungkan 3 API lingkungan di /api/env
import express from "express";
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const {
  PORT = 3000, LAT, LON,
  TOMTOM_KEY = "", TOMTOM_POINTS = "", TOMTOM_ZOOM = "10",
  CACHE_MINUTES = "10"
} = process.env;

if (!LAT || !LON) {
  console.error("LAT dan LON belum diisi. Salin .env.example menjadi .env lalu isi.");
  process.exit(1);
}

const TZ = "Asia/Makassar"; // WITA
const BASE_Q = `latitude=${LAT}&longitude=${LON}&past_days=1&forecast_days=1&timezone=${encodeURIComponent(TZ)}`;

const URL_WEATHER = `https://api.open-meteo.com/v1/forecast?${BASE_Q}` +
  "&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m" +
  "&hourly=temperature_2m,precipitation";
const URL_AIR = `https://air-quality-api.open-meteo.com/v1/air-quality?${BASE_Q}` +
  "&current=pm2_5,pm10,us_aqi&hourly=pm2_5";
const TRAFFIC_POINTS = TOMTOM_POINTS.split(";").map(s => s.trim()).filter(Boolean);
const urlTraffic = p => "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/" +
  `${TOMTOM_ZOOM}/json?key=${TOMTOM_KEY}&point=${p}&unit=KMPH`;

const CACHE_MS = Number(CACHE_MINUTES) * 60 * 1000;
const LOG_FILE = path.join(__dirname, "logs", "env_log.csv");

async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function writeLog(d) {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  if (!fs.existsSync(LOG_FILE)) {
    fs.writeFileSync(LOG_FILE,
      "fetched_at,data_time,temp_c,rh_pct,rain_mm,wind_kmh,wind_dir_deg,pm2_5,pm10,us_aqi,traffic_speed,traffic_free_speed\n");
  }
  const w = d.weather?.current ?? {}, a = d.air?.current ?? {}, t = d.traffic[0] ?? {};
  const row = [d.fetched_at, w.time, w.temperature_2m, w.relative_humidity_2m, w.precipitation,
  w.wind_speed_10m, w.wind_direction_10m, a.pm2_5, a.pm10, a.us_aqi,
  t.currentSpeed, t.freeFlowSpeed].map(v => v ?? "").join(",");
  fs.appendFileSync(LOG_FILE, row + "\n");
}

async function fetchAll() {
  const errors = {};
  const pick = (res, name) => {
    if (res.status === "fulfilled") return res.value;
    errors[name] = String(res.reason?.message ?? res.reason);
    return null;
  };
  const trafficJobs = TOMTOM_KEY ? TRAFFIC_POINTS.map(p => getJSON(urlTraffic(p))) : [];
  const [w, a, ...t] = await Promise.allSettled([getJSON(URL_WEATHER), getJSON(URL_AIR), ...trafficJobs]);
  const weather = pick(w, "weather"), air = pick(a, "air");
  const traffic = t.map((res, i) => {
    const v = pick(res, `traffic_${i + 1}`);
    return v?.flowSegmentData ? { point: TRAFFIC_POINTS[i], ...v.flowSegmentData } : null;
  }).filter(Boolean);
  if (!TOMTOM_KEY) errors.traffic = "TOMTOM_KEY kosong";

  return {
    fetched_at: new Date().toISOString(),
    location: { lat: Number(LAT), lon: Number(LON) },
    cache_minutes: Number(CACHE_MINUTES),
    weather: weather && { current: weather.current, hourly: weather.hourly, units: weather.current_units },
    air: air && { current: air.current, hourly: air.hourly, units: air.current_units },
    traffic,
    errors
  };
}

let cache = { time: 0, data: null }, inflight = null;

const app = express();

app.get("/api/env", async (req, res) => {
  try {
    if (cache.data && Date.now() - cache.time < CACHE_MS) {
      return res.json({ ...cache.data, cached: true });
    }
    inflight ??= fetchAll().finally(() => { inflight = null; });
    const data = await inflight;
    // Hanya disimpan ke cache + log kalau minimal satu API cuaca/udara berhasil
    if ((data.weather || data.air) && cache.data?.fetched_at !== data.fetched_at) {
      cache = { time: Date.now(), data };
      writeLog(data);
      console.log(`[${data.fetched_at}] data diperbarui`, Object.keys(data.errors).length ? data.errors : "");
    }
    res.json({ ...data, cached: false });
  } catch (err) {
    res.status(502).json({ error: String(err.message ?? err) });
  }
});

const dataDir = path.join(__dirname, "public", "data");
const dataPrefix = path.resolve(dataDir) + path.sep;

// Kompresi gzip untuk file GeoJSON agar transfer ke browser lebih ringan
app.get(/^\/data\/.*\.geojson$/i, (req, res, next) => {
  if (!req.headers["accept-encoding"]?.includes("gzip")) return next();
  const rel = req.path.replace(/^\/+/, "");
  const filePath = path.resolve(__dirname, "public", rel);
  if (!filePath.startsWith(dataPrefix)) return next();
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return next();
    res.setHeader("Content-Type", "application/geo+json; charset=utf-8");
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(filePath).pipe(zlib.createGzip()).on("error", next).pipe(res);
  });
});

app.use("/data", express.static(dataDir, { maxAge: "7d" }));
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));

app.listen(PORT, () => {
  console.log(`Digital Twin KIPP berjalan di http://localhost:${PORT}`);
  console.log(`Cache ${CACHE_MINUTES} menit | titik TomTom: ${TOMTOM_KEY ? TRAFFIC_POINTS.length : 0}`);
});
