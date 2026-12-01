# Grievance Root-Cause Intelligence

**Civic-tech · PromptWars × DevLinkHub**

Grievance Root-Cause Intelligence is a privacy-first, client-side civic analytics platform built to solve a core municipal grievance failure: **handling the same citizen complaint repeatedly instead of fixing the underlying service failure**.

---

## Problem Statement Alignment

Traditional grievance portals (such as municipal command centres or CPGRAMS-style systems) manage complaints ticket-by-ticket. When a pothole patch washes out or a streetlight fails twice, each ticket is closed in isolation—inflating closure metrics while citizens keep re-reporting the same issue.

This platform shifts operations from **reactive ticket closure** to **preventive root-cause resolution**:

- **Bulk CSV Ingestion (100% In-Browser):** Parses comma, semicolon, or tab-delimited exports (`date`, `ward`, `text`, `status`, `days`) locally with zero server upload.
- **Weighted Root-Cause Classification:** Word-boundary regex taxonomy maps grievances across 6 core municipal departments (*Water Supply*, *Roads and Public Works*, *Sanitation*, *Electricity*, *Drainage and Sewerage*, *Street Lighting*) with confidence scoring and explainable matched keywords.
- **Repeat & False-Closure Auditing:** Detects recurring complaints in the same ward and root cause within a configurable `30 / 60 / 90`-day recurrence window, flagging closed tickets that reopened prematurely.
- **Mean Time to Resolution (MTTR) & SLA Tracking:** Tracks average resolution days and SLA breaches (`> 5 days`) across departments and time windows.
- **Ward × Root-Cause Hotspot Matrix & Risk Ranking:** Visualizes ward concentrations (`Score = repeats + 2 × false closures`) with an accessible timeline drill-down drawer.
- **Impact Simulator & Action Plan Export:** Models avoided repeat complaints, staff-hours saved, and estimated municipal cost savings, and exports a formula-safe department **Action Plan CSV**.
- **Live Complaint Triage Checker:** Evaluates incoming complaints with matched keywords, severity priority (`Critical` / `High` / `Normal`), ward recurrence history, and escalation guidance.

---

## Project Architecture

```text
├── khalidwebsite.html        # Semantic HTML5 document with strict CSP & ARIA landmarks
├── styles/
│   └── main.css              # WCAG AA+ light/dark themes, responsive layout, print & reduced-motion styles
├── src/
│   ├── core.js               # Pure UMD analysis engine (taxonomy, CSV parser, repeat/false-closure engine, stats, simulator)
│   └── app.js                # Safe DOM UI controller (createElement/textContent, rAF throttling, focus-trapped modals)
├── tests/
│   ├── core.test.js          # Unit & integration tests for classification, CSV, security, repeat logic, and math
│   └── security-a11y.test.js # Automated CSP, XSS-sink, ARIA landmark, label, and contrast token checks
└── package.json              # Scripts for syntax checking and running the Node.js test suite
```

---

## Security & Accessibility Highlights

- **Strict Content Security Policy (CSP):** Enforces `default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; form-action 'none'` with zero inline scripts, zero inline event handlers, and zero external CDN requests.
- **XSS & Prototype-Pollution Prevention:** UI renders exclusively via safe DOM nodes (`document.createElement` + `textContent`, zero `innerHTML`), core aggregation uses `Map` for arbitrary ward keys, CSV uploads enforce a 5 MB / 20,000-row safety bound, and CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`).
- **WCAG 2.1 AA+ Accessibility:** Includes a keyboard skip-link, visible labels on all inputs, native `<button>` controls inside heatmap cells, `aria-modal` focus-trapping in dialogs, `aria-pressed` theme state, `prefers-reduced-motion` support, and verified foreground/background contrast ratios in both light and dark modes.

---

## Running Locally & Testing

Open `khalidwebsite.html` directly in any modern browser, or serve the folder over HTTP.

Run the automated test suite (requires Node.js 18+, zero external dependencies):

```bash
npm test
```

Or directly via Node:

```bash
node --test tests/*.test.js
```

---

*Website made by Khalid Raza Khan.*
