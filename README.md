
 <div align="center">
 ⚡ <span style="color:#00D9FF">Battery</span><span style="color:#A855F7">Lens</span>

**AI-POWERED EV BATTERY INTELLIGENCE**
<img src="./assets/batterylens-banner.svg.png" width="100%" alt="BatteryLens Banner" />

<br/>

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:080B16,45:111A2E,100:24113B&height=190&section=header&text=BatteryLens&fontSize=65&fontColor=FFFFFF&fontAlignY=42&desc=AI-Powered%20EV%20Battery%20Health%20%26%20Buyer%20Intelligence&descSize=16&descAlignY=68&animation=fadeIn" width="100%" />

<br/>

<img src="https://img.shields.io/badge/AI%20%2B%20Machine%20Learning-Battery%20Intelligence-9B5DE5?style=for-the-badge&logo=probot&logoColor=white" />
<img src="https://img.shields.io/badge/Frontend-React%2019-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
<img src="https://img.shields.io/badge/Backend-Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
<img src="https://img.shields.io/badge/Status-Deployed-00D09C?style=for-the-badge&logo=render&logoColor=white" />

<br/><br/>

**Understand Battery Health. Estimate Real Range. Buy EVs with Confidence.**

An AI-powered EV battery analysis platform that transforms battery-aging research into understandable buyer intelligence.

<br/>

<a href="https://batterylens-r08b.onrender.com/">
<img src="https://img.shields.io/badge/🚀_LIVE_DEMO-Visit_BatteryLens-00D09C?style=for-the-badge" />
</a>
&nbsp;
<a href="https://github.com/Sanhita2006/BatteryLens">
<img src="https://img.shields.io/badge/💻_SOURCE_CODE-GitHub-9B5DE5?style=for-the-badge&logo=github&logoColor=white" />
</a>

</div>

---

## 🟣 01 — PROJECT OVERVIEW

<table>
<tr>
<td width="65%">

### What is BatteryLens?

BatteryLens is an AI-powered EV battery health analysis and buyer intelligence platform designed to help users understand the condition of an electric vehicle's battery before making a purchase decision.

It estimates battery **State of Health (SoH)**, calculates realistic driving range, explains model predictions, and generates an understandable buyer report.

Instead of relying only on the range displayed on an EV dashboard, BatteryLens helps users explore how battery age, usage, charging habits, and driving conditions may affect battery performance.

</td>
<td width="35%" align="center">

<img src="https://img.shields.io/badge/EV_BATTERY-INTELLIGENCE-00D09C?style=for-the-badge" />

<br/><br/>

<img src="https://img.shields.io/badge/SoH-Health%20Estimation-9B5DE5?style=flat-square" />

<img src="https://img.shields.io/badge/Range-Realistic%20Prediction-00B4D8?style=flat-square" />

<img src="https://img.shields.io/badge/AI-Buyer%20Insights-FF4D8D?style=flat-square" />

</td>
</tr>
</table>

### The Problem

- EV buyers often cannot independently evaluate battery degradation.
- Dashboard range estimates may not reflect realistic driving conditions.
- Battery health information can be difficult to interpret.
- Buyers need understandable evidence and questions to ask sellers.

### The Solution

BatteryLens combines a browser-based battery prediction engine, uncertainty estimation, explainable AI, listing extraction, and buyer-focused reporting into one platform.

<div align="center">
<table>
<tr>
<td width="50%" align="center">

<img src="./assets/ev-battery-overview.webp.png" width="100%" alt="EV Battery Overview" />

</td>
<td width="50%" align="center">

<img src="./assets/ev-battery-platform.webp.png" width="100%" alt="EV Battery Platform" />

</td>
</tr>
</table>
</div>

---

## 🔵 02 — CORE FEATURES

<table>
<tr>
<td width="50%">

### 🟢 Battery Health Estimation

- Estimates battery State of Health (SoH).
- Displays calibrated 80% and 90% uncertainty bands.
- Supports vehicle and usage inputs.
- Includes scenario presets.

