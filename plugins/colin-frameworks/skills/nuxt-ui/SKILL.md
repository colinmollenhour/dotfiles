---
name: nuxt-ui
user-invocable: false
description: 'Build, design or debug UI with Nuxt UI v4 in Nuxt or Vue (Vite): component choice, theming, forms, tables, overlays, dashboards and page layouts, checked against current docs and the installed version.'
---

# Nuxt UI

Vue component library built on [Reka UI](https://reka-ui.com/) + [Tailwind CSS](https://tailwindcss.com/) + [Tailwind Variants](https://www.tailwind-variants.org/). Works with Nuxt, Vue (Vite), Laravel (Vite + Inertia), and AdonisJS (Vite + Inertia).

## MCP Server

For component API details (props, slots, events, full documentation, examples), use the [Nuxt UI MCP server](https://ui.nuxt.com/docs/getting-started/ai/mcp). If it isn't configured, don't add it yourself. Point the user to [its setup guide](https://ui.nuxt.com/docs/getting-started/ai/mcp) and use the [docs](https://ui.nuxt.com/docs) in the meantime.

Key MCP tools:
- `search-components` — find components by name, category, or intent (no params = list all)
- `search-composables` — find composables by name or description (no params = list all)
- `search-icons` — search Iconify icons (defaults to `lucide`), returns `i-{prefix}-{name}` names
- `get-component` — full component documentation with usage examples
- `get-component-metadata` — props, slots, events (lightweight, no docs content)
- `get-example` — real-world code examples

When you need to know **what a component accepts** or **how its API works**, use the MCP. This skill teaches you **when to use which component** and **how to build well**.

## Core rules (always apply)

1. **Always wrap the app in `UApp`** — required for toasts, tooltips, and programmatic overlays. Accepts a `locale` prop for i18n.
2. **Always use semantic colors** — `text-default`, `bg-elevated`, `border-muted`, etc. Never use raw Tailwind palette colors like `text-gray-500`.
3. **Read generated theme files for slot names** — Nuxt: `.nuxt/ui/<component>.ts`, Vue: `node_modules/.nuxt-ui/ui/<component>.ts`. These show every slot, variant, and default class for any component.
4. **Override priority** (highest wins): `ui` prop / `class` prop → global config → theme defaults.
5. **Icons use `i-{collection}-{name}` format** — `lucide` is the default collection. Use the MCP `search-icons` tool to find icons, or browse at [icones.js.org](https://icones.js.org).

## How to use this skill

Based on the task, load the relevant reference files **before writing any code**. Don't load everything — only what's needed.

### Reference files

**Guidelines** — design decisions and conventions:
- [design-system](references/guidelines/design-system.md) — semantic colors, theming, brand customization, variants, the `ui` prop
- [component-selection](references/guidelines/component-selection.md) — decision matrices: when to use Modal vs Slideover, Select vs SelectMenu, Toast vs Alert, etc.
- [conventions](references/guidelines/conventions.md) — coding patterns, slot naming, items arrays, composables, keyboard shortcuts
- [forms](references/guidelines/forms.md) — form validation, field layout, error handling, Standard Schema

**Layouts** — full page structure patterns:
- [landing](references/layouts/landing.md) — landing pages, blog, changelog, pricing
- [dashboard](references/layouts/dashboard.md) — admin UI with sidebar and panels
- [docs](references/layouts/docs.md) — documentation sites with navigation and TOC
- [chat](references/layouts/chat.md) — AI chat with Vercel AI SDK
- [editor](references/layouts/editor.md) — rich text editor with toolbars

**Recipes** — complete patterns for common tasks:
- [data-tables](references/recipes/data-tables.md) — tables with filters, pagination, sorting, selection
- [auth](references/recipes/auth.md) — login, signup, forgot password forms
- [overlays](references/recipes/overlays.md) — modals, slideovers, drawers, command palette
- [navigation](references/recipes/navigation.md) — headers, sidebars, breadcrumbs, tabs

**Quick reference:**
- [components](references/components.md) — categorized component index for finding the right component name

### Routing table

| Task | Load these references |
|---|---|
| Build a landing page | design-system, conventions, landing |
| Build a dashboard / admin UI | conventions, component-selection, dashboard |
| Add a settings page | conventions, forms |
| Create a login / signup form | conventions, forms, auth |
| Display data in a table | conventions, component-selection, data-tables |
| Customize theme / brand colors | design-system |
| Add a chat interface | conventions, chat |
| Add a modal, slideover, or drawer | conventions, component-selection, overlays |
| Build site navigation | conventions, component-selection, navigation |
| Build a documentation site | conventions, docs |
| Render markdown | component-selection, components, docs |
| Add a rich text editor | conventions, editor |
| General UI work | conventions, component-selection |

## Installation

### Nuxt

```bash
pnpm add @nuxt/ui tailwindcss
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css']
})
```

```css
/* app/assets/css/main.css */
@import "tailwindcss";
@import "@nuxt/ui";
```

```vue
<!-- app.vue -->
<template>
  <UApp>
    <NuxtPage />
  </UApp>
</template>
```

### Vue (Vite)

```bash
pnpm add @nuxt/ui tailwindcss
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'

export default defineConfig({
  plugins: [
    vue(),
    ui()
  ]
})
```

```ts
// src/main.ts
import './assets/css/main.css'
import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import ui from '@nuxt/ui/vue-plugin'
import App from './App.vue'

const app = createApp(App)
const router = createRouter({
  routes: [],
  history: createWebHistory()
})

app.use(router)
app.use(ui)
app.mount('#app')
```

```css
/* src/assets/css/main.css */
@import "tailwindcss";
@import "@nuxt/ui";
```

```vue
<!-- src/App.vue -->
<template>
  <UApp>
    <RouterView />
  </UApp>
</template>
```

> Add `class="isolate"` to your root `<div id="app">` in `index.html`.
> For Inertia: use `ui({ router: 'inertia' })` in `vite.config.ts`.

## Local additions

The sections above and `references/` come from the [official Nuxt UI skill](https://github.com/nuxt/ui/tree/v4/skills/nuxt-ui). This section and `local/` are added on top. Icon-only buttons still need an `aria-label`, and forms validate with a Zod schema on `UForm`.

### Match the installed version

The docs, the MCP and this skill describe the latest release. Before using a component, prop or composable, read the project's version (`node -p "require('@nuxt/ui/package.json').version"` from the directory with `package.json`). Docs mark newer APIs with badges such as `4.12+`. When the design needs something newer than the installed version, say so and propose the upgrade instead of reimplementing it by hand.

[local/recent-additions](local/recent-additions.md) lists the additions from 4.9 onward, including the ones this upstream snapshot doesn't index yet (`Toggle`, `ToggleGroup`, `Chart`, `ChatAttachment`, `useTour`, `useScrollShadow`, `toast.promise()`, the `@nuxt/ui/eslint` config).

### Docs without the MCP

When the MCP server isn't available, every docs page has a raw Markdown version:

- Component: `https://ui.nuxt.com/raw/docs/components/<kebab-name>.md` (for example `select-menu.md`)
- Composable: `https://ui.nuxt.com/raw/docs/composables/<kebab-name>.md` (for example `use-toast.md`)
- Index of all pages: `https://ui.nuxt.com/llms.txt`

Fetch only the page you need. Never load `llms-full.txt`.

### Vue (Vite) projects

Load [local/vue-vite](local/vue-vite.md) when the project uses `@nuxt/ui/vite` instead of the Nuxt module. Nuxt-only APIs (`useFetch`, `$fetch`, `app.config.ts`, `NuxtLink`, `@nuxt/content` prose rendering) don't exist there.

Upstream: [nuxt/ui `skills/nuxt-ui`](https://github.com/nuxt/ui/tree/61eb015375c77904be461d13c70c4953d81d2f76/skills/nuxt-ui) at `61eb015375c77904be461d13c70c4953d81d2f76`. License: [LICENSE](LICENSE).
