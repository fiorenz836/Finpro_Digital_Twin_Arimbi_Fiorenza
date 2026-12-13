// ===== Tahap C: viewer, terrain, orthophoto, bangunan, layer control, klik atribut + analisis =====
const CFG = window.DT_CONFIG;
const F = CFG.FIELDS;

if (CFG.TERRAIN_MODE === "ion") Cesium.Ion.defaultAccessToken = CFG.ION_TOKEN;

const AOI = Cesium.Rectangle.fromDegrees(CFG.AOI.west, CFG.AOI.south, CFG.AOI.east, CFG.AOI.north);
const AOI_CENTER = { lon: (CFG.AOI.west + CFG.AOI.east) / 2, lat: (CFG.AOI.south + CFG.AOI.north) / 2 };

const $ = id => document.getElementById(id);
function toast(msg, ms = 5000) {
  const t = $("toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.style.display = "none"), ms);
}

// ---------- Viewer ----------
const viewer = new Cesium.Viewer("cesiumContainer", {
  baseLayer: new Cesium.ImageryLayer(new Cesium.OpenStreetMapImageryProvider({ url: "https://tile.openstreetmap.org/" })),
  baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
  timeline: false, animation: false, navigationHelpButton: true, fullscreenButton: true,
  infoBox: true, selectionIndicator: true,
  requestRenderMode: true,
  maximumRenderTimeChange: Infinity
});
viewer.scene.globe.depthTestAgainstTerrain = true;
viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.5);
const requestRender = () => viewer.scene.requestRender();
window.DT_REQUEST_RENDER = requestRender;
viewer.camera.setView({ destination: AOI });

// ---------- Terrain dari DTM ----------
function makeTerrain() {
  if (CFG.TERRAIN_MODE === "ion")
    return new Cesium.Terrain(Cesium.CesiumTerrainProvider.fromIonAssetId(CFG.ION_TERRAIN_ASSET_ID));
  if (CFG.TERRAIN_MODE === "local")
    return new Cesium.Terrain(Cesium.CesiumTerrainProvider.fromUrl(CFG.LOCAL_TERRAIN_URL));
  return null;
}
let flatTerrainCache = null;
const flatTerrain = () => (flatTerrainCache ??= new Cesium.Terrain(Promise.resolve(new Cesium.EllipsoidTerrainProvider())));
const terrainDTM = makeTerrain();
if (terrainDTM) {
  viewer.scene.setTerrain(terrainDTM);
  terrainDTM.errorEvent.addEventListener(() =>
    toast("Terrain DTM gagal dimuat. Cek TERRAIN_MODE, token, Asset ID, atau folder terrain di config.js."));
}
function terrainProviderReady() {
  return new Promise(resolve => {
    if (!terrainDTM) return resolve(null);
    if (terrainDTM.ready) return resolve(terrainDTM.provider);
    terrainDTM.readyEvent.addEventListener(p => resolve(p));
    terrainDTM.errorEvent.addEventListener(() => resolve(null));
  });
}

// ---------- Orthophoto, hillshade, slope ----------
function addTiles(t, show) {
  const layer = new Cesium.ImageryLayer(new Cesium.UrlTemplateImageryProvider({
    url: t.url, rectangle: AOI, maximumLevel: t.maxZoom }));
  layer.show = show;
  viewer.imageryLayers.add(layer);
  return layer;
}
const orthoLayer = addTiles(CFG.TILES.ortho, true);
const hillLayer = addTiles(CFG.TILES.hillshade, false);
const slopeLayer = addTiles(CFG.TILES.slope, false);

// ---------- Kelompok entity untuk Tahap D dan analisis ----------
const envDS = new Cesium.CustomDataSource("lingkungan");
const analisisDS = new Cesium.CustomDataSource("analisis");
viewer.dataSources.add(envDS);
viewer.dataSources.add(analisisDS);

// ---------- Bangunan LOD1 ----------
const COLORS = {
  base: Cesium.Color.fromCssColorString("#E6E2D6"),
  hit: Cesium.Color.fromCssColorString("#D4A72C"),
  dim: Cesium.Color.fromCssColorString("#8A949C").withAlpha(0.35),
  sel: Cesium.Color.fromCssColorString("#2BB3A3")
};
const state = { buildings: [], filterMin: 0, selected: null };
let bangunanDS = null, konturDS = null;

const prop = (e, key) => {
  const p = e.properties && key ? e.properties[key] : undefined;
  return p && typeof p.getValue === "function" ? p.getValue(Cesium.JulianDate.now()) : undefined;
};
const fmt = (v, d = 1) => (v == null || isNaN(v) ? "-" : Number(v).toFixed(d));

