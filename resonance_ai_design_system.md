---
name: "resolve.iq AI — Liquid Glass SRE Command Center"
description: "Dark-first enterprise observability and AI incident response design system with cyan memory highlights, crisp hairline borders, and Geist typography."
---

## Overview

resolve.iq AI is an Apple Sequoia / iOS Liquid Glass enterprise Site Reliability Engineering (SRE) command center powered by Groq and persistent Hindsight memory. Tagline: Think Faster. Resolve Smarter.

- **Audience:** Site Reliability Engineers, DevOps leads, platform engineers, and hackathon judges evaluating persistent AI memory in incident response.
- **Style:** Dark-first technical precision—deep navy-black canvas (`#080B12`), elevated slate-navy cards (`#111827`), crisp `1px` hairline borders, subtle blue-violet ambient accents, and luminous cyan highlights reserved strictly for AI reasoning and Hindsight memory activity.

## Colors

The palette anchors on a deep navy-black canvas (`#080B12`) and elevated card surfaces (`#111827`) to eliminate eye strain during long incident triage sessions. Cyan (`#22D3EE`) signals active AI investigation and Hindsight memory recall, while indigo-violet (`#818CF8`) supports secondary system actions. Semantic hues—red (`#F87171`), amber (`#FBBF24`), and emerald (`#34D399`)—are reserved exclusively for incident severity and resolution states.

```yaml
colors:
  primary: "#22D3EE"
  on-primary: "#042F3A"
  primary-container: "#083344"
  on-primary-container: "#67E8F9"
  secondary: "#818CF8"
  on-secondary: "#0F103F"
  secondary-container: "#1E1B4B"
  on-secondary-container: "#C7D2FE"
  critical: "#F87171"
  on-critical: "#450A0A"
  critical-container: "#450A0A"
  on-critical-container: "#FECACA"
  warning: "#FBBF24"
  on-warning: "#451A03"
  warning-container: "#451A03"
  on-warning-container: "#FDE68A"
  success: "#34D399"
  on-success: "#022C22"
  success-container: "#064E3B"
  on-success-container: "#A7F3D0"
  error: "#F87171"
  on-error: "#450A0A"
  error-container: "#450A0A"
  on-error-container: "#FECACA"
  background: "#080B12"
  on-background: "#E2E8F0"
  surface: "#080B12"
  surface-dim: "#05070C"
  surface-bright: "#1E293B"
  surface-container-lowest: "#0B0F1A"
  surface-container-low: "#0F1523"
  surface-container: "#111827"
  surface-container-high: "#1A2234"
  surface-container-highest: "#242E44"
  on-surface: "#E2E8F0"
  on-surface-variant: "#94A3B8"
  outline: "#475569"
  outline-variant: "#1E293B"
```

## Typography

**Geist** handles both display headlines and dense UI body copy with crisp geometric legibility, while **Geist Mono** renders incident IDs (`INC-2026-001`), stack traces, timestamps, and telemetry metrics with `tabular-nums` alignment.

```yaml
typography:
  display-lg:
    fontFamily: "Geist"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: -1.2px
  display-lg-mobile:
    fontFamily: "Geist"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.75px
  headline-lg:
    fontFamily: "Geist"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Geist"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  title-md:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Geist"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

A strict **8px spacing system** (with a `4px` micro-step for dense badge padding) governs all layout grids, card padding, and component gaps. Desktop (`1280px+`) uses a persistent `240px` left sidebar and compact `56px` top bar framing a fluid `12-column` grid with `16px` and `24px` gutters. On tablet and mobile, the sidebar collapses into a toggleable drawer and multi-column grids stack cleanly into single-column cards.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** (`#080B12` canvas -> `#111827` cards -> `#1A2234` interactive panels) paired with crisp `1px` hairline borders (`outline-variant: #1E293B`). Drop shadows are minimal and ambient (`0 8px 24px rgba(0, 0, 0, 0.35)`), reserved for modals, dropdowns, and floating landing-page telemetry cards.

## Shapes

Sharp, restrained corners reinforce enterprise precision. Cards and panels use `8px` (`DEFAULT`) or `12px` (`md`) radii, while buttons, inputs, and status badges use `6px` (`sm` / `DEFAULT`)—never oversized pill cards.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Micro-interactions are immediate and purposeful: hover and border-focus transitions complete in `120ms`, panel reveals in `200ms`, and AI investigation stage progressions animate smoothly without distracting loops.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, analytical, authoritative—written for engineers in the middle of an incident.
- **Capitalisation:** Sentence case for headings, buttons, and table headers; uppercase monospace (`tabular-nums`) for incident IDs (`INC-2026-001`) and memory IDs (`MEM-842`).
- **Action Labels:** Specific verb phrases (`Analyze Incident with AI`, `Mark Resolution Successful`, `Recall Similar Incidents`).
- **Demo Data Transparency:** When backend endpoints are unreachable, clearly label simulated telemetry and memory records as `Demo Mode (Offline Preview)`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
