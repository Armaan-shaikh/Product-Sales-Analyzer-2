<div align="center">

# 📊 PIO Analyser (Product-in-Orders Analytics)

<p>
  <img src="https://img.shields.io/badge/BUILD-PASSING-22C55E?style=for-the-badge&logo=checkmarx&logoColor=white" alt="Build Passing" />
  <img src="https://img.shields.io/badge/NODE.JS-24.18.1-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 24.18.1" />
  <img src="https://img.shields.io/badge/REACT-19.0.1-61DAFB?style=for-the-badge&logo=react&logoColor=111111" alt="React 19" />
  <img src="https://img.shields.io/badge/VITE-8.4.1-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/TYPESCRIPT-7.0.2-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<p>
  <img src="https://img.shields.io/badge/EXPRESS-4.21.2-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/TAILWIND_CSS-4.3.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/RECHARTS-3.11.3-22B5BF?style=for-the-badge&logo=chartdotjs&logoColor=white" alt="Recharts 3" />
  <img src="https://img.shields.io/badge/EXCELJS-4.4.0-217346?style=for-the-badge&logo=microsoftexcel&logoColor=white" alt="ExcelJS" />
</p>

<p>
  <img src="https://img.shields.io/badge/MODULES-11_DOMAINS-7C3AED?style=for-the-badge" alt="11 Analytical Modules" />
  <img src="https://img.shields.io/badge/REST_APIS-26_ENDPOINTS-2563EB?style=for-the-badge" alt="26 REST Endpoints" />
  <img src="https://img.shields.io/badge/RUNTIME-PORTABLE_WIN64-0EA5E9?style=for-the-badge&logo=windows&logoColor=white" alt="Portable Windows x64 Runtime" />
  <img src="https://img.shields.io/badge/EXTERNAL_API_COST-%240.00_LOCAL-16A34A?style=for-the-badge" alt="$0.00 Local Execution" />
</p>

> A self-hosted, zero-login **Product-in-Orders (PIO)** retail sales analytics platform for multi-region `.csv` and `.xlsx` datasets across stores, products, pricing & discounts, market baskets, timing patterns, and automated data hygiene — bundled with a portable Windows runtime for one-click offline execution.

</div>

---

## 📌 Executive Summary

**PIO Analyser** transforms large regional retail order-line exports (up to **300 MB per file**) into instant, filterable executive intelligence across **11 specialized analytical domains**. Built as a single-server TypeScript monorepo with an in-memory pre-aggregated index engine, it delivers sub-50ms scoped queries, interactive SVG visualizations, 24 styled Excel (`.xlsx`) exports, and 14 automated data-quality checks — with **zero cloud login, zero external database, and zero paid API calls**.

```text
+---------------------------------------------------------------------------------------------------+
|                                   PIO ANALYSER LOCAL ARCHITECTURE                                 |
+---------------------------------+---------------------------------+-------------------------------+
|   FRONTEND SPA (Port 3000)      |   EXPRESS 4 ENGINE (server.ts)  |   IN-MEMORY STORE & EXPORTS   |
|---------------------------------|---------------------------------|-------------------------------|
| • React 19 + TypeScript 7       | • 26 Scoped REST API Endpoints  | • DatasetSlice Map Indexes    |
| • Vite 8 + Tailwind CSS 4       | • Multer + 4 MB Chunked Upload  | • Uint32Array Basket Engine   |
| • Recharts 3 SVG Visualizations | • csv-parse (256 KB Stream)     | • 14-Rule Data Audit Engine   |
| • 11 Workspace Modules          | • ExcelJS Streaming Parser      | • 24 XLSX + Sanitized CSV     |
+---------------------------------+---------------------------------+-------------------------------+
|                         BUNDLED PORTABLE RUNTIME (runtime/node.exe v24.18.1)                      |
|                    Zero Global Install • One-Click Launch (Start PIO Analyser.bat)                |
+---------------------------------------------------------------------------------------------------+
```

---

## 📸 Application Showcase