</td>
<td width="50%">

### 🔵 Realistic Driving Range

- Estimates practical driving range.
- Adjusts energy consumption assumptions.
- Compares predicted range with dashboard claims.
- Highlights the Range Reality Gap.

</td>
</tr>
<tr>
<td width="50%">

### 🟣 Explainable AI

- SHAP-based feature contributions.
- Shows which inputs influence the estimate.
- Makes model outputs easier to interpret.
- Displays uncertainty instead of only one number.

</td>
<td width="50%">

### 🩷 AI Buyer Intelligence

- Generates buyer-focused summaries.
- Creates seller inspection checklists.
- Supports listing text and dashboard image extraction.
- Includes deterministic fallback reports.

</td>
</tr>
<tr>
<td width="50%">

### 🟡 Model Validation

- Ridge baseline vs XGBoost.
- Train/test evaluation.
- Leave-One-Battery-Out validation.
- Conformal uncertainty calibration.

</td>
<td width="50%">

### 🟠 Reports & History

- One-page PDF report export.
- Optional user accounts.
- EV garage and battery history.
- Saved reports and EV listings.

</td>
</tr>
</table>

---

## 🟣 03 — HOW BATTERYLENS WORKS

The platform transforms user-provided vehicle information into battery health estimates and buyer insights.

```mermaid
flowchart TD
    A["🚗 Vehicle Information"] --> B["⚙️ Input Processing"]
    B --> C["🔋 Battery Intelligence Engine"]
    C --> D["📊 State of Health Estimation"]
    C --> E["🛣️ Realistic Range Calculation"]
    C --> F["🧠 SHAP Explainability"]
    D --> G["📈 Uncertainty Analysis"]
    E --> H["⚖️ Range Reality Gap"]
    F --> I["🤖 Buyer Intelligence"]
    G --> I
    H --> I
    I --> J["📄 Buyer Summary & PDF Report"]

    classDef input fill:#102B38,stroke:#00D9FF,color:#FFFFFF,stroke-width:2px
    classDef engine fill:#25183D,stroke:#A855F7,color:#FFFFFF,stroke-width:2px
    classDef analysis fill:#12352D,stroke:#00D09C,color:#FFFFFF,stroke-width:2px
    classDef output fill:#401B35,stroke:#FF4D8D,color:#FFFFFF,stroke-width:2px

    class A,B input
    class C,D,E,F,G,H engine
    class I analysis
    class J output
```

### Main Processing Stages

| Stage | Responsibility |
|---|---|
| Input | Collect vehicle age, odometer, charging habits, climate and other inputs |
| Processing | Convert user inputs into model-compatible features |
| Prediction | Estimate battery SoH using the exported model bundle |
| Range | Calculate realistic driving range |
| Explainability | Identify feature contributions through SHAP |
| AI Analysis | Generate buyer-oriented explanations and checklists |
| Export | Present results and generate a PDF report |

---

## 🔷 04 — SYSTEM ARCHITECTURE

BatteryLens follows a modular architecture that separates the browser-based machine learning engine, backend services, AI integrations, and offline model training pipeline.

