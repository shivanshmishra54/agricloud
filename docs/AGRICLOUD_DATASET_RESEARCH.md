# AgriCloud — Sugarcane Dataset Research & Verification Report

**Research Date:** 2026-12-06  
**Crop Scope:** `sugarcane` only (all non-sugarcane and unknown-crop datasets rejected).  
**Hardware Alignment:** 2 Soil Moisture Sensors (`SOIL_01`, `SOIL_02`), 1 DHT22 (Temperature °C + optional Humidity %), 1 Relay (`ON`/`OFF`/`UNKNOWN`), ESP32 timestamps.

---

## 1. Researched Public Sugarcane Datasets

### A. Mendeley Data — *Soil moisture and temperature data in agricultural soil* (Recommended External Dataset)
- **Source / Publisher:** Jose Maria Manzano, Luis Orihuela, Erid Pacheco, Mario Pereira (Universidad Loyola Andalucía / Universidad de Huelva), hosted on Mendeley Data.
- **URL / DOI:** `https://data.mendeley.com/datasets/fpbfmc9vnm` (`10.17632/fpbfmc9vnm.2`)
- **Year & Region:** 2022 (published March 2023), active **sugarcane field in Paraguay**.
- **Records:** `15,776` time-series measurements across `12` wireless soil sensor nodes (`Node_ID` 1–12), March 9–31, 2022 (`Manzano2022COMPAG_data.csv`, `568,495` bytes; `Manzano2022COMPAG_coordinates.csv`, `207` bytes).
- **Features & Units:** `Timestamp ('t')`, `Node_ID`, `Temperature ('z_T', °C — soil temperature)`, `Soil moisture ('z_M', %)`, spatial `x, y` (meters). Reported manufacturer noise `< 2%`.
- **License:** **CC BY 4.0** (verified via Mendeley Data public API).
- **Download Verification Status:** Public metadata API succeeded (`CC BY 4.0`, exact file sizes & URLs verified), while automated CDN file download returned `HTTP 403 / HTTP 502` from Mendeley's CDN in this automated environment.
- **Compatibility Assessment:**
  - *Strengths:* Genuine field sugarcane soil moisture time-series (`%`) suitable for multi-node chronological & group-aware forecasting and anomaly testing.
  - *Limitations:* `z_T` measures **soil** temperature rather than DHT22 **air** temperature, and there are no relative humidity or pump/relay status columns. Ingestion loader (`ml/preprocessing/loaders.py`) supports loading `Manzano2022COMPAG_data.csv` immediately once placed manually in `ml/data/external/`.

### B. Zenodo — *Sugarcane Irrigation Dataset for SIDSS Framework*
- **Source / Publisher:** Avinash Kumar & Lal Bahadur Roy (NIT Patna, India), hosted on Zenodo.
- **URL / DOI:** `https://zenodo.org/records/20186053` (`10.5281/zenodo.20186053`)
- **Features:** Stomatal status, N, P, chlorophyll, leaf moisture, soil pH, soil humidity, microclimatic temperature, wind speed; targets: computed irrigation (L/day) and yield.
- **Download Verification Status:** Zenodo API request timed out during verification (`The read operation timed out`).
- **Compatibility Assessment:** **Rejected for direct hardware inference** because it depends on N/P, chlorophyll, stomatal, soil pH, and wind-speed inputs that do not exist on our ESP32 prototype.

### C. Agronomic Reference Sources (Non-Tabular / Non-Raw Training Data)
1. **FAO Irrigation and Drainage Paper No. 56 (FAO-56):** Defines sugarcane crop coefficients ($K_{c\,\text{ini}} = 0.40$, $K_{c\,\text{mid}} = 1.25$, $K_{c\,\text{end}} = 0.75$) and stage durations (virgin vs. ratoon cane). Used strictly as documented agronomic reference — **not** treated as raw ML training rows.
2. **ICAR-IISR (Indian Institute of Sugarcane Research, Lucknow):** Defines critical sugarcane phases in subtropical India (Germination `0–60d`, Formative `60–130d` [most critical], Grand Growth `130–250d`, Maturation `250d+` where pre-harvest moisture stress aids sucrose accumulation) and `< 50%` Available Soil Moisture (ASM) depletion principles. Used to ground configurable stage profiles in `ml/agronomy/sugarcane.py`.

---

## 2. Rejected / Excluded Dataset Categories

- **Multi-Crop / Generic "Smart Agriculture" Kaggle CSVs** (e.g., mixed rice/wheat/cotton/maize datasets without verified sugarcane-only subsets or containing unverified synthetic targets): Rejected under strict `crop_type = sugarcane` policy.
- **Weather / Rainfall / NPK / pH / Yield-Only Tables:** Rejected because our current hardware lacks rain gauge, pH, NPK, and flow sensors.

---

## 3. Current Local & Cloud Data Status

| Source | Crop Type | Status | Real Field Readiness |
|---|---|---|---|
| MongoDB Atlas (`agricloud.sensor_readings`, `LIVE`) | `sugarcane` | `0` rows | **Not Ready — Hardware Data Collection Required** |
| MongoDB Atlas (`agricloud.sensor_readings`, `MOCK`) | `sugarcane` | `48` synthetic rows | Demo/UI testing only |
| `ml/data/demo_sugarcane_telemetry.csv` | `sugarcane` | `144` synthetic rows | Pipeline smoke-testing & UI demonstration only |

**Conclusion:** No verified real-world sugarcane telemetry file is currently downloaded in the workspace. Therefore, the real-data production model remains **`NOT_TRAINED` / `INSUFFICIENT_DATA`** until real ESP32 observations (or manually downloaded `Manzano2022COMPAG_data.csv`) are ingested and validated.