### 1. Multi-Region Import & Baseline Validation
Drag-and-drop regional `.csv` / `.xlsx` exports (automatically chunked above 4 MB) or load the built-in 4-region sample dataset (`28,361` rows across `104` stores and `71` SKUs) with SHA-256 duplicate detection and 34-column schema verification.

![Import Data Workspace](docs/screenshots/01-import-workspace.png)

---

### 2. Product Info & Single-SKU Deep Dive
Search and filter across the catalog, inspect overall revenue percentile rank, store coverage %, MRP realization, top/lowest selling outlets, and daily SKU sales trajectory.

![Product Info Module](docs/screenshots/02-product-info.png)

---

### 3. Product Sales & Regional Trajectory
Compare daily trading trajectories, regional revenue benchmarks, and ranked SKU performance tables sortable by sales value, quantity, or order count.

![Product Sales Module](docs/screenshots/03-product-sales.png)

---

### 4. Product Concentration & Pareto Dependency
Quantify catalog risk with the **Herfindahl-Hirschman Index (HHI)**, 50% / 80% / 90% Pareto SKU thresholds, Top-N dependency cohorts, and category-level concentration breakdowns.

![Product Concentration Module](docs/screenshots/04-product-concentration.png)

---

### 5. Timing Analysis & Intra-Month Demand Patterns
Pinpoint peak trading dates, weekday averages, hourly order curves, and 7×24 weekday-hour operational heatmaps across the active period.

![Timing Analysis Module](docs/screenshots/05-timing-patterns.png)

---

### 6. Product Data Checks (14-Rule Audit Engine)
Automatically audit every ingested row for missing IDs, scientific-notation barcode corruption (`8.30611E+12`), multi-barcodes, price/MRP anomalies, high discount outliers, and cross-file metadata drift — with formula-injection-safe CSV/XLSX exports.

![Product Data Checks Module](docs/screenshots/06-data-checks.png)

---

## 🚀 Quick Start (Zero-Install Portable Mode)

This repository includes a bundled Windows x64 Node.js runtime (`runtime/`), pre-installed `node_modules/`, and a prebuilt production bundle (`dist/`). **No global Node.js install, `npm install`, or AI Studio login is required.**

```bash
git clone https://github.com/Armaan-shaikh/Product-Sales-Analyzer-.git
cd Product-Sales-Analyzer-
```

1. Double-click **`Start PIO Analyser.bat`** inside the folder.
2. The launcher automatically uses `runtime\node.exe` (`v24.18.1`), starts the Express server on **`http://localhost:3000`**, and opens your browser.
3. Drag and drop your regional `.xlsx` or `.csv` files into **Import Data** (or click **Load 4-Region Sample PIO Data**).

> **Tip:** Keep the launcher terminal window open while using the app. Press `Ctrl+C` or close the window to stop the server.

---

## 🧩 11 Analytical Modules

| # | Module | Key Capabilities |
|---|---|---|
| `01` | **Import Data** | Streaming `.csv`/`.xlsx` upload (up to 300 MB/file, 4 MB binary chunks), SHA-256 deduplication, 34-column regex mapper |
| `02` | **Product Info** | Single-SKU deep dive, percentile rank, store coverage %, top/bottom outlets, daily SKU trend |
| `03` | **Product Sales** | Ranked product sales table, daily sales & order time series, regional AOV comparison |
| `04` | **Product Contribution** | Revenue & quantity contribution shares across categories, sub-categories, and SKUs |
| `05` | **Product Concentration** | HHI concentration score, Top-N cohorts (10/20/30/50/100), 50%/80%/90% Pareto curves |
| `06` | **Product Assessment Comparison** | Unit-aware side-by-side comparison for up to 6 SKUs or 1 SKU across up to 40 stores/regions |
| `07` | **Top of Each Store** | Top-N (10–50) bestsellers and Bottom-N (5–25) slowest active SKUs per store or region |
| `08` | **Price & Discount Analysis** | Discount leakage, MRP realization %, promo effectiveness, category discounting, payment split |
| `09` | **Product Bundles & Basket Analysis** | Order-grouped market basket mining (Support, Confidence, Lift) & Gift Hamper bundles |
| `10` | **Timing Analysis (Patterns)** | Intra-month daily trends, weekday averages, 24-hour distribution, 7×24 weekday-hour heatmap |
| `11` | **Product Data Checks** | 14 automated hygiene rules, cross-file metadata conflict checks, Clean Row Rate %, CSV/XLSX export |