```mermaid
flowchart TB
    USER(["👤 User"])

    subgraph FRONTEND["🌐 FRONTEND — REACT + TYPESCRIPT"]
        UI["React Application"]
        EST["Estimator & Input Controls"]
        ENGINE["Battery Engine"]
        BUNDLE[("modelBundle.json")]
        EXPLAIN["SHAP & Range Analysis"]
        PDF["PDF Export"]
    end

    subgraph BACKEND["⚙️ BACKEND — EXPRESS"]
        API["Express Server"]
        AUTH["Account & Authentication API"]
        ACCOUNT["Garage / History / Reports"]
        ASSIST["AI Assistant"]
        EXTRACT["Listing Extraction API"]
        REPORT["Buyer Report API"]
    end

    subgraph STORAGE["🗄️ DATA STORAGE"]
        DB[("SQLite Database")]
        FILES[("Report File Storage")]
    end

    subgraph AI["🤖 AI SERVICES"]
        GEMINI["Gemini API"]
        GUARD["Numeric Hallucination Guard"]
        FALLBACK["Deterministic Fallback"]
    end

    subgraph TRAINING["🧪 OFFLINE ML PIPELINE"]
        DATA["NASA Battery Aging Data"]
        PY["Python Training Pipeline"]
        XGB["XGBoost + Calibration"]
        EXPORT["Model Bundle Export"]
    end

    USER --> UI
    UI --> EST
    EST --> ENGINE
    ENGINE --> BUNDLE
    ENGINE --> EXPLAIN
    EXPLAIN --> PDF

    UI <-->|"/api/*"| API
    API --> AUTH
    API --> ACCOUNT
    API --> ASSIST
    API --> EXTRACT
    API --> REPORT

    AUTH --> DB
    ACCOUNT --> DB
    ACCOUNT --> FILES

    ASSIST --> GEMINI
    EXTRACT --> GEMINI
    REPORT --> GEMINI
    GEMINI --> GUARD
    GUARD --> FALLBACK

    DATA --> PY
    PY --> XGB
    XGB --> EXPORT
    EXPORT -.-> BUNDLE

    classDef frontend fill:#102B38,stroke:#00D9FF,color:#FFFFFF
    classDef backend fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef storage fill:#12352D,stroke:#00D09C,color:#FFFFFF
    classDef ai fill:#401B35,stroke:#FF4D8D,color:#FFFFFF
    classDef training fill:#352B13,stroke:#FBBF24,color:#FFFFFF

    class UI,EST,ENGINE,BUNDLE,EXPLAIN,PDF frontend
    class API,AUTH,ACCOUNT,ASSIST,EXTRACT,REPORT backend
    class DB,FILES storage
    class GEMINI,GUARD,FALLBACK ai
    class DATA,PY,XGB,EXPORT training
```

### Architecture Highlights

- **Frontend:** React and TypeScript handle user interaction and battery analysis.
- **Battery Engine:** Runs the exported machine learning model bundle in the browser.
- **Backend:** Express provides account management, report storage, assistant and listing APIs.
- **Database:** SQLite stores account-related information.
- **AI Integration:** Gemini supports assistant responses, listing extraction and buyer reports.
- **Training Pipeline:** Python trains and validates models offline before exporting the browser-ready bundle.

---

## 🟢 05 — BATTERY INTELLIGENCE ENGINE

The battery prediction engine is one of the central components of BatteryLens.

It uses the exported model bundle and user-provided vehicle information to estimate battery health.

```mermaid
flowchart TD
    A["Vehicle & Usage Inputs"] --> B["Feature Mapping"]
    B --> C["Model Bundle"]
    C --> D["XGBoost Prediction"]
    D --> E["SoH Estimate"]
    C --> F["Conformal Calibration"]
    F --> G["80% / 90% Prediction Bands"]
    E --> H["Battery Health Result"]
    G --> H
    H --> I["Buyer-Friendly Interpretation"]

    classDef a fill:#102B38,stroke:#00D9FF,color:#FFFFFF
    classDef b fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef c fill:#12352D,stroke:#00D09C,color:#FFFFFF

    class A,B a
    class C,D,F b
    class E,G,H,I c
```

### State of Health (SoH)

State of Health describes the battery's estimated remaining capacity relative to its original capacity.

Conceptually:

\[
SoH(\%) = \frac{\text{Current Capacity}}{\text{Original Capacity}}\times100
\]

BatteryLens estimates SoH using its trained model and mapped vehicle inputs. This is a model-based estimate, not a direct physical measurement of an EV battery pack.

### Uncertainty Estimation

A prediction should not be treated as perfectly exact.

BatteryLens displays calibrated prediction intervals:

- **80% interval:** A narrower uncertainty range.
- **90% interval:** A wider uncertainty range.

