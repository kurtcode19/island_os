# Dininggasan Riverside Inn — Smart Hospitality & Island Booking Platform

**Dininggasan** is an end-to-end hospitality, venue booking, and smart tourism platform built for **Dininggasan Riverside Inn** in **Catarman, Camiguin**. Designed for both web and mobile (PWA + Capacitor Android), it streamlines room reservations, function room events, bulk group bookings, flexible downpayment policies, AI-powered receipt verification, and real-time property administration.

![Dininggasan Riverside Inn Hero](docs/screenshots/01-home-hero.png)

---

## Project Highlights

| | |
| :--- | :--- |
| **Role** | Project Lead & Full-Stack Developer — Internix IT Solutions |
| **Category** | Smart Hospitality & Booking Platform (Web · PWA · Capacitor Android) |
| **Core Stack** | React, TypeScript, Tailwind CSS, Firebase / Firestore, Gemini Vision, Tesseract.js, Capacitor |
| **Engineering Focus** | Dual-engine AI/OCR receipt verification with offline fallback & allowlist-gated admin routes |

- **Real-Time Room & Venue Reservations**: Supports 12 riverside rooms, bulk multi-room bookings, function hall sessions with add-ons, and configurable downpayment policies.
- **Resilient Receipt Verification**: Automatically parses uploaded bank/e-wallet receipts with **Gemini Vision** and a client-side **Tesseract.js** OCR fallback, flagging mismatches for staff review.
- **Operator Admin Console**: Allowlist-secured dashboard for live rate editing, room status grids, walk-in bookings, audit trails, and CSV exports.

---

## ✨ What's New & Key Features

### 🏨 Accommodations & Bulk Room Booking
- **12 Riverside Rooms** (`₱3,800/night`, up to 8 guests per room) with live availability calendar and real-time occupancy tracking.
- **Bulk Multi-Room Booking**: Reserve multiple rooms in a single transaction with automatic room count availability checks and per-room guest capacity calculation.
- **Automated Room Assignment**: Timezone-safe check-in/check-out status (`pending` → `confirmed` → `checked_in` → `checked_out`), room status grid, and live rate management.

### 🎉 Function Room & Amenities
- **Air-Conditioned Riverside Venue** (up to 80 guests, tables & chairs included):
  - **Morning Session**: `₱2,000` for the first 3 hours (until 5:00 PM), `₱200/hr` succeeding.
  - **Night Session**: `₱3,000` for the first 3 hours (until 12:00 AM), `₱300/hr` succeeding.
- **Optional Add-Ons**: Full-duration **Sound System** (`₱1,800` flat) and **Pickleball Court Access** (`₱150/hr` for non-guests).

### 💳 Flexible Downpayment Policy & Dual-Engine OCR Receipt Verification
- **Adjustable Downpayment Options**: Guests can choose between configurable **Downpayment** (percentage or fixed amount, e.g. 50% now) or **Pay in Full** via bank transfer/e-wallet.
- **Dual-Engine Receipt Auto-Scan**: Uploaded payment receipts are automatically parsed using **Gemini Vision** with a local **Tesseract.js OCR fallback** to extract amount, reference number, and sender details.
- **Receipt Mismatch & Verification Workflows**: Built-in mismatch detection flags underpayments or discrepancies, allowing admins to verify, request re-upload, or approve walk-in bookings directly from the booking detail drawer.

### 🛠️ Operator & Admin Console (`/admin`)
- Allowlist-secured property management console with **live room rate editing**, **room status grid**, **booking audit trail**, **payment-verified confirmation gate**, **walk-in booking creation**, and CSV export.

### 📱 Mobile App & Guided Onboarding
- Dedicated **Dininggasan-only** mobile experience (`/mobile`) with an immersive **Onboarding Hero**, live room availability (`12/12 Free`), one-tap bulk room booking & downpayment selector, Function Room & Pickleball cards, guest bookings tab, and Capacitor Android packaging.

---

## 📸 UI & Onboarding Showcase

