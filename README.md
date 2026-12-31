# 🔋 BatteryLens
### AI-Powered EV Battery Health Analysis & Buyer Intelligence Platform

<p align="center">
  <img src="https://img.shields.io/badge/PROJECT-BATTERYLENS-00D68F?style=for-the-badge&logo=battery&logoColor=white" />
  <img src="https://img.shields.io/badge/AI-GEMINI-4285F4?style=for-the-badge&logo=google&logoColor=white" />
  <img src="https://img.shields.io/badge/ML-XGBOOST-EC6B23?style=for-the-badge" />
  <img src="https://img.shields.io/badge/DEPLOYED-RENDER-46E3B7?style=for-the-badge&logo=render&logoColor=black" />
</p>

<p align="center">
  <b>Know Your Battery. Understand Its Health. Make Smarter EV Decisions.</b>
</p>

<p align="center">
  An intelligent EV battery analysis platform that estimates battery State of Health, predicts realistic driving range, explains model predictions, and helps used-EV buyers make more informed decisions.
</p>

<p align="center">
  <a href="https://batterylens-r08b.onrender.com/">
    <img src="https://img.shields.io/badge/🚀_LIVE_DEMO-OPEN_BATTERYLENS-00D68F?style=for-the-badge" />
  </a>
  <a href="https://github.com/Sanhita2006/BatteryLens">
    <img src="https://img.shields.io/badge/💻_SOURCE_CODE-GITHUB-181717?style=for-the-badge&logo=github" />
  </a>
</p>

---

## 📌 Table of Contents

