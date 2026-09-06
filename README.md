# GigArmour

> AI-powered parametric insurance platform protecting India's gig delivery workers from income loss due to rain, pollution, and extreme weather.

GigArmour is a parametric insurance platform designed specifically for gig delivery workers. It automatically monitors environmental conditions, detects predefined disruption triggers, generates claims without manual intervention, performs multi-layer fraud detection, and enables fast payouts through UPI.

---

## Table of Contents

* [Problem Statement](#problem-statement)
* [Solution Overview](#solution-overview)
* [Target Users](#target-users)
* [How It Works](#how-it-works)
* [Weekly Premium Model](#weekly-premium-model)
* [Parametric Triggers](#parametric-triggers)
* [Fraud Defense](#fraud-defense)
* [Risk-Tiered Payout Release](#risk-tiered-payout-release)
* [Protection for Honest Workers](#protection-for-honest-workers)
* [System Architecture](#system-architecture)
* [Tech Stack](#tech-stack)
* [Project Structure](#project-structure)
* [Development Plan](#development-plan)
* [Key Features](#key-features)
* [Example User Journey](#example-user-journey)
* [Local Development](#local-development)
* [Testing](#testing)
* [Future Scope](#future-scope)
* [Security and Privacy](#security-and-privacy)
* [Project Status](#project-status)
* [License](#license)
* [Disclaimer](#disclaimer)

---

# Problem Statement

India has over 10 million gig delivery workers working with platforms such as Zomato, Swiggy, Amazon, Zepto, and other delivery platforms.

Their income is directly dependent on their ability to work and complete deliveries.

External disruptions such as:

* Heavy rainfall
* Air pollution
* Floods
* Low visibility
* Heatwaves
* Extreme weather
* Curfews
* Unsafe environmental conditions

can significantly reduce their working hours and daily earnings.

These workers generally do not have an income-protection mechanism specifically designed around short-term environmental disruptions.

Traditional insurance systems also typically require manual claims, documentation, and verification, which can be slow and inconvenient for gig workers who need immediate financial support.

### Core Problem

> When environmental conditions prevent a delivery worker from working, their income can decrease significantly, but there is no automated income-protection mechanism specifically designed for these short-term disruptions.

---

# Solution Overview

GigArmour uses a **parametric insurance model**.

Instead of requiring the worker to manually submit evidence of financial loss, the system monitors predefined environmental parameters such as rainfall, temperature, AQI, visibility, and precipitation accumulation.

When a predefined threshold is crossed, the system automatically initiates the claim process.

The basic workflow is:

```text
Environmental Data
        |
        v
Trigger Detection
        |
        v
Automatic Claim Generation
        |
        v
Fraud Detection
        |
        v
Risk Score Calculation
        |
        v
Payout Decision
        |
        v
UPI Payment
```

The platform combines:

* Parametric insurance
* Automated environmental monitoring
* AI-based risk assessment
* Multi-layer fraud detection
* Automated claim generation
* Risk-based payout decisions
* UPI payment processing

---

# Target Users

## Delivery Rider

The primary user of GigArmour.

Typical characteristics:

* Works approximately 8–12 hours per day
* Income depends on completed deliveries
* Works outdoors
* Is exposed to weather and pollution
* Can experience income loss during environmental disruptions
* Requires quick and accessible financial protection

## Platform Operator / Admin

The admin or platform operator manages the overall system.

Responsibilities include:

* Monitoring claims
* Reviewing suspicious claims
* Monitoring fraud alerts
* Tracking environmental triggers
* Managing riders
* Viewing analytics
* Reviewing high-risk claims
* Managing the payout process

---

# How It Works

## Step 1: User Registration

The rider creates an account and provides the required information.

The system captures the rider's location to determine environmental and geographical risk.

---

## Step 2: AI Risk Profiling

GigArmour generates a risk profile using factors such as:

* City
* Historical weather conditions
* Environmental conditions
* Weather disruption frequency
* Rider working patterns
* Geographical risk

The risk profile is used to determine an appropriate insurance premium.

---

## Step 3: Weekly Insurance Plan

The rider purchases a weekly insurance plan.

The current prototype uses three risk categories:

* Low Risk
* Medium Risk
* High Risk

Each category has a different weekly premium.

---

## Step 4: Continuous Environmental Monitoring

The system continuously monitors environmental data from external APIs.

The monitored parameters include:

* Rainfall
* Temperature
* AQI
* Visibility
* Precipitation accumulation
* Other relevant environmental conditions

---

## Step 5: Parametric Trigger

If an environmental parameter crosses a predefined threshold, the system automatically identifies the disruption.

For example:

```text
AQI > 400
     |
     v
AQI Trigger Activated
     |
     v
Claim Automatically Generated
```

The rider does not need to manually submit a traditional claim for the parametric event.

---

## Step 6: Fraud Detection

Before releasing the payout, the claim passes through multiple fraud-detection layers.

These layers analyze:

* Location integrity
* Rider behavior
* Claim frequency
* Device information
* Network relationships
* Payment-account relationships
* Third-party data

---

## Step 7: Risk Score Calculation

The claim receives a risk score between 0 and 100.

The score determines how the payout is handled.

---

## Step 8: Payout

Depending on the risk score:

* Low-risk claims can receive an instant payout
* Medium-risk claims can receive a provisional payout
* High-risk claims are held for manual review

The payout is processed through the payment system.

---

# Weekly Premium Model

| Risk Level       | Weekly Premium |
| ---------------- | -------------- |
| Low-risk city    | ₹20            |
| Medium-risk city | ₹40            |
| High-risk city   | ₹70            |

The long-term objective is to calculate personalized premiums using AI-based risk assessment rather than relying only on city-level classification.

---

# Parametric Triggers

The current prototype uses the following trigger conditions:

| Condition      | Parameter                   | Threshold       | Payout |
| -------------- | --------------------------- | --------------- | ------ |
| Heavy Rain     | `precipitationIntensity`    | > 100 mm / 3 hr | ₹500   |
| Extreme Heat   | `temperature`               | > 45°C          | ₹400   |
| Flood Risk     | `precipitationAccumulation` | > 200 mm / day  | ₹1,000 |
| Low Visibility | `visibility`                | < 200 m         | ₹300   |
| AQI Spike      | `AQI`                       | > 400           | ₹500   |

These thresholds are prototype parameters.

In a production insurance system, thresholds would need to be validated using historical data, actuarial analysis, regulatory requirements, insurance-partner requirements, and real-world loss data.

---

# Fraud Defense

Fraud prevention is one of the core components of GigArmour.

A coordinated fraud ring could potentially:

1. Spoof GPS locations
2. Create multiple fake identities
3. Submit simultaneous claims
4. Exploit genuine weather events
5. Use multiple accounts connected to the same payment infrastructure

To address this, GigArmour uses four independent fraud-detection layers.

A claim must pass through the required validation process before the payout is fully released.

---

# Layer 1 — GPS Integrity

The first layer verifies whether the rider's claimed location is consistent with available location signals.

Potential signals include:

* Network triangulation
* GPS metadata
* Speed continuity
* Historical location anchors
* Altitude consistency
* Terrain matching
* Location history

The objective is to identify suspicious or impossible location patterns.

For example:

```text
Claimed Location
       |
       v
GPS Coordinates
       |
       +---- Network Location
       |
       +---- Historical Location
       |
       +---- Speed Continuity
       |
       +---- Terrain / Altitude
       |
       v
GPS Integrity Assessment
```

---

# Layer 2 — Behavioral Anomaly Detection

The second layer compares the current claim against the rider's historical behavior.

Potential signals include:

* Delivery activity
* Device sensor information
* Claim timing
* Working patterns
* Device reuse
* Shared-device detection
* Historical claim behavior

The system attempts to identify behavior that significantly deviates from the rider's normal activity.

Example:

```text
Historical Rider Behavior
          |
          v
Current Rider Behavior
          |
          v
Behavior Comparison
          |
          v
Anomaly Score
```

---

# Layer 3 — Claim Velocity and Network Graph Analysis

The third layer focuses on coordinated fraud.

Instead of analyzing only individual claims, the system can analyze relationships between:

* Riders
* Devices
* IP addresses
* Payment accounts
* Claims
* Registration patterns

Potential fraud signals include:

* Synchronized claim spikes
* Shared IP addresses
* Shared devices
* Registration clusters
* UPI account clustering
* Unusual claim velocity
* Multiple accounts exhibiting identical behavior

The network-graph approach helps identify coordinated fraud rings that may not be visible when claims are evaluated individually.

Example:

```text
                 Rider A
                   |
                   |
Device A ---- Claim A
                   |
                   |
              Payment A
                   |
                   |
              Shared Link
                   |
        -----------------------
        |                     |
     Rider B               Rider C
        |                     |
     Claim B               Claim C
        |                     |
     Device B             Device C
```

The system can assign additional risk when multiple entities show suspicious relationships.

---

# Layer 4 — Third-Party Cross-Validation

The fourth layer validates claims using independent external signals.

Potential data sources include:

* Delivery platform activity
* Public weather data
* Traffic information
* Environmental data
* Other relevant third-party signals

For example:

```text
              Claim
                |
       -------------------
       |        |        |
       v        v        v
   Weather   Delivery   Traffic
     Data     Activity    Data
       |        |        |
       ---------+---------
                |
                v
        Cross Validation
                |
                v
         Claim Confidence
```

This reduces the dependency on any single data source.

---

# Risk-Tiered Payout Release

After fraud analysis, GigArmour calculates a risk score between 0 and 100.

```text
Claim Filed
     |
     v
Risk Score Calculated
       0–100
     |
     +----------------------+----------------------+
     |                      |                      |
     v                      v                      v
  Score 0–30            Score 31–60           Score 61–100
     |                      |                      |
     v                      v                      v
Instant Payout       Provisional Payout       Hold + Review
                            |
                            v
                       70% Immediately
                            |
                            v
                       30% After 24hr
                            |
                            v
                         Review
```

## Risk Categories

| Risk Score | Payout Decision                         |
| ---------- | --------------------------------------- |
| 0–30       | Instant payout                          |
| 31–60      | 70% provisional payout + 24-hour review |
| 61–100     | Hold + manual review                    |

---

# Protection for Honest Workers

Fraud detection should not unnecessarily penalize legitimate workers.

GigArmour therefore includes several mechanisms to protect honest riders.

## Grace-Period Claims

Eligible riders can submit claims for up to **6 hours after a disruption**.

This helps riders who may not immediately be able to interact with the system during severe weather conditions.

---

## Appeal Mechanism

A rider can appeal a rejected or held claim.

The appeal can be reviewed by the platform operator or authorized administrator.

---

## Trust Onboarding Period

New riders can go through an initial trust-building period.

During this period, the system can collect behavioral and activity data to establish a reliable baseline.

---

## Maximum Review SLA

The target maximum manual review period is:

**48 hours**

This is intended to ensure that legitimate riders are not left waiting indefinitely for a final decision.

---

# System Architecture

GigArmour follows a modular architecture consisting of:

```text
                         +-------------------+
                         |    Rider Client   |
                         |     React.js      |
                         +---------+---------+
                                   |
                                   v
                         +-------------------+
                         |   API Layer       |
                         | Node.js/Express   |
                         +---------+---------+
                                   |
             +---------------------+----------------------+
             |                     |                      |
             v                     v                      v
     +---------------+     +---------------+      +---------------+
     | Authentication|     | Trigger Engine|      | Fraud Engine  |
     | & User System |     |               |      |               |
     +---------------+     +-------+-------+      +-------+-------+
                                   |                      |
                                   v                      v
                         +-------------------+     +---------------+
                         | External Data     |     | Risk Scoring  |
                         | Weather / AQI     |     | Engine        |
                         +-------------------+     +-------+-------+
                                                          |
                                                          v
                                                 +----------------+
                                                 | Claim System   |
                                                 +-------+--------+
                                                         |
                                                         v
                                                 +----------------+
                                                 | Payment System |
                                                 |    Razorpay    |
                                                 +----------------+
                                                         |
                                                         v
                                                     UPI Payout
```

## Architecture Diagram

The complete architecture diagram is available here:

[View GigArmour Architecture Diagram](https://drive.google.com/file/d/1NUybeqPgPuBFic3pa62bjfNXByBCXIj0/view?usp=drive_link)

For the GitHub repository, the architecture image can also be stored locally inside the repository, for example:

```text
docs/
└── architecture.png
```

Then it can be displayed directly in the README:

```markdown
![GigArmour Architecture](docs/architecture.png)
```

---

# Tech Stack

| Layer               | Technology              |
| ------------------- | ----------------------- |
| Frontend            | React.js                |
| Backend             | Node.js + Express.js    |
| Database            | MongoDB                 |
| ODM                 | Mongoose                |
| AI / Risk Engine    | Node.js Custom Logic    |
| Weather API         | Tomorrow.io             |
| AQI Data            | OpenWeatherMap          |
| Maps                | Google Maps API         |
| Payments            | Razorpay (Test Mode)    |
| Frontend Build Tool | Vite                    |
| Frontend Testing    | Vitest                  |
| Containerization    | Docker / Docker Compose |

---

# Project Structure

```text
GIGARMOUR-PROJECT/
│
├── .github/
│   └── workflows/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   │   └── archive/
│   ├── services/
│   ├── tests/
│   ├── utils/
│   ├── app.js
│   ├── server.js
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   │   ├── admin/
│   │   │   ├── auth/
│   │   │   └── rider/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── tests/
│   │   └── utils/
│   │
│   ├── vite.config.js
│   ├── vitest.config.js
│   └── package.json
│
├── docker-compose.yml
├── README.md
└── docs/
```

---

# Backend Architecture

The backend follows a modular Node.js and Express.js structure.

```text
backend/
│
├── config/
│   └── Database and application configuration
│
├── controllers/
│   └── Request handling and business orchestration
│
├── middleware/
│   └── Authentication, authorization, validation, etc.
│
├── models/
│   └── MongoDB/Mongoose models
│
├── routes/
│   └── API route definitions
│
├── services/
│   └── External APIs, trigger engine, fraud logic, payments
│
├── utils/
│   └── Reusable helper functions
│
├── tests/
│   └── Backend test cases
│
├── app.js
│   └── Express application configuration
│
└── server.js
    └── Server startup
```

---

# Frontend Architecture

The frontend is built using React.js and Vite.

```text
frontend/src/
│
├── components/
│   └── Reusable UI components
│
├── context/
│   └── Global application state
│
├── hooks/
│   └── Reusable React hooks
│
├── layouts/
│   └── Application layouts
│
├── pages/
│   ├── admin/
│   │   └── Admin dashboard and management pages
│   │
│   ├── auth/
│   │   └── Authentication pages
│   │
│   └── rider/
│       └── Rider dashboard and insurance pages
│
├── routes/
│   └── Frontend route configuration
│
├── services/
│   └── Backend API communication
│
├── tests/
│   └── Frontend tests
│
└── utils/
    └── Frontend utility functions
```

---

# Development Plan

## Phase 1 — Foundation

Current phase:

* Problem validation
* Product definition
* Architecture design
* Parametric trigger definition
* Anti-spoofing strategy
* Risk model design
* Project structure

---

## Phase 2 — Core Platform

Planned work:

* Backend APIs
* Authentication
* Rider management
* Insurance plan management
* MongoDB database
* Weather API integration
* AQI API integration
* Trigger engine
* Automatic claim generation
* Fraud Detection Layer 1
* Fraud Detection Layer 2

---

## Phase 3 — Intelligence and Demo

Planned work:

* AI-based risk scoring
* Personalized premium calculation
* Admin dashboard
* Claim analytics
* Network graph analysis
* Fraud Detection Layer 3
* Third-party cross-validation
* End-to-end demo system

---

# Key Features

## Rider Features

* User registration
* Location-based risk assessment
* Weekly insurance plans
* Personalized risk profile
* Automated environmental monitoring
* Automatic claim generation
* Parametric insurance triggers
* Risk-based payouts
* Claim history
* UPI payout support
* Claim appeal mechanism

## Admin Features

* Rider management
* Claim monitoring
* Fraud alerts
* Risk-score visibility
* Manual claim review
* Environmental trigger monitoring
* Analytics
* Claim statistics
* Fraud network analysis

---

# Example User Journey

```text
Rider Registration
        |
        v
Location Detection
        |
        v
AI Risk Assessment
        |
        v
Weekly Insurance Plan
        |
        v
Premium Payment
        |
        v
Environmental Monitoring
        |
        v
Trigger Threshold Crossed
        |
        v
Automatic Claim
        |
        v
Fraud Detection
        |
        v
Risk Score
        |
        +-------------------------------+
        |                               |
        v                               v
   Low / Medium Risk                High Risk
        |                               |
        v                               v
   Payout Decision                 Manual Review
        |                               |
        v                               v
   UPI Payment                     Appeal / Decision
```

---

# Local Development

## Prerequisites

Install the following before running the project:

* Node.js
* npm
* MongoDB
* Git
* Docker (optional)

---

# Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd GIGARMOUR-PROJECT
```

---

# Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Install dependencies:

```bash
npm install
```

Create a `.env` file:

```text
.env
```

Add the required environment variables.

Example:

```env
PORT=5000

MONGO_URI=your_mongodb_connection_string

WEATHER_API_KEY=your_weather_api_key
AQI_API_KEY=your_aqi_api_key

RAZORPAY_KEY_ID=your_razorpay_key
RAZORPAY_KEY_SECRET=your_razorpay_secret
```

Start the backend development server:

```bash
npm run dev
```

---

# Frontend Setup

Open another terminal and navigate to the frontend:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Start the frontend development server:

```bash
npm run dev
```

---

# Docker Setup

GigArmour also contains a Docker Compose configuration.

To start the services:

```bash
docker compose up --build
```

To stop the services:

```bash
docker compose down
```

---

# Environment Variables

Do not commit API keys, database credentials, payment credentials, or other secrets to GitHub.

The `.env` file should be included in `.gitignore`.

Example:

```text
.env
.env.local
.env.production
node_modules/
dist/
```

Use environment variables for:

* MongoDB credentials
* Weather API keys
* AQI API keys
* Google Maps credentials
* Razorpay credentials
* Authentication secrets
* Other production secrets

---

# Testing

GigArmour contains testing infrastructure for both backend and frontend components.

## Backend Tests

```bash
cd backend
npm test
```

## Frontend Tests

```bash
cd frontend
npm test
```

---

# API and External Services

GigArmour integrates with multiple external services.

## Weather Data

Weather information is used to determine whether environmental conditions have crossed predefined insurance thresholds.

Current technology:

**Tomorrow.io**

---

## AQI Data

Air-quality information is used to identify pollution-related disruptions.

Current technology:

**OpenWeatherMap**

---

## Maps and Location

Location-related functionality uses:

**Google Maps API**

Potential uses include:

* Location validation
* Geographical risk analysis
* Mapping
* Location-based services

---

## Payments

The current prototype uses:

**Razorpay Test Mode**

Payment processing is intended to support the insurance premium and payout workflow during development.

Production deployment would require a production-ready payment and insurance-compliance architecture.

---

# Parametric Insurance Model

Traditional insurance generally requires a claim to be submitted and evaluated after an event.

GigArmour follows a parametric model.

```text
Traditional Insurance

Event
  |
  v
Loss
  |
  v
Manual Claim
  |
  v
Documentation
  |
  v
Verification
  |
  v
Decision
  |
  v
Payout
```

GigArmour:

```text
Environmental Event
        |
        v
Parameter Crosses Threshold
        |
        v
Automatic Trigger
        |
        v
Fraud Validation
        |
        v
Risk Score
        |
        v
Automated Payout
```

This allows the system to focus on predefined measurable events instead of requiring manual proof for every disruption.

---

# Fraud Detection Philosophy

GigArmour does not rely on a single fraud signal.

A GPS location alone may be spoofed.

A device signal alone may be manipulated.

A weather event alone does not prove that a particular rider was affected.

A single claim may therefore appear legitimate while being part of a larger coordinated fraud network.

GigArmour combines multiple independent signals:

```text
GPS Integrity
      +
Behavior Analysis
      +
Network Graph
      +
Third-Party Validation
      |
      v
Combined Risk Assessment
```

This multi-layer approach is designed to make coordinated fraud significantly harder.

---

# AI and Risk Engine

The current prototype uses Node.js-based custom logic for risk assessment.

The risk engine can incorporate:

* Geographic risk
* Historical weather
* Environmental disruption frequency
* Rider activity
* Claim history
* Behavioral anomalies
* Device signals
* Network relationships
* Third-party validation

The long-term objective is to evolve this into an advanced machine-learning-based risk and fraud detection system.

---

# Future Scope

GigArmour can be expanded with:

## Mobile Application

Develop a dedicated React Native application for delivery workers.

---

## Insurance Company Partnerships

Integrate with licensed insurance providers to support real-world insurance products and regulatory requirements.

---

## Advanced Machine Learning

Introduce ML models for:

* Risk prediction
* Dynamic premium calculation
* Fraud classification
* Behavioral anomaly detection
* Claim probability estimation

---

## Multi-City Scaling

Expand the platform to additional cities and geographical regions.

Risk models can be calibrated according to local:

* Weather
* Pollution
* Traffic
* Infrastructure
* Historical disruption patterns

---

## Real-Time GPS Tracking

Integrate real-time rider location data, subject to appropriate user consent, privacy, and platform requirements.

---

## Telecom CDR Integration

Potential future integration with telecom-based presence verification for additional location validation.

This would require appropriate legal, regulatory, privacy, and telecom-partner approval.

---

# Security and Privacy

GigArmour may process sensitive information such as:

* Location data
* Device information
* Claim information
* Account information
* Payment-related information

A production deployment should therefore implement appropriate security controls, including:

* Secure authentication
* Role-based access control
* API authorization
* Encryption
* Input validation
* Rate limiting
* Secure payment processing
* Audit logging
* Fraud monitoring
* Secure secret management
* Data minimization
* Appropriate data retention policies
* Privacy-compliant data processing

No API keys or credentials should be committed to the repository.

---

# Production Considerations

The current project is a prototype.

Before production deployment, the following areas would require additional work:

### Insurance Compliance

Parametric insurance products would require appropriate insurance partnerships, regulatory review, and compliance.

### Actuarial Validation

Premiums and payouts would need to be validated against historical loss data and actuarial models.

### Data Reliability

Environmental triggers should be based on reliable and sufficiently accurate data sources.

### Fraud Model Validation

Fraud detection models should be evaluated against real-world fraud datasets and continuously monitored.

### Payment Compliance

Production payment infrastructure must follow applicable financial and payment regulations.

### Privacy

Location, device, behavioral, and third-party data must be collected and processed with appropriate consent, security, and privacy controls.

---

# Project Status

```text
Current Status: Under Development

Phase 1: Foundation and Architecture
        |
        v
Phase 2: Backend and Trigger Engine
        |
        v
Phase 3: AI, Fraud Detection and Dashboard
```

Current focus:

* Architecture
* Problem validation
* Parametric trigger design
* Anti-spoofing strategy
* Backend foundation
* Core system implementation

---

# Vision

GigArmour aims to create a financial safety layer for India's gig economy.

The long-term vision is:

> When a delivery worker cannot work because environmental conditions become unsafe, their income protection should activate automatically.

The platform combines:

```text
Real-World Environmental Data
              +
Parametric Insurance
              +
AI Risk Assessment
              +
Fraud Detection
              +
Automated Claims
              +
Fast Digital Payouts
```

to create a faster and more accessible income-protection system for gig workers.

---

# License

This project is licensed under the MIT License.

---

# Disclaimer

GigArmour is currently a prototype / hackathon-style project intended to demonstrate the technical concept of parametric income protection for gig delivery workers.

The premiums, trigger thresholds, payout amounts, fraud-detection rules, risk scores, and insurance workflows presented in this project are illustrative.

A production implementation would require validation and approval from appropriate insurance, actuarial, legal, regulatory, financial, and technology professionals.

---

# Contributing

Contributions, suggestions, and improvements are welcome.

A typical contribution workflow is:

```bash
git checkout -b feature/your-feature
```

Make your changes, test them, and commit:

```bash
git add .
git commit -m "Add your feature"
```

Push the branch:

```bash
git push origin feature/your-feature
```

Then create a Pull Request.

---

# Contact

For questions, suggestions, collaboration, or project-related discussions, please open an issue in this repository.

---

# GigArmour

**AI-powered parametric income protection for India's gig delivery workers.**
---

## Built With lots of love...:)**  
**Mani Mishra/AM**
