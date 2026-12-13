# Digital Twin KIPP IKN

Prototipe Digital Twin Kawasan Inti Pusat Pemerintahan (KIPP) IKN berbasis CesiumJS.
Menampilkan orthophoto UAV, terrain dari DTM hasil olahan, bangunan LOD1 beratribut,
serta data lingkungan dinamis dari Open-Meteo (cuaca, kualitas udara) dan TomTom (lalu lintas).

## Fitur
- Orthophoto, hillshade, slope, kontur, terrain DTM, bangunan LOD1 (layer control + transparansi)
- Navigasi 3D (zoom, pan, tilt, orbit) dan tombol kembali ke KIPP
- Klik bangunan untuk atribut (ID, nama, jenis, tinggi, elevasi dasar dan atap)
- Data lingkungan via REST API, diperbarui otomatis, cache di server, log histori `logs/env_log.csv`
- Indikator 3D: label kondisi (warna kategori AQI), panah angin, ruas jalan berwarna kepadatan
- Peringatan ambang (AQI, hujan, kemacetan) dan grafik 24 jam (suhu, hujan, PM2.5)
- Analisis: bayangan matahari per jam, simulasi genangan dari DTM, filter tinggi bangunan

## Prasyarat
- Node.js 18 atau lebih baru
- Akun Cesium ion (jika terrain diolah di ion) dan API key TomTom 

## Cara menjalankan
1. Letakkan data di `public/data/`
2. Isi `public/js/config.js`: batas AOI, mode terrain, token dan Asset ID ion, nama kolom atribut, rentang muka air.
3. Salin `.env.example` menjadi `.env`, isi LAT, LON (titik tengah AOI), TOMTOM_KEY, TOMTOM_POINTS.
4. Jalankan:
   ```
   npm install
   npm start
   ```
5. Buka http://localhost:3000

Jangan membuka `index.html` dengan klik ganda. Data API hanya bisa diambil lewat server.

## Arsitektur
```
Browser (CesiumJS + Chart.js)
   |  /api/env (tiap REFRESH_MINUTES)       |  file statis (tile, GeoJSON, terrain)
   v                                        v
server.js (Express: cache CACHE_MINUTES, log CSV, API key tersimpan di .env)
   |--> Open-Meteo Forecast API      suhu, kelembapan, hujan, angin
   |--> Open-Meteo Air Quality API   PM2.5, PM10, US AQI
   '--> TomTom Flow Segment Data     kecepatan, waktu tempuh, penutupan jalan
```

## Struktur
```
server.js            server lokal + proxy API
public/index.html    halaman aplikasi
public/js/config.js  pengaturan data (WAJIB diisi)
public/js/app.js     Tahap C: viewer, layer, bangunan, klik atribut, analisis
public/js/env.js     Tahap D: data API, panel, indikator 3D, peringatan, grafik
public/css/style.css tampilan
logs/env_log.csv     riwayat data (dibuat otomatis)
```

## Catatan dan keterbatasan
- Cesium memakai tinggi elipsoid. DTM dan kolom `base_elev` harus sudah dikonversi dari tinggi orthometrik.
  Jika `base_elev` tidak ada, elevasi dasar diambil otomatis dari terrain di titik tengah footprint.
- Resolusi data kualitas udara Open-Meteo (CAMS) sekitar 11 km, nilainya mewakili kawasan, bukan per bangunan.
- Ruas jalan baru di IKN bisa belum tercakup TomTom.
- Simulasi genangan bersifat visual (bidang air datar), bukan model hidrologi.
- Untuk rekaman video, CACHE_MINUTES dan REFRESH_MINUTES boleh diturunkan sementara ke 1.

## Atribusi
Data cuaca: Open-Meteo.com. Data kualitas udara: Copernicus Atmosphere Monitoring Service (CAMS) melalui Open-Meteo.
Lalu lintas: TomTom. Peta dasar: OpenStreetMap contributors. Visualisasi: CesiumJS, Chart.js.