These intervals help communicate uncertainty around the estimate.

### Realistic Range Estimation

BatteryLens estimates practical driving range using battery capacity and adjusted energy consumption assumptions.

\[
\text{Estimated Range} \approx
\frac{\text{Usable Energy}}{\text{Adjusted Energy Consumption}}
\]

The Range Reality Gap compares the estimated practical range against the dashboard-claimed range.

---

## 🟣 06 — EXPLAINABLE AI WITH SHAP

BatteryLens includes explainability to make model predictions easier to understand.

```mermaid
flowchart LR
    A["Input Features"] --> B["Trained Model"]
    B --> C["SHAP Analysis"]
    C --> D["Feature Contributions"]
    D --> E["Visual Explanation"]
    E --> F["Buyer Understanding"]

    classDef a fill:#102B38,stroke:#00D9FF,color:#FFFFFF
    classDef b fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef c fill:#12352D,stroke:#00D09C,color:#FFFFFF

    class A a
    class B,C b
    class D,E,F c
```

SHAP helps identify how individual input features contribute to the model output.

This allows users to understand more than just the final SoH estimate.

**Why it matters:**

- Improves prediction transparency.
- Helps interpret feature influence.
- Makes machine learning outputs more understandable.
- Supports informed buyer discussions.

---

## 🩷 07 — AI BUYER INTELLIGENCE

BatteryLens combines machine learning outputs with AI-assisted explanations to produce buyer-oriented information.

### AI Workflow

```mermaid
flowchart TD
    A["Computed Battery Facts"] --> B["Buyer Report Request"]
    B --> C["Gemini AI"]
    C --> D["Numeric Validation Guard"]
    D --> E{"Numbers Grounded?"}
    E -->|Yes| F["Accept AI Report"]
    E -->|No| G["Deterministic Fallback"]
    F --> H["Buyer Summary"]
    G --> H
    H --> I["Seller Checklist"]
    I --> J["PDF Export"]

    classDef input fill:#102B38,stroke:#00D9FF,color:#FFFFFF
    classDef ai fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef safe fill:#12352D,stroke:#00D09C,color:#FFFFFF
    classDef output fill:#401B35,stroke:#FF4D8D,color:#FFFFFF

    class A,B input
    class C,D,E ai
    class F,G safe
    class H,I,J output
```

### Numeric Hallucination Guard

AI-generated reports can sometimes contain unsupported numbers.

BatteryLens includes a numeric validation guard that rejects buyer reports containing numbers that are not present in the computed facts and replaces them with a deterministic model-generated summary.

### Listing Intelligence

Users can provide vehicle listing text or a dashboard image.

The extraction workflow uses Gemini to identify relevant vehicle information, with an offline regex-based fallback when Gemini is unavailable.

---

## 🟡 08 — MODEL TRAINING & VALIDATION

BatteryLens uses an offline Python pipeline to train, evaluate, calibrate, and export its battery prediction model.

### Training Pipeline

```mermaid
flowchart TD
    A["NASA PCoE Battery Aging Data"] --> B["Data Download & Loading"]
    B --> C["Feature Engineering"]
    C --> D["Baseline Model"]
    D --> E["XGBoost SoH Model"]
    E --> F["Uncertainty Calibration"]
    F --> G["Range Model"]
    G --> H["SHAP Explainability"]
    H --> I["Web Bundle Export"]
    I --> J["modelBundle.json"]

    classDef data fill:#102B38,stroke:#00D9FF,color:#FFFFFF
    classDef train fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef validation fill:#352B13,stroke:#FBBF24,color:#FFFFFF
    classDef export fill:#12352D,stroke:#00D09C,color:#FFFFFF

    class A,B,C data
    class D,E,G train
    class F,H validation
    class I,J export
```

### Validation Strategy

