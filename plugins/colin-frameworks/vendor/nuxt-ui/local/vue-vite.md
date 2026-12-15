# Nuxt UI in a Vue (Vite) project

The upstream references mostly show Nuxt. In a project that uses `@nuxt/ui/vite` and `@nuxt/ui/vue-plugin`, translate as follows.

| Nuxt | Vue (Vite) |
|---|---|
| `app.config.ts` `ui: {...}` | `ui({ ui: {...} })` in `vite.config.ts` |
| `nuxt.config.ts` `ui: { theme, colorMode, prose }` | The same keys as options of `ui()` in `vite.config.ts` |
| Generated theme in `.nuxt/ui/<component>.ts` | `node_modules/.nuxt-ui/ui/<component>.ts` (moved by the `root` option) |
| `NuxtLink` | `RouterLink` (or plain `<a>` with `router: false`; Inertia with `router: 'inertia'`) |
| `useFetch`, `$fetch`, `useAsyncData` | The project's own data layer (for example TanStack Query or a fetch wrapper). Don't copy Nuxt data fetching from examples. |
| `@nuxtjs/color-mode` | The Vue plugin registers VueUse `useDark`; build custom toggles with `useColorMode` from `@vueuse/core`. `colorMode: false` disables it. The `ColorMode*` components work in both. |
| `ContentRenderer`, MDC | Not available. Render markdown with Comark (`Markdown` from `@comark/vue`), or import prose components from `@nuxt/ui/components/prose`. See the typography docs. |

## Auto-imports and types

- The Vite plugin auto-imports components (`unplugin-vue-components`) and composables such as `useToast`, `useOverlay` and `defineShortcuts` (`unplugin-auto-import`). Turn either off with `components: false` or `autoImport: false` and import from `@nuxt/ui/components/<Name>.vue` or `@nuxt/ui/composables`.
- With `dts: true` (default) the plugin writes `auto-imports.d.ts` and `components.d.ts` while Vite runs. `vue-tsc` fails with `Cannot find name 'useToast'` in a fresh checkout until a dev server or build has generated them, so run the build before the typecheck.

## Root container

`UApp` must wrap the app, and the root element in `index.html` needs `class="isolate"` so overlays stack above page content.