---

## 🗂️ 34-Column Canonical PIO Schema

<details>
<summary><strong>Click to view all 6 required + 28 optional normalized columns</strong></summary>

* **Required Canonical Columns (6):**
  `Store Name` · `Order ID` *(falls back to `Invoice Number`)* · `Product ID` · `Product` (Name) · `Quantity Ordered` · `Gross Sale`
* **Enriched Optional Columns (28):**
  `Store ID` · `Region` *(auto-inferred from filename if absent)* · `Reference Order ID` · `Invoice Number` · `Order Sub ID` · `Order Date` · `Order Time` · `Size` · `Category` · `Brand` · `Sub Category` · `Barcode` · `Batch Variant ID` · `HSN / SAC Code` · `Unit` · `Void Amount` · `MRP` · `Void Quantity` · `Void Date` · `Void Time` · `Void Flag` · `Manufacturer ID` · `Discount Total Value` · `Discount Remarks` · `Discount IDs` · `Discount Names` · `Payment Mode` · `Bundle ID` · `Bundle Name`

</details>

---

## 🔌 REST API & Export Inventory

| Group | Endpoints | Notes |
|---|---|---|
| **System & Upload** | `GET /api/health` · `POST /api/upload` · `POST /api/upload/init` · `POST /api/upload/chunk` · `POST /api/upload/complete` · `POST /api/upload/abort` | Multipart `<= 4 MB`, sequential binary chunks up to `300 MB/file` |
| **Workspace & Jobs** | `POST /api/sample` · `GET /api/jobs` · `GET /api/jobs/:jobId` · `GET /api/overview` · `DELETE /api/files/:fileId` · `POST /api/reset` | Async background job polling + regional/store scope filtering |
| **Analytics Modules** | `GET /api/products` · `GET /api/products/:productId` · `GET /api/analytics/sales` · `GET /api/analytics/contribution` · `GET /api/analytics/concentration` · `GET /api/analytics/comparison` · `GET /api/analytics/top-of-store` · `GET /api/analytics/price-discount` · `GET /api/analytics/basket` · `GET /api/analytics/timing` · `GET /api/analytics/data-checks` | Pre-aggregated in-memory queries |
| **Exports** | `GET /api/export/xlsx` · `GET /api/analytics/data-checks/export` | 24 styled Excel workbook list IDs + formula-safe CSV |

---

## 🛡️ Security & Performance Guardrails

* **CSV / XLSX Formula Injection Guard:** Cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'` before export.
* **Path Traversal Prevention:** Upload temp paths are validated against `UPLOAD_DIR + path.sep` and unlinked automatically after ingestion.
* **Streaming Memory Efficiency:** Uses `256 KB` CSV stream buffers, `ExcelJS` streaming `WorkbookReader` with `setImmediate()` yields every 5,000 rows, and `Uint32Array` basket dictionaries.
* **Zero External Data Leakage:** Uploaded datasets stay strictly in local server RAM during your session; `@google/genai` and `dotenv` template dependencies are never invoked.

---

## 🛠️ Developer Commands

```bash
# Start development server (Express + Vite HMR on port 3000)
npm.cmd run dev

# Run TypeScript type check
npm.cmd run lint

# Build production frontend bundle into dist/
npm.cmd run build

# Run production server (set NODE_ENV=production first)
node server.ts
```

> **Windows PowerShell Note:** Use `npm.cmd` if PowerShell execution policy restricts `npm.ps1`.