### Landing Page & Accommodations
| Hero Landing | Rooms & Live Availability |
| :---: | :---: |
| ![Home Hero](docs/screenshots/01-home-hero.png) | ![Rooms and Rates](docs/screenshots/02-rooms-and-rates.png) |

### Interactive Booking Flow & Venue Reservations
| Room Booking, Bulk Rooms & Downpayment Selector | Function Room Calendar & Session Pricing |
| :---: | :---: |
| ![Room Booking Modal](docs/screenshots/04-room-booking-modal.png) | ![Function Room Booking](docs/screenshots/05-function-room-booking.png) |

### Amenities & Guest Onboarding Flow
| Amenities & Property Gallery | How It Works — 4-Step Guest Onboarding |
| :---: | :---: |
| ![Facilities and Amenities](docs/screenshots/03-facilities-and-amenities.png) | ![How It Works Onboarding](docs/screenshots/06-how-it-works-onboarding.png) |

### Mobile Onboarding & Dininggasan Stay Experience
| Mobile Onboarding Hero | Mobile Stay & Quick Booking |
| :---: | :---: |
| <img src="docs/screenshots/07-mobile-onboarding.png" alt="Mobile Onboarding" width="300" /> | <img src="docs/screenshots/08-mobile-explore.png" alt="Mobile Stay" width="300" /> |

---

## 🗺️ Application Routes

| Route | View | Description |
| :--- | :--- | :--- |
| `/` | `DininggasanHome` | Riverside Inn landing page, rooms, live availability, amenities, gallery, and booking modal. |
| `/function-room` | `FunctionRoomView` | Function room availability calendar, morning/night sessions, sound system & pickleball add-ons. |
| `/my-bookings` | `MyBookingsView` | Guest reservation history, payment receipt upload with OCR scan, and booking QR codes. |
| `/how-it-works` | `HowItWorksView` | 4-step guest onboarding guide (Discover → Book → Pay → Explore). |
| `/mobile` | `MobileAppView` | Mobile-first experience featuring `OnboardingHero`, destination discovery, and bottom navigation. |
| `/admin/*` | `DininggasanDashboard` | Operator console for room status, live rates, downpayment policies, receipt verification, and walk-ins. |
| `/planner` | `TripPlannerView` | AI-assisted Camiguin trip planner. |
| `/pass` | `TouristPassView` | Digital QR Tourist Pass and verification view. |

---

## 🧱 Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4, Motion (Framer Motion), Lucide / Unicons, Recharts, Leaflet
- **Backend & Auth**: Firebase Auth (Google Sign-In + Native Capacitor Auth), Cloud Firestore (with strict `firestore.rules`)
- **AI & OCR**: `@google/genai` (Gemini Vision receipt parsing & trip planning) + `tesseract.js` client-side OCR fallback
- **Mobile & PWA**: Capacitor 8 (Android), `vite-plugin-pwa`, Workbox

---

## 🚀 Getting Started

### Prerequisites
- Node.js 20+
- A Firebase project configured in `.env` (see [`.env.example`](.env.example))

### Local Development
```bash
# Install dependencies
npm install

# Start the development server on http://localhost:3000
npm run dev
```

### Build & Mobile Sync
```bash
# Type-check
npm run lint

# Production web build
npm run build

# Build and sync Android Capacitor project
npm run cap:build
```

---

## 📁 Project Structure

```text
├── docs/screenshots/          # UI & onboarding showcase screenshots
├── public/                    # Static media, logos, and property photography
├── src/
│   ├── components/
│   │   ├── admin/             # Admin console panels & room grid
│   │   ├── layout/            # Split navbar & responsive navigation
│   │   ├── mobile/            # Mobile OnboardingHero & mobile UI cards
│   │   └── modals/            # Nationality OnboardingModal & booking modals
│   ├── data/                  # Dininggasan property seed data & rates
│   ├── lib/                   # paymentUtils, receiptUtils (OCR), roomAssignment, capacityService
│   └── views/                 # DininggasanHome, DininggasanDashboard, FunctionRoomView, MyBookingsView, etc.
├── firestore.rules            # Firestore security rules for bookings, receipts & admin allowlist
└── android/                   # Capacitor Android project
```
