<div align="center">

# GigArmour

**AI-powered parametric insurance protecting India's gig delivery workers from income loss due to extreme weather and pollution.**

[![Live Demo](https://img.shields.io/badge/LIVE-gigarmour.vercel.app-10b981?style=for-the-badge&logo=vercel&logoColor=white)](https://gigarmour.vercel.app/) [![License: MIT](https://img.shields.io/badge/License-MIT-27272a?style=for-the-badge)](LICENSE) [![Status](https://img.shields.io/badge/Status-Under%20Development-f59e0b?style=for-the-badge)](#roadmap--status)

<br/>

![React](https://img.shields.io/badge/React-18181b?style=flat-square&logo=react&logoColor=61DAFB) ![Vite](https://img.shields.io/badge/Vite-18181b?style=flat-square&logo=vite&logoColor=646CFF) ![Node.js](https://img.shields.io/badge/Node.js-18181b?style=flat-square&logo=nodedotjs&logoColor=339933) ![Express.js](https://img.shields.io/badge/Express.js-18181b?style=flat-square&logo=express&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-18181b?style=flat-square&logo=mongodb&logoColor=47A248) ![Docker](https://img.shields.io/badge/Docker-18181b?style=flat-square&logo=docker&logoColor=2496ED) ![Razorpay](https://img.shields.io/badge/Razorpay-18181b?style=flat-square&logo=razorpay&logoColor=3395FF) ![Vitest](https://img.shields.io/badge/Vitest-18181b?style=flat-square&logo=vitest&logoColor=6E9F18)

</div>

---

## Table of Contents

* [Why GigArmour?](#why-gigarmour)
* [How It Works](#how-it-works)
* [Premiums & Parametric Triggers](#premiums--parametric-triggers)
* [4-Layer Fraud Defense](#4-layer-fraud-defense)
* [Risk-Tiered Payouts & Worker Protection](#risk-tiered-payouts--worker-protection)
* [System Architecture](#system-architecture)
* [Tech Stack & Project Structure](#tech-stack--project-structure)
* [Local Setup & Testing](#local-setup--testing)
* [Roadmap & Future Scope](#roadmap--future-scope)
* [Security, Compliance & Disclaimer](#security-compliance--disclaimer)

---

## Why GigArmour?

Over **10 million gig delivery workers** in India (Zomato, Swiggy, Amazon, Zepto) lose daily earnings whenever heavy rain, floods, heatwaves, severe AQI, low visibility, or curfews make outdoor work unsafe. Traditional insurance requires manual claims and slow verification—leaving workers without timely financial support.

GigArmour replaces manual claims with **automated parametric insurance**: when verified environmental data crosses a threshold, claims trigger automatically, pass through multi-layer fraud detection, and pay out via UPI.

```mermaid
flowchart LR
    subgraph G ["GigArmour Parametric Approach"]
        direction LR
        G1(["Weather / AQI<br/>Disruption"]) --> G2["Auto Trigger &<br/>Claim Generation"] --> G3["4-Layer Fraud &<br/>Risk Scoring"] --> G4(["Instant / Tiered<br/>UPI Payout"])
    end

    subgraph T ["Traditional Insurance"]
        direction LR
        T1(["Weather / AQI<br/>Disruption"]) --> T2["Manual Claim &<br/>Paperwork"] --> T3["Slow Manual<br/>Verification"] --> T4(["Delayed Support &<br/>Lost Income"])
    end

    classDef start fill:#27272a,stroke:#a1a1aa,stroke-width:2px,color:#ffffff
    classDef step fill:#18181b,stroke:#52525b,stroke-width:1.5px,color:#f4f4f5
    classDef success fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5
    classDef danger fill:#450a0a,stroke:#ef4444,stroke-width:2px,color:#fee2e2

    class G1,T1 start
    class G2,G3,T2,T3 step
    class G4 success
    class T4 danger
```

### Target Users

* **Delivery Riders:** Outdoor workers (8–12 hrs/day) who need affordable weekly protection, zero-paperwork claims, and fast UPI payouts.
* **Platform Admins:** Operators monitoring environmental triggers, fraud alerts, network graphs, analytics, and high-risk manual reviews.

---

## How It Works

```mermaid
flowchart LR
    A(["Rider Signup &<br/>Location Capture"]) --> B["AI Risk Profile &<br/>Weekly Plan"]
    B --> C["Continuous Weather<br/>& AQI Monitoring"]
    C --> D["Threshold Crossed<br/>(Auto Claim)"]
    D --> E["4-Layer Fraud &<br/>Risk Score (0-100)"]
    E --> F(["Tiered UPI<br/>Payout"])

    classDef start fill:#27272a,stroke:#a1a1aa,stroke-width:2px,color:#ffffff
    classDef step fill:#18181b,stroke:#52525b,stroke-width:1.5px,color:#f4f4f5
    classDef finish fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5

    class A start
    class B,C,D,E step
    class F finish
```

1. **Onboarding & Risk Profiling:** Rider signs up; location, historical weather, disruption frequency, and work patterns generate a risk profile.
2. **Weekly Coverage:** Rider subscribes to a city-tier weekly plan (evolving toward AI-personalized pricing).
3. **Automated Triggering:** External APIs continuously track rainfall, temperature, AQI, visibility, and precipitation accumulation. Crossing a threshold auto-generates a claim.
4. **Fraud Check & Payout:** Claims are scored (`0–100`) across four fraud layers and routed to instant payout, provisional payout, or manual review.

---

## Premiums & Parametric Triggers

### Weekly Premium Model

| City Risk Tier | Weekly Premium |
| :--- | :--- |
| **Low Risk** | ₹20 |
| **Medium Risk** | ₹40 |
| **High Risk** | ₹70 |

### Prototype Trigger Thresholds

| Disruption | Parameter | Threshold | Payout |
| :--- | :--- | :--- | :--- |
| **Heavy Rain** | `precipitationIntensity` | \> 100 mm / 3 hr | ₹500 |
| **Extreme Heat** | `temperature` | \> 45°C | ₹400 |
| **Flood Risk** | `precipitationAccumulation` | \> 200 mm / day | ₹1,000 |
| **Low Visibility** | `visibility` | < 200 m | ₹300 |
| **AQI Spike** | `AQI` | \> 400 | ₹500 |

> *Note: Thresholds and premiums are prototype values and require actuarial and regulatory validation for production.*

---

## 4-Layer Fraud Defense

Rather than relying on a single signal, GigArmour combines four independent validation layers to block GPS spoofing, fake identities, and coordinated fraud rings.

```mermaid
flowchart LR
    C(["Auto-Generated<br/>Claim"]) --> L1["Layer 1<br/>GPS Integrity"]
    C --> L2["Layer 2<br/>Behavioral Anomaly"]
    C --> L3["Layer 3<br/>Velocity & Network Graph"]
    C --> L4["Layer 4<br/>3rd-Party Cross-Check"]
    L1 & L2 & L3 & L4 --> R(["Combined Risk Score<br/>(0 - 100)"])

    classDef start fill:#27272a,stroke:#a1a1aa,stroke-width:2px,color:#ffffff
    classDef layer fill:#18181b,stroke:#52525b,stroke-width:1.5px,color:#f4f4f5
    classDef result fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5

    class C start
    class L1,L2,L3,L4 layer
    class R result
```

| Layer | What It Analyzes | Target Threat |
| :--- | :--- | :--- |
| **1. GPS Integrity** | Network triangulation, GPS metadata, speed continuity, historical anchors, altitude & terrain matching | Mock locations & GPS spoofing |
| **2. Behavioral Anomaly** | Historical delivery activity, device sensors, claim timing, working patterns, shared/reused devices | Out-of-character claims & device farms |
| **3. Velocity & Network Graph** | Shared IPs, devices, UPI accounts, registration clusters, synchronized claim spikes across riders | Coordinated fraud rings |
| **4. 3rd-Party Cross-Validation** | Delivery platform activity, public weather feeds, traffic & environmental data | Single-source data manipulation |

---

## Risk-Tiered Payouts & Worker Protection

```mermaid
flowchart LR
    S(["Risk Score<br/>0 - 100"]) -->|0 - 30| P1(["Instant UPI Payout<br/>(100%)"])
    S -->|31 - 60| P2(["Provisional Payout<br/>70% Now + 30% After 24h Review"])
    S -->|61 - 100| P3(["Hold + Manual Review<br/>(Max 48h SLA)"])

    classDef start fill:#27272a,stroke:#a1a1aa,stroke-width:2px,color:#ffffff
    classDef low fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5
    classDef med fill:#451a03,stroke:#f59e0b,stroke-width:2px,color:#fef3c7
    classDef high fill:#450a0a,stroke:#ef4444,stroke-width:2px,color:#fee2e2

    class S start
    class P1 low
    class P2 med
    class P3 high
```

### Safeguards for Honest Riders

* **6-Hour Grace Period:** Riders can claim up to 6 hours post-disruption if severe weather disrupts connectivity.
* **Appeal Mechanism:** Any held or rejected claim can be appealed for admin review.
* **Trust Onboarding:** New riders build a behavioral baseline during an initial onboarding window.
* **48-Hour Review SLA:** Manual reviews are capped at a 48-hour target turnaround.

---

## System Architecture

```mermaid
flowchart TB
    Client["Rider & Admin Client (React.js + Vite)"] --> API["API Layer (Node.js + Express.js)"]
    API --> Auth["Auth & User Service"]
    API --> Trigger["Parametric Trigger Engine"]
    API --> Fraud["4-Layer Fraud Engine"]
    Trigger --> Ext["External APIs<br/>(Tomorrow.io, OpenWeatherMap, Google Maps)"]
    Fraud --> Risk["Risk Scoring Engine"]
    Trigger & Risk --> Claims["Claim Management (MongoDB)"]
    Claims --> Pay["Payment System (Razorpay)"] --> UPI(["UPI Payout"])

    classDef client fill:#27272a,stroke:#a1a1aa,stroke-width:2px,color:#ffffff
    classDef core fill:#18181b,stroke:#52525b,stroke-width:1.5px,color:#f4f4f5
    classDef ext fill:#09090b,stroke:#3f3f46,stroke-width:1.5px,color:#d4d4d8
    classDef finish fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5

    class Client client
    class API,Auth,Trigger,Fraud,Risk,Claims,Pay core
    class Ext ext
    class UPI finish
```

📐 **[View Full Architecture Diagram](https://drive.google.com/file/d/1NUybeqPgPuBFic3pa62bjfNXByBCXIj0/view?usp=drive_link)**

---

## Tech Stack & Project Structure

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React.js, Vite, Vitest |
| **Backend** | Node.js, Express.js, Custom Risk Engine |
| **Database** | MongoDB, Mongoose |
| **External APIs** | Tomorrow.io (Weather), OpenWeatherMap (AQI), Google Maps API |
| **Payments & DevOps** | Razorpay (Test Mode), Docker, Docker Compose |

<details> <summary><strong>View Project Directory Structure</strong></summary>

```text
GIGARMOUR-PROJECT/
├── .github/workflows/       # CI/CD workflows
├── backend/
│   ├── config/              # DB & app configuration
│   ├── controllers/         # Request handling & orchestration
│   ├── middleware/          # Auth, RBAC, validation
│   ├── models/              # Mongoose schemas
│   ├── routes/              # API routes
│   ├── services/            # Weather/AQI APIs, trigger engine, fraud, payments
│   ├── tests/               # Backend test suite
│   ├── utils/               # Shared helpers
│   └── app.js & server.js   # Express app & entry point
├── frontend/src/
│   ├── components/          # Reusable UI components
│   ├── context/ & hooks/    # Global state & custom hooks
│   ├── layouts/ & routes/   # App shells & routing
│   ├── pages/               # admin/, auth/, rider/ views
│   ├── services/ & utils/   # API client & utilities
│   └── tests/               # Vitest frontend tests
├── docs/                    # Architecture & documentation assets
└── docker-compose.yml       # Containerized local setup
```

</details>

---

## Local Setup & Testing

### Prerequisites

Node.js, npm, MongoDB, Git, and Docker (optional).

### 1. Clone & Configure Backend

```bash
git clone <YOUR_REPOSITORY_URL>
cd GIGARMOUR-PROJECT/backend
npm install
```

Create a `backend/.env` file (never commit secrets):

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
WEATHER_API_KEY=your_tomorrow_io_key
AQI_API_KEY=your_openweathermap_key
RAZORPAY_KEY_ID=your_razorpay_key
RAZORPAY_KEY_SECRET=your_razorpay_secret
```

```bash
npm run dev
```

### 2. Start Frontend

```bash
cd ../frontend
npm install
npm run dev
```

### 3. Or Run via Docker

```bash
docker compose up --build    # Start services
docker compose down          # Stop services
```

### 4. Run Tests

```bash
cd backend && npm test
cd frontend && npm test
```

---

## Roadmap & Status

* **Phase 1 — Foundation *(Current)*:** Problem validation, architecture, parametric trigger rules, anti-spoofing design, project scaffold.
* **Phase 2 — Core Platform:** Auth, rider/plan APIs, MongoDB, Tomorrow.io & OpenWeatherMap integrations, trigger engine, Fraud Layers 1 & 2.
* **Phase 3 — Intelligence & Demo:** AI risk scoring, personalized premiums, admin analytics dashboard, Fraud Layers 3 & 4, end-to-end demo.
* **Future Scope:** React Native rider app, licensed insurer partnerships, ML-based dynamic pricing & fraud models, multi-city calibration, opt-in real-time GPS tracking, and regulatory-compliant telecom CDR verification.

---

## Security, Compliance & Disclaimer

* **Security Controls (Production Target):** RBAC, encrypted data handling, input validation, rate limiting, audit logs, secret management, and consent-based data minimization.
* **Disclaimer:** GigArmour is a prototype built to demonstrate parametric income protection. All premiums, thresholds, payouts, and fraud rules are illustrative and require actuarial, legal, insurance, and payment-compliance validation before commercial deployment.

---

## Contributing & License

1. Fork & create a branch: `git checkout -b feature/your-feature`
2. Test & commit: `git commit -m "Add your feature"`
3. Push & open a Pull Request.

Licensed under the **MIT License**. For questions or collaboration, open an issue in this repository.

---

<div align="center"> Built with lots of love by <strong>Mani Mishra / AM</strong> </div>