| Validation Component | Purpose |
|---|---|
| Ridge Baseline | Establish a baseline comparison |
| XGBoost | Train the main SoH prediction model |
| Train/Test Evaluation | Evaluate predictive performance |
| Leave-One-Battery-Out | Test generalisation across held-out batteries |
| 80% Conformal Band | Calibrated uncertainty estimation |
| 90% Conformal Band | Wider uncertainty estimation |

Model validation metrics and held-out battery results are maintained in `src/data/modelBundle.json`.

---

## 🔵 09 — USER ACCOUNTS & DATA MANAGEMENT

BatteryLens supports both guest access and optional user accounts.

<table>
<tr>
<th align="center">👤 Guest Experience</th>
<th align="center">🔐 Signed-in Experience</th>
</tr>
<tr>
<td>

- Battery estimator
- Scenario presets
- Model validation
- Methodology
- AI and PDF features
- No account required for core analysis

</td>
<td>

- My Profile
- My EV Garage
- Battery History
- My Reports
- Saved EV Listings
- Save analysis and reports
- Garage vehicle picker

</td>
</tr>
</table>

### Backend Storage

```mermaid
flowchart TD
    A["Express API"] --> B["Account API"]
    B --> C["Authentication"]
    B --> D["EV Garage"]
    B --> E["Battery Analyses"]
    B --> F["Reports"]
    B --> G["Saved Listings"]
    B --> H["Chat History"]

    C --> DB[("SQLite")]
    D --> DB
    E --> DB
    F --> DB
    G --> DB
    H --> DB
    F --> FS[("Report Files")]

    classDef api fill:#25183D,stroke:#A855F7,color:#FFFFFF
    classDef db fill:#12352D,stroke:#00D09C,color:#FFFFFF

    class A,B,C,D,E,F,G,H api
    class DB,FS db
```

---

## 🔒 10 — SECURITY & RELIABILITY

BatteryLens incorporates multiple security and reliability measures.

| Security Layer | Implementation |
|---|---|
| Password Security | Argon2id password hashing |
| Session Management | Random 256-bit session tokens |
| Cookie Security | HttpOnly, SameSite and Secure in production |
| CSRF Protection | Request validation |
| Database Safety | Parameterized SQL queries |
| API Protection | Rate limiting and input validation |
| HTTP Security | Helmet and security headers |
| Content Security | Content Security Policy and HSTS |
| CORS | Configurable origin restrictions |
| Data Isolation | Per-user data separation |
| Report Integrity | SHA-256 report storage checks |

### Reliability Features

- Gemini is optional.
- Listing extraction has an offline fallback.
- Buyer reports use deterministic fallback logic.
- Core SoH estimation runs in the browser.
- Numeric hallucination guard protects buyer report generation.

---

## 🟣 11 — TECHNOLOGY STACK

### Frontend

<p align="center">
<img src="https://skillicons.dev/icons?i=react,ts,vite,tailwind&theme=dark" />
</p>

| Technology | Purpose |
|---|---|
| React 19 | User interface |
| TypeScript | Application logic |
| Vite | Development and build |
| Tailwind CSS 4 | Styling |
| Lucide React | Icons |
| jsPDF | PDF generation |

### Backend & AI

<p align="center">
<img src="https://skillicons.dev/icons?i=nodejs,express,sqlite&theme=dark" />
</p>

| Technology | Purpose |
|---|---|
| Node.js | Runtime |
| Express | Backend API |
| SQLite | Database |
| Google Gemini | AI-assisted workflows |

### Machine Learning & Data Science

<p align="center">
<img src="https://skillicons.dev/icons?i=python,sklearn&theme=dark" />
</p>

| Technology | Purpose |
|---|---|
| Python | Model training pipeline |
| pandas | Data processing |
| scikit-learn | Baseline models and validation |
| XGBoost | Main prediction model |
| joblib | Model artifact handling |
| SHAP | Model explainability |

---

## 🟢 12 — PROJECT STRUCTURE