- [Project Overview](#-project-overview)
- [The Problem](#-the-problem)
- [Our Solution](#-our-solution)
- [Key Features](#-key-features)
- [Battery Intelligence Engine](#-battery-intelligence-engine)
- [System Architecture](#-system-architecture)
- [Application Workflow](#-application-workflow)
- [Machine Learning Pipeline](#-machine-learning-pipeline)
- [Battery Health Estimation](#-battery-health-estimation)
- [Explainable AI](#-explainable-ai--shap)
- [AI-Powered Buyer Intelligence](#-ai-powered-buyer-intelligence)
- [Vehicle Listing Import](#-vehicle-listing-import)
- [Model Validation](#-model-validation)
- [Security Architecture](#-security-architecture)
- [Technology Stack](#-technology-stack)
- [Project Structure](#-project-structure)
- [Installation & Setup](#-installation--setup)
- [Environment Variables](#-environment-variables)
- [Testing](#-testing)
- [Deployment](#-deployment)
- [Scientific Limitations](#-scientific-limitations)
- [Future Improvements](#-future-improvements)
- [Author](#-author)

---

## 🌐 Project Overview

**BatteryLens** is an AI-powered EV battery health analysis and buyer intelligence platform designed to help users understand the condition and estimated performance of used electric vehicle batteries.

When purchasing a used electric vehicle, one of the most important factors is the condition of its battery.

A vehicle may appear perfectly functional while its battery capacity has gradually degraded over time. This can affect driving range, charging behavior, and long-term usability.

BatteryLens addresses this problem by combining machine learning, uncertainty estimation, explainable AI, and Gemini-powered assistance into one interactive platform.

Users can enter vehicle information or import details from an existing vehicle listing to obtain:

- Estimated Battery State of Health (SoH).
- Calibrated uncertainty intervals.
- Estimated realistic driving range.
- Range Reality Gap analysis.
- SHAP-based feature explanations.
- AI-generated buyer summaries.
- Seller verification checklists.
- Downloadable PDF reports.

### 🎯 The Core Idea

```text
       USED EV INFORMATION
                |
                v
       BATTERY DATA ANALYSIS
                |
                v
       MACHINE LEARNING MODEL
                |
                v
       BATTERY HEALTH ESTIMATION
                |
                v
       REALISTIC RANGE PREDICTION
                |
                v
       EXPLAINABLE AI ANALYSIS
                |
                v
       BUYER INTELLIGENCE REPORT
                |
                v
       SMARTER EV BUYING DECISION
```

**BatteryLens transforms battery-related information into understandable insights for used-EV buyers.**

---

## ❗ The Problem

Buying a used electric vehicle involves uncertainty.

Traditional vehicle listings and dashboard displays may provide information about the vehicle's current range, but they do not necessarily explain the underlying battery condition.

Some common challenges include:

- Difficulty understanding battery degradation.
- Limited visibility into actual battery State of Health.
- Uncertainty about realistic driving range.
- Difficulty comparing advertised range with estimated range.
- Lack of understandable explanations behind battery predictions.
- Difficulty evaluating technical battery information before purchasing an EV.

A buyer needs more than a single battery percentage. They need context, uncertainty, and understandable explanations.

---

## 💡 Our Solution

BatteryLens brings together battery health estimation, machine learning, uncertainty quantification, and AI-assisted interpretation.

<details>
<summary><b>🔍 How BatteryLens Helps a Used-EV Buyer</b></summary>

| Challenge | BatteryLens Approach |
|---|---|
| Unknown battery health | Estimates Battery State of Health. |
| Uncertain predictions | Provides 80% and 90% conformal prediction bands. |
| Advertised range may be misleading | Calculates a realistic estimated range. |
| Difficult to interpret model results | Uses SHAP feature contributions. |
| Complex technical output | Generates an AI buyer summary. |
| Difficult seller verification | Provides a seller checklist. |
| Need to preserve analysis | Exports a one-page PDF report. |

</details>

---

## ✨ Key Features

### 01. 🔋 Intelligent Battery Health Estimator

Estimate the battery's State of Health using vehicle and usage-related inputs.

- Vehicle age.
- Odometer reading.
- Charging habits.
- Climate and driving conditions.
- Scenario presets.
- Adjustable input controls.

The prediction engine provides an estimated SoH value with uncertainty information.

### 02. 📊 Conformal Prediction & Uncertainty Bands

BatteryLens provides two uncertainty levels:

- 80% conformal prediction interval.
- 90% conformal prediction interval.

These intervals communicate prediction uncertainty rather than presenting the estimated battery health as an exact measurement.

### 03. 🚗 Realistic Driving Range Estimation

The platform converts estimated battery health and vehicle-related assumptions into an estimated driving range.

It also considers adjusted energy consumption in Wh/km.

### 04. ⚡ Range Reality Gap

Compares the estimated realistic driving range with the range claimed or displayed by the vehicle.

This helps buyers understand the difference between an advertised figure and the model's estimated range.

### 05. 🧠 Explainable AI with SHAP

Understand which input features contribute to the model's prediction.

SHAP-based feature attribution helps make the prediction process more interpretable.

### 06. 🤖 Gemini-Powered Buyer Intelligence

The platform uses Google Gemini to generate contextual buyer summaries and assist users in understanding battery-related information.

A deterministic fallback is available when Gemini is unavailable.

### 07. 📄 PDF Report Export

Generate a downloadable one-page PDF containing the battery analysis and relevant buyer information.

### 08. 📝 Vehicle Listing Import

Import vehicle information by:

- Pasting vehicle listing text.
- Uploading a dashboard photograph.

Gemini extracts relevant information when configured, with an offline regex-based fallback.

### 09. 📈 Model Validation Dashboard

Explore model evaluation and validation information, including:

- Ridge regression baseline.
- XGBoost model.
- Train/test evaluation.
- Leave-One-Battery-Out Cross-Validation (LOBO-CV).
- Conformal calibration.
- Per-battery held-out results.

### 10. 🔐 Personalized User Accounts

Optional account functionality provides:

- User registration and login.
- Vehicle garage.
- Saved battery analyses.
- Battery history.
- Saved vehicle listings.
- PDF reports.
- Assistant conversation history.
- Account security controls.

Guest users can access the main estimator and educational features without creating an account.

---

## 🏗️ System Architecture

BatteryLens follows a multi-layer architecture combining a React frontend, browser-based prediction engine, Express backend, SQLite storage, Gemini AI services, and an offline Python machine learning pipeline.

### High-Level System Architecture

```mermaid
flowchart TB
    U(["👤 USER"])

    U --> FE["🖥️ React 19 + TypeScript Frontend"]

    FE --> EST["🔋 Battery Estimator"]
    FE --> VAL["📊 Model Validation"]
    FE --> MET["📚 Formula & Methodology"]
    FE --> IMP["📄 Listing Import"]
    FE --> REP["📑 PDF Report Export"]

    EST --> ML["🧠 Browser-Based ML Engine"]
    ML --> SOH["Battery SoH"]
    ML --> RANGE["Realistic Range"]
    ML --> SHAP["SHAP Explanations"]
    ML --> UNC["Uncertainty Bands"]

    FE --> API["⚙️ Express Backend / API"]

    API --> DB[("🗄️ SQLite Database")]
    API --> FILES["📁 PDF Report Storage"]
    API --> GEM["🤖 Gemini AI Services"]

    PY["🐍 Python ML Pipeline"] --> BUNDLE["📦 modelBundle.json"]
    BUNDLE --> ML

    classDef user fill:#164E63,stroke:#22D3EE,color:#FFFFFF,stroke-width:2px
    classDef frontend fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF,stroke-width:2px
    classDef engine fill:#312E81,stroke:#A78BFA,color:#FFFFFF,stroke-width:2px
    classDef output fill:#14532D,stroke:#4ADE80,color:#FFFFFF
    classDef backend fill:#713F12,stroke:#FACC15,color:#FFFFFF,stroke-width:2px
    classDef database fill:#0F766E,stroke:#2DD4BF,color:#FFFFFF
    classDef ai fill:#581C87,stroke:#C084FC,color:#FFFFFF
    classDef python fill:#1D4ED8,stroke:#93C5FD,color:#FFFFFF

    class U user
    class FE,EST,VAL,MET,IMP,REP frontend
    class ML engine
    class SOH,RANGE,SHAP,UNC output
    class API backend
    class DB,FILES database
    class GEM ai
    class PY,BUNDLE python
```

### Architecture Explanation

| Layer | Technology | Responsibility |
|---|---|---|
| Presentation Layer | React, TypeScript | User interface, navigation, input controls, and visualizations. |
| Prediction Layer | TypeScript | Runs battery health estimation in the browser. |
| Model Layer | XGBoost, Conformal Prediction | Provides estimated SoH and uncertainty information. |
| Explanation Layer | SHAP | Explains model feature contributions. |
| Backend Layer | Node.js, Express | Handles accounts, API requests, AI services, and reports. |
| Database Layer | SQLite | Stores user accounts and saved application data. |
| AI Layer | Google Gemini | Supports listing extraction, buyer summaries, and assistant responses. |
| Training Layer | Python | Handles model training, evaluation, and model bundle generation. |

### Important Architectural Decision

The battery prediction engine runs directly inside the browser using the exported model bundle.

The Python pipeline is used for offline model training and does not need to run for every user prediction.

This separates model development from the application's prediction experience.

---

## 🔄 Application Workflow

The following diagram illustrates how a user moves through the BatteryLens analysis process.

```mermaid
flowchart TD
    A(["🚀 Open BatteryLens"]) --> B["🏠 Welcome Experience"]
    B --> C["Launch BatteryLens"]

    C --> D["🔋 Open Battery Estimator"]

    D --> E{"Choose Input Method"}

    E -->|Manual Input| F["Enter Vehicle Information"]
    E -->|Listing Import| G["Paste Listing / Upload Dashboard Photo"]

    G --> H["🤖 Extract Vehicle Information"]
    H --> F

    F --> I["⚙️ Apply Driving Conditions"]
    I --> J["🧠 Run Battery Prediction Engine"]

    J --> K["🔋 Estimate Battery SoH"]
    J --> L["📊 Calculate Uncertainty Bands"]
    J --> M["🚗 Estimate Realistic Range"]

    K --> N["📈 SHAP Feature Explanation"]
    L --> N
    M --> N

    N --> O["🤖 Generate Buyer Summary"]
    O --> P["📋 Seller Checklist"]
    P --> Q["📄 Export PDF Report"]

    Q --> R(["✅ Analysis Complete"])

    classDef start fill:#064E3B,stroke:#34D399,color:#FFFFFF,stroke-width:2px
    classDef frontend fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef decision fill:#713F12,stroke:#FACC15,color:#FFFFFF,stroke-width:2px
    classDef engine fill:#312E81,stroke:#A78BFA,color:#FFFFFF
    classDef output fill:#14532D,stroke:#4ADE80,color:#FFFFFF
    classDef finish fill:#064E3B,stroke:#34D399,color:#FFFFFF,stroke-width:2px

    class A,R start
    class B,C,D,F,G,H,I frontend
    class E decision
    class J engine
    class K,L,M,N,O,P,Q output
```

### Step-by-Step Explanation

1. The user opens the BatteryLens platform.
2. The user launches the battery estimator.
3. Vehicle information is entered manually or imported from a listing.
4. Driving conditions and other inputs are configured.
5. The browser-based prediction engine estimates battery health.
6. Conformal prediction produces uncertainty intervals.
7. The platform calculates an estimated realistic driving range.
8. SHAP explains the model's feature contributions.
9. Gemini or the deterministic fallback produces a buyer summary.
10. The user reviews the seller checklist and exports a PDF report.

---

## 🧠 Battery Intelligence Engine

The battery intelligence engine is responsible for converting vehicle-related information into battery health and range estimates.

### Prediction Architecture

```mermaid
flowchart TD
    A["🚗 Vehicle Inputs"] --> B["Feature Preparation"]
    B --> C["📦 Exported Model Bundle"]

    C --> D["⚙️ XGBoost Prediction"]
    D --> E["🔋 State of Health Estimate"]

    E --> F["📊 Conformal Calibration"]
    F --> G["80% Prediction Band"]
    F --> H["90% Prediction Band"]

    E --> I["🚗 Range Estimation"]
    I --> J["Realistic Driving Range"]

    E --> K["🧠 SHAP Attribution"]
    K --> L["Feature Contributions"]

    G --> M(["📈 Battery Intelligence Output"])
    H --> M
    J --> M
    L --> M

    classDef input fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef model fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef prediction fill:#312E81,stroke:#A78BFA,color:#FFFFFF
    classDef uncertainty fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef explain fill:#581C87,stroke:#C084FC,color:#FFFFFF
    classDef output fill:#064E3B,stroke:#34D399,color:#FFFFFF,stroke-width:2px

    class A,B input
    class C,D model
    class E,I prediction
    class F,G,H uncertainty
    class K,L explain
    class J,M output
```

### What the Engine Produces

| Output | Purpose |
|---|---|
| State of Health | Estimated remaining battery health relative to the model's reference capacity. |
| 80% Interval | Calibrated uncertainty interval at the 80% level. |
| 90% Interval | Calibrated uncertainty interval at the 90% level. |
| Realistic Range | Estimated driving range under the selected assumptions. |
| Adjusted Wh/km | Energy consumption used in range estimation. |
| SHAP Contributions | Feature-level explanation of the prediction. |

---

## 📐 Battery Health Estimation

### What is State of Health (SoH)?

Battery State of Health represents the condition of a battery relative to its reference or original capacity.

A simplified conceptual relationship is:

\[
SoH(\%) =
\frac{\text{Estimated Available Capacity}}
{\text{Reference Capacity}}
\times 100
\]

BatteryLens estimates SoH using its trained model and the available vehicle-related inputs.

### Why SoH Matters

- Helps understand battery degradation.
- Provides a useful indicator of estimated battery condition.
- Helps contextualize expected vehicle performance.
- Supports comparison between different used-EV scenarios.

### Range Estimation

The platform uses estimated battery condition, usable energy assumptions, and adjusted energy consumption to estimate driving range.

A simplified conceptual relationship is:

\[
Range(km) =
\frac{\text{Usable Energy (Wh)}}
{\text{Energy Consumption (Wh/km)}}
\]

The actual implementation also applies the project's feature mapping and range assumptions.

### Range Reality Gap

BatteryLens compares the estimated realistic range with the range claimed by the vehicle.

Conceptually:

\[
Range\ Gap =
Claimed\ Range - Estimated\ Range
\]

This comparison is intended to help users investigate differences between displayed and estimated range.

---

## 📊 Uncertainty Quantification

A machine learning prediction is not guaranteed to be exact.

BatteryLens uses conformal prediction to provide uncertainty intervals alongside its SoH estimate.

### 80% and 90% Prediction Bands

<details>
<summary><b>🔍 Understand the Prediction Intervals</b></summary>

**80% Conformal Interval**

Provides a calibrated prediction interval designed to achieve approximately 80% coverage under the relevant calibration and data assumptions.

**90% Conformal Interval**

Provides a wider prediction interval designed to achieve approximately 90% coverage under the relevant calibration and data assumptions.

**Why are these important?**

Instead of showing only one predicted battery health number, the platform communicates the uncertainty associated with that estimate.

These intervals do not mean that an individual prediction has an 80% or 90% probability of being correct.

</details>

---

## 🧠 Explainable AI & SHAP

BatteryLens incorporates SHAP-based feature attribution to make model predictions easier to interpret.

A prediction should not simply provide a number. Users should also have an idea of which input features influenced that result.

### SHAP Workflow

```mermaid
flowchart TD
    A["🔋 Battery Prediction"] --> B["🧠 SHAP Explanation Engine"]
    B --> C["Feature Contribution Calculation"]

    C --> D["Positive Contributions"]
    C --> E["Negative Contributions"]

    D --> F["📊 Feature Attribution"]
    E --> F

    F --> G["📈 Visual Explanation"]
    G --> H(["👤 Understand Model Behaviour"])

    classDef prediction fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef engine fill:#312E81,stroke:#A78BFA,color:#FFFFFF
    classDef contribution fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef output fill:#064E3B,stroke:#34D399,color:#FFFFFF

    class A prediction
    class B,C engine
    class D,E,F contribution
    class G,H output
```

### Benefits of Explainability

- Understand which features influence a prediction.
- Explore positive and negative feature contributions.
- Improve transparency of model outputs.
- Help users interpret the estimated battery condition.

SHAP explanations describe model behavior; they do not independently prove that a prediction is correct.

---

## 🤖 AI-Powered Buyer Intelligence

BatteryLens integrates Google Gemini through server-side API routes.

The AI functionality helps convert technical battery analysis into understandable information.

### Buyer Summary Generation

The platform uses computed battery facts and model-related context to generate a buyer-oriented explanation.

The system also includes a numeric hallucination guard.

If a Gemini-generated buyer report contains numerical values that are not present in the computed facts, the report is rejected and replaced with a deterministic summary.

### BATTERYLENS AI Assistant

The optional assistant provides contextual help across relevant application pages.

It can help users understand:

- Battery State of Health.
- Range estimation.
- Prediction uncertainty.
- Model validation.
- Formula and methodology.
- Current estimator results.

### AI Architecture

```mermaid
flowchart TD
    A(["👤 User"]) --> B["BatteryLens Frontend"]
    B --> C["Server API Request"]

    C --> D["Express Backend"]
    D --> E["Grounded Context Builder"]

    E --> F["🤖 Google Gemini"]

    F --> G{"Valid Response?"}

    G -->|Yes| H["Check Computed Facts"]
    G -->|No| I["Deterministic Fallback"]

    H --> J{"Numeric Values Verified?"}
    J -->|Yes| K["Buyer Summary"]
    J -->|No| I

    I --> K
    K --> L(["📊 Display AI Insights"])

    classDef user fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef frontend fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef backend fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef ai fill:#581C87,stroke:#C084FC,color:#FFFFFF
    classDef decision fill:#7C2D12,stroke:#FB923C,color:#FFFFFF
    classDef output fill:#064E3B,stroke:#34D399,color:#FFFFFF

    class A user
    class B,C frontend
    class D,E backend
    class F ai
    class G,J decision
    class H,I,K,L output
```

### AI Safety Considerations

- Gemini API keys remain on the server.
- The assistant receives controlled, whitelisted context.
- Numerical buyer-report claims are checked against computed facts.
- Deterministic fallbacks are available.
- AI-generated explanations are not treated as certified battery inspections.

---

## 📄 Vehicle Listing Import

BatteryLens supports importing vehicle information from existing listings.

### Supported Input Methods

**1. Text-Based Import**

Users can paste information from a used-EV listing.

**2. Dashboard Image Import**

Users can upload a dashboard photograph containing relevant vehicle information.

### Extraction Workflow

```mermaid
flowchart TD
    A(["🚗 Vehicle Listing"]) --> B{"Choose Input"}

    B --> C["📝 Paste Listing Text"]
    B --> D["📷 Upload Dashboard Photo"]

    C --> E["🤖 Gemini Extraction"]
    D --> E

    E --> F{"Gemini Available?"}

    F -->|Yes| G["Extract Vehicle Fields"]
    F -->|No| H["Offline Regex Fallback"]

    G --> I["Review Extracted Information"]
    H --> I

    I --> J["Load Estimator Inputs"]
    J --> K(["🔋 Battery Analysis"])

    classDef start fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef input fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef ai fill:#581C87,stroke:#C084FC,color:#FFFFFF
    classDef decision fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef output fill:#064E3B,stroke:#34D399,color:#FFFFFF

    class A,K start
    class B,C,D input
    class E,G ai
    class F decision
    class H,I,J output
```

Extracted values should be reviewed before running an analysis because listing information and dashboard photographs may be incomplete or ambiguous.

---

## 📈 Model Validation

BatteryLens includes a dedicated Model Validation section to make model evaluation more transparent.

### Models Compared

| Model | Role |
|---|---|
| Ridge Regression | Baseline model. |
| XGBoost | Main machine learning model. |

### Validation Techniques

- Train/Test evaluation.
- Leave-One-Battery-Out Cross-Validation (LOBO-CV).
- Conformal calibration.
- Per-battery held-out evaluation.
- Model performance metrics.

### Model Validation Workflow

```mermaid
flowchart TD
    A["🧪 Battery Aging Dataset"] --> B["Feature Engineering"]

    B --> C["Ridge Baseline"]
    B --> D["XGBoost Model"]

    C --> E["Model Evaluation"]
    D --> E

    E --> F["Train/Test Metrics"]
    E --> G["LOBO-CV"]
    E --> H["Conformal Calibration"]

    F --> I["📊 Validation Results"]
    G --> I
    H --> I

    I --> J["📦 Export Model Bundle"]
    J --> K(["🌐 Browser Prediction Engine"])

    classDef dataset fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef process fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef model fill:#312E81,stroke:#A78BFA,color:#FFFFFF
    classDef validation fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef output fill:#064E3B,stroke:#34D399,color:#FFFFFF

    class A dataset
    class B process
    class C,D model
    class E,F,G,H,I validation
    class J,K output
```

**Important:** The validation page reads its displayed metrics from `src/data/modelBundle.json`. The repository's current test report distinguishes software tests from real-dataset model validation.

---

## 🔐 Personalized Accounts & Data Management

BatteryLens provides optional account functionality for users who want to save their analysis history.

### Account Features

| Feature | Description |
|---|---|
| 👤 User Profile | Manage account information. |
| 🚗 My EV Garage | Save and manage vehicle details. |
| 📊 Battery History | Access saved battery analyses. |
| 📑 My Reports | Manage generated PDF reports. |
| 📝 Saved Listings | Store EV listing information. |
| 🤖 Assistant History | Access saved assistant conversations. |
| 🔐 Two-Factor Authentication | Optional TOTP-based account protection. |
| 📧 Email Verification | Verification support when configured. |
| 🔑 Password Reset | Secure password recovery workflow. |

Guests can use the main estimator, validation, methodology, and PDF export without signing in.

---

## 🛡️ Security Architecture

Security is an important part of BatteryLens because the application supports user accounts and saved personal data.

### Key Security Measures

- Argon2id password hashing.
- Randomized session tokens.
- HttpOnly and SameSite session cookies.
- Secure cookies in production.
- CSRF protection for state-changing requests.
- Per-user data isolation.
- SQL parameterized queries.
- Input validation.
- Rate limiting.
- Helmet security headers.
- Content Security Policy (CSP).
- Restricted CORS configuration.
- Server-side API key management.
- Protected PDF file storage.

### Security Flow

```mermaid
flowchart TD
    A(["👤 User Request"]) --> B["⚙️ Express Security Middleware"]

    B --> C["🔍 Input Validation"]
    C --> D["🛡️ CSRF & Origin Checks"]
    D --> E["🚦 Rate Limiting"]
    E --> F["🔐 Authentication Check"]

    F --> G{"Authorized?"}

    G -->|Yes| H["User-Scoped Data Access"]
    G -->|No| I["⛔ Reject Request"]

    H --> J["📊 Process Request"]
    J --> K["📤 Secure Response"]

    classDef start fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef security fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF
    classDef decision fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef success fill:#14532D,stroke:#4ADE80,color:#FFFFFF
    classDef error fill:#7F1D1D,stroke:#F87171,color:#FFFFFF

    class A start
    class B,C,D,E,F security
    class G decision
    class H,J,K success
    class I error
```

---

## 🧰 Technology Stack

BatteryLens combines frontend development, backend engineering, machine learning, AI integration, and data storage.

### Frontend

| Technology | Purpose |
|---|---|
| React 19 | Component-based user interface. |
| TypeScript | Type-safe application development. |
| Vite | Development server and build tool. |
| Tailwind CSS 4 | Styling and responsive design. |
| Lucide React | Interface icons. |
| jsPDF | PDF report generation. |

### Backend

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime. |
| Express.js | Backend API and server routing. |
| SQLite | Account and application data storage. |
| Google Gemini API | AI-powered extraction and buyer assistance. |

### Machine Learning & Data Science

| Technology | Purpose |
|---|---|
| Python | Model development and training pipeline. |
| pandas | Data processing. |
| scikit-learn | Machine learning and evaluation. |
| XGBoost | Battery health prediction model. |
| joblib | Model and artifact management. |
| SHAP | Explainable model predictions. |
| Conformal Prediction | Prediction uncertainty calibration. |

### Development & Deployment

| Tool | Purpose |
|---|---|
| Visual Studio Code | Development environment. |
| Git & GitHub | Version control and source hosting. |
| Render | Application deployment. |
| npm | Dependency and script management. |

### Technology Badges

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,ts,vite,tailwind,nodejs,express,python,sqlite,git,github" />
</p>

---

## 📂 Project Structure

```text
BatteryLens/
│
├── 📁 public/
│   └── Static public assets
│
├── 📁 scripts/
│   └── Development and operational scripts
│
├── 📁 server/
│   ├── accountApi.ts
│   ├── assistant.ts
│   ├── assistantKnowledge.ts
│   ├── db.ts
│   ├── storage.ts
│   └── 📁 migrations/
│       └── SQLite database migrations
│
├── 📁 src/
│   │
│   ├── 📁 components/
│   │   ├── BatteryViz.tsx
│   │   ├── Shell.tsx
│   │   ├── Opening.tsx
│   │   └── Reusable UI components
│   │
│   ├── 📁 pages/
│   │   ├── WelcomePage.tsx
│   │   ├── EstimatorPage.tsx
│   │   ├── ValidationPage.tsx
│   │   └── MethodologyPage.tsx
│   │
│   ├── 📁 hooks/
│   │   └── useEstimator.ts
│   │
│   ├── 📁 lib/
│   │   ├── batteryEngine.ts
│   │   ├── genaiGuard.ts
│   │   ├── pdfExport.ts
│   │   ├── presets.ts
│   │   └── fx.ts
│   │
│   ├── 📁 data/
│   │   └── modelBundle.json
│   │
│   ├── 📄 main.tsx
│   ├── 📄 App.tsx
│   └── 📄 index.css
│
├── 📁 tests/
│   ├── genaiGuard.test.ts
│   └── Python test files
│
├── 📄 run_pipeline.py
├── 📄 check_outputs.py
├── 📄 server.ts
├── 📄 index.html
├── 📄 package.json
├── 📄 requirements.txt
├── 📄 vite.config.ts
├── 📄 tsconfig.json
├── 📄 .env.example
├── 📄 AUDIT.md
├── 📄 DEPLOYMENT.md
├── 📄 SECURITY.md
├── 📄 TEST_REPORT.md
└── 📄 README.md
```

---

## ⚙️ Installation & Setup

Follow these steps to run BatteryLens locally.

### Prerequisites

Make sure you have:

- Node.js 22.13 or newer.
- npm.
- Python 3.10 or newer (only required for Python pipeline and Python tests).
- Visual Studio Code or another code editor.

Verify the installations:

```powershell
node --version
npm --version
python --version
```

### Step 1: Clone the Repository

```powershell
git clone https://github.com/Sanhita2006/BatteryLens.git
```

### Step 2: Open the Project Folder

```powershell
cd BatteryLens
```

```powershell
code .
```

### Step 3: Install Dependencies

```powershell
npm install
```

### Step 4: Configure Environment Variables

Create a local environment file:

```powershell
Copy-Item .env.example .env.local
```

Open it:

```powershell
code .env.local
```

The application can run without Gemini API credentials, using its available fallback functionality.

### Step 5: Configure the Database

```powershell
npm run db:migrate
```

The SQLite database is also initialized automatically when the server starts.

### Step 6: Run Type Checking & Tests

```powershell
npm run typecheck
```

```powershell
npm test
```

### Step 7: Build the Frontend

```powershell
npm run build
```

### Step 8: Start the Application

```powershell
npm start
```

Open the application:

```text
http://localhost:3000
```

### Development Mode

For day-to-day development with hot reload:

```powershell
npm run dev
```

---

## 🔑 Environment Variables

BatteryLens uses environment variables to configure optional AI functionality, server settings, database storage, and account services.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Optional Google Gemini API key. |
| `GEMINI_SERVER_MODEL` | Gemini model used by the Node server. |
| `GEMINI_MODEL` | Gemini model used by the Python layer. |
| `PORT` | Server port. Default: 3000. |
| `DATABASE_PATH` | SQLite database location. |
| `REPORTS_DIR` | Saved PDF report directory. |
| `APP_URL` | Public application URL for account-related links. |
| `APP_SECRET` | Secret used for application security features. |
| `SMTP_HOST` | SMTP server hostname. |
| `SMTP_PORT` | SMTP server port. |
| `SMTP_USER` | SMTP authentication username. |
| `SMTP_PASS` | SMTP authentication password. |
| `SMTP_FROM` | Sender email address. |
| `TRUST_PROXY` | Proxy configuration for client IP handling. |
| `CORS_ORIGINS` | Optional allowed cross-origin configuration. |

**Security Reminder:** Never commit `.env.local`, API keys, passwords, or other secrets to GitHub.

---

## 🧪 Testing & Verification

BatteryLens includes automated tests covering the prediction engine, backend, account functionality, AI safeguards, and application behavior.

### Test Commands

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

```bash
npm run test:py
```

### Reported Test Results

According to the repository's current test report:

| Test Category | Reported Result |
|---|---:|
| Node.js Test Suite | 76 / 76 passed |
| Python Test Suite | 19 / 19 passed |
| TypeScript Type Check | Passed |
| Vite Production Build | Passed |
| Browser Account & Guest Checks | 55 / 55 passed |
| Assistant Browser Checks | 8 / 8 passed |
| Production Browser Checks | Passed |

The tests also cover database migrations, authentication, user isolation, report storage, security headers, rate limiting, and backup/restore behavior.

### Testing Scope

The automated tests demonstrate software behavior and integration under the reported test environment.

They do not establish real-world EV battery prediction accuracy. Real Gemini calls, real SMTP delivery, and the full Python pipeline on the actual NASA dataset were not verified in the reported build environment.

See `TEST_REPORT.md` for additional details.

---

## 🌍 Live Deployment

<p align="center">
  <a href="https://batterylens-r08b.onrender.com/">
    <img src="https://img.shields.io/badge/🚀_LAUNCH_BATTERYLENS-LIVE_ON_RENDER-00D68F?style=for-the-badge&logo=render&logoColor=black" />
  </a>
</p>

**Live Application:**  
https://batterylens-r08b.onrender.com/

**GitHub Repository:**  
https://github.com/Sanhita2006/BatteryLens

### Deployment Architecture

```mermaid
flowchart TD
    U(["👤 User"])
    U --> B["🌐 Web Browser"]
    B --> R["☁️ Render Deployment"]

    R --> F["React Frontend"]
    F --> A["Express API"]

    A --> D[("SQLite Database")]
    A --> G["Gemini Services"]
    A --> P["PDF Report Storage"]

    F --> M["Browser-Based ML Engine"]
    M --> MB["Exported Model Bundle"]

    classDef user fill:#164E63,stroke:#22D3EE,color:#FFFFFF
    classDef cloud fill:#1E3A8A,stroke:#60A5FA,color:#FFFFFF,stroke-width:2px
    classDef frontend fill:#312E81,stroke:#A78BFA,color:#FFFFFF
    classDef backend fill:#713F12,stroke:#FACC15,color:#FFFFFF
    classDef storage fill:#0F766E,stroke:#2DD4BF,color:#FFFFFF
    classDef ai fill:#581C87,stroke:#C084FC,color:#FFFFFF

    class U user
    class B,R cloud
    class F,M,MB frontend
    class A backend
    class D,P storage
    class G ai
```

The application is deployed on Render. Backend-dependent functionality such as accounts, saved reports, and Gemini services requires the corresponding production environment configuration and persistent storage.

---

## ⚠️ Scientific Limitations & Responsible Use

BatteryLens is an experimental battery intelligence and decision-support platform.

Its machine learning models are trained using public laboratory battery-aging data from **NASA PCoE 18650 cells**, mapped to buyer-visible EV-related input proxies.

### Important Limitations

- The model has not been validated on real electric vehicles.
- Laboratory cell aging behavior does not fully represent complete EV battery packs.
- Vehicle-level battery conditions can vary due to chemistry, temperature, usage, battery management systems, and other factors.
- Estimated driving range depends on the project's assumptions and input values.
- Conformal intervals depend on the calibration data and assumptions.
- AI-generated summaries may contain errors.

**BatteryLens should not replace a professional battery diagnostic test, certified inspection, or manufacturer-provided battery report.**

Use its outputs as experimental estimates and decision-support information rather than definitive proof of battery condition.

---

## 🔮 Future Improvements

Potential enhancements for future development include:

| Enhancement | Description |
|---|---|
| 🔌 Live Battery Telemetry | Explore integration with real battery monitoring systems. |
| 📈 Historical Health Trends | Visualize battery degradation over time. |
| 🚗 More EV Models | Expand vehicle-specific feature mapping. |
| 🧪 Real-World Validation | Evaluate models against real EV battery datasets. |
| 🌡️ Temperature-Aware Analysis | Improve battery condition analysis across climate conditions. |
| 🤖 Advanced AI Guidance | Improve buyer assistance and contextual explanations. |
| 📊 Comparative EV Analysis | Compare multiple used-EV battery scenarios. |
| ☁️ Scalable Storage | Explore external persistent file storage and multi-instance deployment. |

---

## 🎓 What This Project Demonstrates

BatteryLens combines several areas of software engineering and applied machine learning.

Through this project, the following concepts are demonstrated:

- React and TypeScript application development.
- Full-stack application architecture.
- REST API development using Express.
- Machine learning model integration.
- XGBoost-based prediction.
- Conformal prediction and uncertainty estimation.
- Explainable AI using SHAP.
- Gemini API integration.
- AI output validation and fallback handling.
- SQLite database design and migrations.
- Authentication and session security.
- PDF report generation.
- Python-based model training pipelines.
- Automated testing and deployment.

---

## 👩‍💻 Author

**Sanhita Bhattacharjee**

<p align="center">
  <a href="https://github.com/Sanhita2006">
    <img src="https://img.shields.io/badge/GitHub-Sanhita2006-181717?style=for-the-badge&logo=github" />
  </a>
</p>

**Project:** BatteryLens  
**Repository:** https://github.com/Sanhita2006/BatteryLens  
**Live Demo:** https://batterylens-r08b.onrender.com/

---

## ⭐ Support

If you find BatteryLens interesting or useful, consider giving the repository a ⭐ on GitHub.

<p align="center">
  <b>🔋 BATTERYLENS</b>
</p>

<p align="center">
  <b>Know Your Battery. Understand Its Health. Make Smarter EV Decisions.</b>
</p>

<p align="center">
  <i>Built with a combination of machine learning, explainable AI, and full-stack engineering.</i>
</p>
