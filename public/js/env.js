// ===== Modul Data Lingkungan (env.js) =====
// Fetch /api/env, update panel kanan, Chart.js

const ENV_CFG = window.DT_CONFIG;
const $$ = id => document.getElementById(id);

let chart = null;
let refreshTimer = null;

function fmtEnv(v, d = 1) {
  return v == null || isNaN(v) ? "-" : Number(v).toFixed(d);
}

function setBadge(dd, value, unit, cls = "") {
  dd.innerHTML = `<span class="badge ${cls}">${fmt(value)} ${unit}</span>`;
}

function renderEnv(data) {
  const { weather, air, traffic, errors, cached, fetched_at } = data;
  const w = weather?.current ?? {};
  const a = air?.current ?? {};
  const t = traffic?.[0] ?? {};

  // Update list
  const list = $$("envList");
  list.innerHTML = "";

  const rows = [
    { label: "Suhu", val: w.temperature_2m, unit: "°C" },
    { label: "Kelembapan", val: w.relative_humidity_2m, unit: "%" },
    { label: "Curah Hujan", val: w.precipitation, unit: "mm" },
    { label: "Angin", val: w.wind_speed_10m, unit: "km/h", extra: w.wind_direction_10m ? ` (${w.wind_direction_10m}°)` : "" },
    { label: "PM2.5", val: a.pm2_5, unit: "µg/m³", alert: a.pm2_5 > (ENV_CFG.ALERT?.aqi ?? 150) },
    { label: "PM10", val: a.pm10, unit: "µg/m³" },
    { label: "US AQI", val: a.us_aqi, unit: "", alert: a.us_aqi > (ENV_CFG.ALERT?.aqi ?? 150) },
  ];

  if (t.currentSpeed != null) {
    const ratio = t.freeFlowSpeed ? t.currentSpeed / t.freeFlowSpeed : 1;
    rows.push({
      label: "Lalu Lintas",
      val: t.currentSpeed,
      unit: "km/h",
      extra: ` (bebas: ${t.freeFlowSpeed} km/h)`,
      alert: ratio < (ENV_CFG.ALERT?.trafficRatio ?? 0.5)
    });
  }

  for (const r of rows) {
    const dt = document.createElement("dt");
    dt.textContent = r.label;
    const dd = document.createElement("dd");
    let html = `<span class="badge ${r.alert ? "alert" : ""}">${fmtEnv(r.val)} ${r.unit}</span>`;
    if (r.extra) html += ` <span class="muted small">${r.extra}</span>`;
    dd.innerHTML = html;
    list.append(dt, dd);
  }

  // Timestamp
  const dt = document.createElement("dt");
  dt.textContent = "Diperbarui";
  const dd = document.createElement("dd");
  dd.innerHTML = `<span class="small muted">${new Date(fetched_at).toLocaleString("id-ID", { timeZone: "Asia/Makassar" })} WITA${cached ? " (cache)" : ""}</span>`;
  list.append(dt, dd);

  // Alarm
  const alarmBox = $$("alarm");
  const alerts = [];
  if (a.us_aqi > (ENV_CFG.ALERT?.aqi ?? 150)) alerts.push(`AQI tinggi: ${a.us_aqi}`);
  if (w.precipitation > (ENV_CFG.ALERT?.rainMmPerHour ?? 10)) alerts.push(`Hujan lebat: ${w.precipitation} mm/jam`);
  if (t.currentSpeed != null && t.freeFlowSpeed && t.currentSpeed / t.freeFlowSpeed < (ENV_CFG.ALERT?.trafficRatio ?? 0.5)) {
    alerts.push(`Lalu lintas macet: ${t.currentSpeed}/${t.freeFlowSpeed} km/h`);
  }
  if (errors && Object.keys(errors).length) {
    alerts.push("Error API: " + Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(", "));
  }
  alarmBox.textContent = alerts.length ? "⚠ " + alerts.join(" | ") : "";
  alarmBox.style.display = alerts.length ? "block" : "none";

  // Status
  $$("envStatus").textContent = `Sumber: Open-Meteo, CAMS, TomTom | Interval: ${ENV_CFG.REFRESH_MINUTES} menit`;
}

function updateChart(data, series) {
  const ctx = $$("grafik").getContext("2d");
  const { weather, air } = data;
  const w = weather?.hourly ?? {};
  const a = air?.hourly ?? {};

  let labels = w.time ?? [];
  let values = [];

  if (series === "suhu") values = w.temperature_2m ?? [];
  else if (series === "hujan") values = w.precipitation ?? [];
  else if (series === "pm25") values = a.pm2_5 ?? [];

  const datasets = [{
    label: series,
    data: values,
    borderColor: series === "suhu" ? "#F0624D" : series === "hujan" ? "#2E8BC0" : "#D4A72C",
    backgroundColor: series === "suhu" ? "rgba(240,98,77,0.1)" : series === "hujan" ? "rgba(46,139,192,0.1)" : "rgba(212,167,44,0.1)",
    fill: true,
    tension: 0.3,
    pointRadius: 0
  }];

  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { maxTicksLimit: 12, color: "#A9B8B0" }, grid: { color: "rgba(234,240,236,0.1)" } },
        y: { ticks: { color: "#A9B8B0" }, grid: { color: "rgba(234,240,236,0.1)" } }
      }
    }
  });
}

async function fetchEnv() {
  try {
    const res = await fetch("/api/env");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    renderEnv(data);
    const series = $("selSeries").value;
    updateChart(data, series);
  } catch (err) {
    console.error("Gagal fetch env:", err);
    $$("alarm").textContent = "⚠ Gagal memuat data lingkungan: " + err.message;
    $$("alarm").style.display = "block";
  }
}

function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(fetchEnv, (ENV_CFG.REFRESH_MINUTES || 10) * 60 * 1000);
}

function stopAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
}

// Init - jalankan langsung jika DOM sudah siap, atau tunggu event
function init() {
  fetchEnv();
  startAutoRefresh();

  $$("btnRefresh").onclick = () => {
    $$("btnRefresh").disabled = true;
    fetchEnv().finally(() => { $$("btnRefresh").disabled = false; });
  };

  $$("selSeries").onchange = async () => {
    try {
      const res = await fetch("/api/env");
      const data = await res.json();
      updateChart(data, $$("selSeries").value);
    } catch (_) { /* ignore */ }
  };

  // Cleanup on unload
  window.addEventListener("beforeunload", stopAutoRefresh);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
