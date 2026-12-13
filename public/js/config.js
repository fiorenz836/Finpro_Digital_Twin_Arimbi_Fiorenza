window.DT_CONFIG = {
  // Batas AOI 
  AOI: { west: 116.695932, south: -0.988092, east: 116.722461, north: -0.957119 },

  // Terrain dari DTM: 
  TERRAIN_MODE: "ion",
  ION_TOKEN: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImgxYzFod29aNnFHRTU1TlkiLCJqdGkiOiJkNjgzMWM2ZC00N2M5LTQwMDQtODRkNC1lYjBlN2JkYTdiOWEiLCJpZCI6NTY2MDM0LCJpc3MiOiJodHRwczovL2FwaS5jZXNpdW0uY29tIiwiYXVkIjoidW5kZWZpbmVkX2RlZmF1bHQiLCJpYXQiOjE3OTY4ODczNDZ9.yfQS_frb4zxZJ91PzAAIJ7CvdgHRy8cUzWqXRDfjBeo",
  ION_TERRAIN_ASSET_ID: 6251151,
  LOCAL_TERRAIN_URL: "data/terrain/",   // tidak dipakai karena mode "ion"

  TILES: {
    ortho:     { url: "data/ortho/{z}/{x}/{y}.png",     maxZoom: 19 },
    hillshade: { url: "data/hillshade/{z}/{x}/{y}.png", maxZoom: 18 },
    slope:     { url: "data/slope/{z}/{x}/{y}.png",     maxZoom: 18 }
  },

  BUILDINGS_URL: "data/bangunan.geojson",
  CONTOUR_URL: "data/kontur.geojson",

  FIELDS: { id: "id", nama: "nama", jenis: "jenis", tinggi: "tinggi_m", base: "", sumber: "sumber" },

  // Rentang slider muka air simulasi genangan (meter, elipsoid). Isi sekitar elevasi min-max DTM.
  WATER: { min: 40, max: 140, step: 0.5 },

  // Interval ambil data di browser (menit). Server juga punya cache sendiri (.env).
  REFRESH_MINUTES: 10,

  // Ambang peringatan
  ALERT: { aqi: 150, rainMmPerHour: 10, trafficRatio: 0.5 }
};