```text
BatteryLens/
│
├── public/
│
├── scripts/
│
├── src/
│   ├── components/
│   │   ├── BatteryViz
│   │   ├── Shell
│   │   └── Opening
│   │
│   ├── pages/
│   │   ├── EstimatorPage
│   │   ├── ValidationPage
│   │   ├── MethodologyPage
│   │   └── WelcomePage
│   │
│   ├── hooks/
│   │   └── useEstimator.ts
│   │
│   ├── lib/
│   │   ├── batteryEngine.ts
│   │   ├── genaiGuard.ts
│   │   ├── pdfExport.ts
│   │   ├── presets.ts
│   │   └── fx.ts
│   │
│   └── data/
│       └── modelBundle.json
│
├── server/
│   ├── migrations/
│   ├── accountApi.ts
│   ├── assistant.ts
│   ├── db.ts
│   └── storage.ts
│
├── tests/
│
├── run_pipeline.py
├── check_outputs.py
├── server.ts
├── requirements.txt
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .env.example
│
├── AUDIT.md
├── DEPLOYMENT.md
├── SECURITY.md
└── TEST_REPORT.md
```

*This is a high-level project structure overview; it does not list every file.*

---

## 🟠 13 — INSTALLATION & LOCAL SETUP

### Prerequisites

- Node.js 22.13+
- npm
- Python 3.10+ (for Python tests and model training pipeline)
- Git

### Step 1 — Clone the Repository

```bash
git clone https://github.com/Sanhita2006/BatteryLens.git
```

```bash
cd BatteryLens
```

### Step 2 — Install Dependencies

```bash
npm install
```