function buildDescription(e) {
  const rows = [
    ["ID", prop(e, F.id)], ["Nama", prop(e, F.nama)], ["Jenis objek", prop(e, F.jenis)],
    ["Tinggi bangunan", `${fmt(e._dt.tinggi)} m`],
    ["Elevasi dasar (elipsoid)", `${fmt(e._dt.base, 2)} m${e._dt.baseFromTerrain ? " (sampel terrain)" : ""}`],
    ["Elevasi atap (elipsoid)", `${fmt(e._dt.base + e._dt.tinggi, 2)} m`],
    ["Sumber tinggi", prop(e, F.sumber)]
  ];
  const shown = new Set(Object.values(F));
  for (const name of e.properties?.propertyNames ?? []) {
    if (!shown.has(name)) rows.push([name, prop(e, name)]);
  }
  return `<table class="cesium-infoBox-defaultTable">${rows
    .filter(r => r[1] !== undefined && r[1] !== null && r[1] !== "")
    .map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table>`;
}

function paint() {
  for (const e of state.buildings) {
    let c = COLORS.base;
    if (state.filterMin > 0) c = e._dt.tinggi >= state.filterMin ? COLORS.hit : COLORS.dim;
    if (e === state.selected) c = COLORS.sel;
    if (e._dt.color !== c) {
      e._dt.color = c;
      e.polygon.material = c;
    }
  }
  requestRender();
}

async function loadBuildings() {
  try {
    bangunanDS = await Cesium.GeoJsonDataSource.load(CFG.BUILDINGS_URL);
  } catch (err) {
    toast(`Gagal memuat ${CFG.BUILDINGS_URL}. Cek nama file dan jalankan lewat server.`);
    return;
  }
  const provider = await terrainProviderReady();
  const needBase = [];

  for (const e of bangunanDS.entities.values) {
    if (!e.polygon) continue;
    const base = prop(e, F.base);
    e._dt = {
      tinggi: Number(prop(e, F.tinggi)) || 0,
      base: base === undefined || base === null || base === "" ? null : Number(base),
      baseFromTerrain: false
    };
    if (e._dt.base === null) needBase.push(e);
    e.name = String(prop(e, F.nama) ?? prop(e, F.id) ?? "Bangunan");
    state.buildings.push(e);
  }

  // Kolom base_elev tidak ada: ambil tinggi tanah dari terrain di titik tengah footprint
  if (needBase.length) {
    const now = Cesium.JulianDate.now();
    const carto = needBase.map(e => Cesium.Cartographic.fromCartesian(
      Cesium.BoundingSphere.fromPoints(e.polygon.hierarchy.getValue(now).positions).center));
    if (provider) {
      try { await Cesium.sampleTerrainMostDetailed(provider, carto); } catch (_) { /* biarkan 0 */ }
    }
    needBase.forEach((e, i) => {
      e._dt.base = provider ? (carto[i].height || 0) : 0;
      e._dt.baseFromTerrain = true;
    });
    if (!provider) toast("Kolom base_elev tidak ada dan terrain tidak aktif, bangunan diletakkan di elevasi 0.");
  }

  for (const e of state.buildings) {
    e.polygon.height = e._dt.base;
    e.polygon.extrudedHeight = e._dt.base + e._dt.tinggi;
    e.polygon.outline = false;
    e.polygon.shadows = Cesium.ShadowMode.ENABLED;
    e.description = buildDescription(e);
  }
  paint();
  viewer.dataSources.add(bangunanDS);
  viewer.flyTo(bangunanDS, { duration: 2,
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-35), 0) });

  // Statistik ringkas dan batas slider tinggi
  const h = state.buildings.map(e => e._dt.tinggi);
  const maxH = Math.ceil(Math.max(...h, 1));
  $("sTinggi").max = maxH;
  const jenis = {};
  state.buildings.forEach(e => { const j = prop(e, F.jenis) ?? "lainnya"; jenis[j] = (jenis[j] || 0) + 1; });
  $("statBangunan").innerHTML =
    `${state.buildings.length} bangunan, tinggi rata-rata ${fmt(h.reduce((a, b) => a + b, 0) / h.length)} m, ` +
    `tertinggi ${fmt(Math.max(...h))} m.<br>` +
    Object.entries(jenis).map(([k, v]) => `${k}: ${v}`).join("<br>");
}

