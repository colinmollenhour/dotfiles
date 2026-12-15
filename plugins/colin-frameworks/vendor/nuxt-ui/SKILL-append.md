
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