### Step 3 — Configure Environment

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env.local
```

Add your Gemini API key if you want to use Gemini-powered features:

```env
GEMINI_API_KEY=your_api_key_here
```

Gemini is optional. The core battery estimator and deterministic fallback features can work without it.

### Step 4 — Run Database Migrations

```bash
npm run db:migrate
```

### Step 5 — Run Checks

```bash
npm run typecheck
npm test
npm run build
```

Python tests:

```bash
npm run test:py
```

### Step 6 — Start the Application

```bash
npm start
```

Open:

```text
http://localhost:3000
```

For development:

```bash
npm run dev
```

---

## 🔑 14 — ENVIRONMENT CONFIGURATION

The project supports environment-based configuration.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini API authentication |
| `GEMINI_SERVER_MODEL` | Server-side Gemini model |
| `GEMINI_MODEL` | Gemini model configuration |
| `PORT` | Server port |
| `DATABASE_PATH` | SQLite database location |
| `REPORTS_DIR` | Report storage directory |
| `CORS_ORIGINS` | Allowed CORS origins |
| `BATTERYLENS_ROOT` | Project root configuration |
| `APP_URL` | Application URL |
| `COOKIE_SECURE` | Secure cookie configuration |
| `TRUST_PROXY` | Proxy trust configuration |
| `SESSION_DAYS` | Session duration |
| `SMTP_HOST` | SMTP host |
| `SMTP_PORT` | SMTP port |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password |
| `SMTP_FROM` | Sender address |

Refer to `.env.example` and `DEPLOYMENT.md` for the complete configuration details.

---

## 🧪 15 — TESTING & QUALITY CHECKS

BatteryLens includes automated checks for frontend, backend, model-related utilities, and production behaviour.

<table>
<tr>
<td align="center" width="33%">

### <img src="https://img.shields.io/badge/76%2F76-PASS-00D09C?style=for-the-badge" />

**Node Tests**

</td>
<td align="center" width="33%">

### <img src="https://img.shields.io/badge/19%2F19-PASS-00B4D8?style=for-the-badge" />

**Python Tests**

</td>
<td align="center" width="33%">

### <img src="https://img.shields.io/badge/55%2F55-PASS-9B5DE5?style=for-the-badge" />

**Browser + SQLite Checks**

</td>
</tr>
</table>

| Test Category | Result |
|---|---|
| `npm test` | 76/76 passed |
| `npm run typecheck` | Clean |
| `npm run build` | Successful |
| `npm run test:py` | 19/19 passed |
| Browser + SQLite checks | 55/55 passed |
| Assistant browser checks | 8/8 passed |
| Production Chromium checks | CSP, PDF export and `/api/health` passed |

### Testing Notes

Some integrations were not verified through live external services during the reported test run:

- Real Gemini API calls.
- Real SMTP delivery.
- Audible sound.
- Multi-instance deployments.
- Python pipeline execution against the original NASA data.

Python tests use a labelled synthetic fixture; they do not establish real-world model accuracy.

---

## ⚠️ 16 — SCIENTIFIC LIMITATIONS

BatteryLens is a research-driven buyer intelligence prototype, not a certified EV battery diagnostic system.

**Important:** The underlying models are trained using public laboratory battery-aging data from NASA PCoE 18650 cells. These laboratory observations are mapped to buyer-visible EV input proxies.

They have **not been validated on real electric vehicles or production EV battery packs**.

Therefore:

- Predictions are estimates, not direct battery measurements.
- Laboratory-to-vehicle feature mapping introduces uncertainty.
- Results should not be treated as a guarantee of actual battery condition.
- Real EV battery health can depend on additional factors not captured by the model.
- A professional battery diagnostic assessment is still important before purchasing a used EV.

BatteryLens is intended to support exploration, learning, and informed buyer discussions—not replace professional inspection.

---

## 🚀 17 — DEPLOYMENT

BatteryLens has a live deployment.

<div align="center">

<img src="https://img.shields.io/badge/PLATFORM-RENDER-46E3B7?style=for-the-badge&logo=render&logoColor=black" />

<br/><br/>

<a href="https://batterylens-r08b.onrender.com/">
<img src="https://img.shields.io/badge/OPEN_LIVE_APPLICATION-00D09C?style=for-the-badge&logo=googlechrome&logoColor=white" />
</a>

<br/><br/>

**Live Application**

https://batterylens-r08b.onrender.com/

</div>

For deployment configuration, environment setup, storage requirements, and production considerations, see [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## 🔮 18 — FUTURE IMPROVEMENTS

- Validation using real-world EV battery datasets.
- Support for additional EV battery chemistries and vehicle models.
- Improved battery feature mapping.
- More robust cross-vehicle generalisation.
- Expanded degradation and range analysis.
- Additional buyer-focused comparison tools.
- More extensive model calibration and evaluation.

---

## 🩷 19 — PROJECT LINKS

<div align="center">

<table>
<tr>
<td align="center" width="50%">

### 🌐 LIVE APPLICATION

Explore BatteryLens and its battery analysis features.

<a href="https://batterylens-r08b.onrender.com/">
<img src="https://img.shields.io/badge/Launch_BatteryLens-00D09C?style=for-the-badge&logo=render&logoColor=white" />
</a>

</td>
<td align="center" width="50%">

### 💻 GITHUB REPOSITORY

Explore the source code and project documentation.

<a href="https://github.com/Sanhita2006/BatteryLens">
<img src="https://img.shields.io/badge/View_Repository-9B5DE5?style=for-the-badge&logo=github&logoColor=white" />
</a>

</td>
</tr>
</table>

</div>

---

## 👩‍💻 ABOUT THE DEVELOPER

<div align="center">

### Built with curiosity, engineering, and AI.

**Sanhita Bhattacharjee**

B.Tech — Computer Science & Engineering

Interested in Artificial Intelligence, Machine Learning, Cybersecurity, and building practical technology solutions.

<br/>

<a href="https://github.com/Sanhita2006">
<img src="https://img.shields.io/badge/GitHub-Sanhita2006-181717?style=for-the-badge&logo=github" />
</a>

<br/><br/>

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:080B16,50:24113B,100:080B16&height=100&section=footer&text=BATTERYLENS&fontSize=25&fontColor=FFFFFF&animation=fadeIn" width="100%" />

**Making EV battery intelligence easier to understand.** 🔋

</div>