let konturPromise = null;
async function ensureContours() {
  if (konturDS) return konturDS;
  if (!konturPromise) {
    konturPromise = Cesium.GeoJsonDataSource.load(CFG.CONTOUR_URL,
      { clampToGround: true, stroke: Cesium.Color.fromCssColorString("#F2A541"), strokeWidth: 1.5 })
      .then(ds => {
        konturDS = ds;
        konturDS.show = $("cKontur").checked;
        viewer.dataSources.add(konturDS);
        requestRender();
        return konturDS;
      })
      .catch(() => {
        $("cKontur").checked = false;
        $("cKontur").disabled = true;
        toast("Layer kontur gagal dimuat.");
        return null;
      });
  }
  return konturPromise;
}

loadBuildings();
if ($("cKontur").checked) ensureContours();

// ---------- Klik objek: highlight ----------
viewer.selectedEntityChanged.addEventListener(e => {
  state.selected = state.buildings.includes(e) ? e : null;
  paint();
});

// ---------- Layer control ----------
const on = (id, fn) => $(id).addEventListener("input", ev => fn(ev.target));
on("cOrtho", t => { orthoLayer.show = t.checked; requestRender(); });
on("aOrtho", t => { orthoLayer.alpha = Number(t.value); requestRender(); });
on("cHill", t => { hillLayer.show = t.checked; requestRender(); });
on("cSlope", t => { slopeLayer.show = t.checked; requestRender(); });
on("cKontur", async t => {
  if (t.checked && !konturDS) await ensureContours();
  if (konturDS) { konturDS.show = t.checked; requestRender(); }
});
on("cBang", t => { if (bangunanDS) { bangunanDS.show = t.checked; requestRender(); } });
on("cEnv", t => { envDS.show = t.checked; requestRender(); });
on("cTerr", t => {
  if (!terrainDTM) return toast("Terrain DTM belum diatur di config.js.");
  viewer.scene.setTerrain(t.checked ? terrainDTM : flatTerrain());
  if (!t.checked) toast("Terrain dimatikan: bangunan tampak melayang karena tingginya absolut.");
  requestRender();
});
$("btnHome").onclick = () => bangunanDS
  ? viewer.flyTo(bangunanDS, { offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-35), 0) })
  : viewer.camera.flyTo({ destination: AOI });

// ---------- Analisis 1: bayangan matahari ----------
function setJam(h) {
  const ymd = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Makassar" });
  const hh = String(Math.floor(h)).padStart(2, "0");
  const mm = String(Math.round((h % 1) * 60)).padStart(2, "0");
  viewer.clock.shouldAnimate = false;
  viewer.clock.currentTime = Cesium.JulianDate.fromIso8601(`${ymd}T${hh}:${mm}:00+08:00`);
  $("oJam").textContent = `${hh}:${mm}`;
  requestRender();
}
on("cShadow", t => {
  viewer.shadows = t.checked;
  viewer.terrainShadows = t.checked ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED;
  viewer.scene.globe.enableLighting = t.checked;
  if (t.checked) setJam(Number($("sJam").value));
  else requestRender();
});
on("sJam", t => setJam(Number(t.value)));

// ---------- Analisis 2: simulasi genangan ----------
$("sAir").min = CFG.WATER.min; $("sAir").max = CFG.WATER.max; $("sAir").step = CFG.WATER.step;
$("sAir").value = CFG.WATER.min; $("oAir").textContent = CFG.WATER.min;
const air = analisisDS.entities.add({
  name: "Simulasi genangan",
  show: false,
  rectangle: { coordinates: AOI, height: CFG.WATER.min,
    material: Cesium.Color.fromCssColorString("#2E8BC0").withAlpha(0.5) }
});
on("cAir", t => { air.show = t.checked; requestRender(); });
on("sAir", t => {
  air.rectangle.height = Number(t.value);
  $("oAir").textContent = t.value;
  if (!$("cAir").checked) { $("cAir").checked = true; air.show = true; }
  const terendam = state.buildings.filter(e => e._dt.base < Number(t.value)).length;
  air.description = `Muka air ${t.value} m (elipsoid). Bangunan dengan dasar di bawah muka air: ${terendam}.`;
  requestRender();
});

// ---------- Analisis 3: filter tinggi bangunan ----------
on("sTinggi", t => {
  state.filterMin = Number(t.value);
  $("oTinggi").textContent = t.value;
  const n = state.buildings.filter(e => e._dt.tinggi >= state.filterMin).length;
  $("hasilFilter").textContent = state.filterMin > 0 ? `${n} bangunan disorot` : "";
  paint();
});
