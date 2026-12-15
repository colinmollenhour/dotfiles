# Recent additions (4.9 to 4.13)

What Nuxt UI added after 4.8, with the first version that has it. Check the project's installed version before using any of these. Fetch the component or composable page for the API; this list only says what exists.

## Not yet in the upstream skill index

| API | Since | Use for |
|---|---|---|
| `UToggle` | 4.13 | One button that is pressed on or off (bold, pin, favorite). Takes `Button` props plus `active-color` and `active-variant`. |
| `UToggleGroup` | 4.13 | A row of toggle buttons. `type="single"` (default) or `type="multiple"`, `orientation`, `attached`. Use instead of hand-built segmented controls or tab-like button rows. |
| `UChart` | 4.12 | Line, area, bar and donut charts on TanStack Charts, rendered as SVG. Needs the optional peer `@tanstack/charts`. Props `data`, `index` (x key), `categories` (series with `key`, `label`, `color`), `type`, `stacked`, `curve`, legend, tooltip, axis and grid options; `center` and `tooltip` slots. |
| `UChatAttachment` | 4.13 | A file attached to a chat prompt or message. `UChatPrompt` takes files with `v-model:files` and queues messages with `v-model:queue`; `toFileUIParts` from `@nuxt/ui/utils/ai` converts files for the AI SDK. |
| `useTour` | 4.9 | Guided tours. Re-anchors one `UPopover` across steps: `useTour([{ target: '#id' \| selector \| element \| () => ref \| null, ...anyFields }])`, bind `tour.open` and `tour.reference` to the popover, drive with `start()`, `next()`, `prev()`, `hasNext`, `hasPrev`, `current`. |
| `useScrollShadow` | 4.x | Fade masks on the edges of a scroll container when it overflows: `useScrollShadow(el, options?)`. `UScrollArea` has the same as its `shadow` prop (4.9). |
| `toast.promise()` | 4.13 | `useToast()` loading toast that turns into success or error: `await toast.promise(p, { loading, success, error })`; each state is a title string, a partial toast, or a function of the result/error. Returns the promise. |
| `@nuxt/ui/eslint` | 4.13 | ESLint flat config on `eslint-plugin-better-tailwindcss`. `no-palette-colors` flags raw palette classes (`text-gray-500` → `text-muted`), `no-conflicting-classes` flags `p-2 p-4`. Nuxt: `ui: { eslint: true }`. Vue: `...nuxtUI({ entryPoint: 'src/assets/css/main.css' })`. Checks `class`, `:ui`, `UTheme` and the Vite plugin's `ui`. |

## Other additions by version

**4.13** - `Select`/`SelectMenu`/`InputMenu` pass `item` to their trigger slots. `CommandPalette` `ignoreFilter`. `ChatMessages` `footer` slot and scroll methods; `ChatMessage` `part` slot; `ChatTool` `error`. `Switch` thumb stretches while pressed. `Table` sets `aria-busy` and hides the empty state while loading, and merges grouped headers across rows.

**4.12** - `Calendar` `yearsPerPage`. `CheckboxGroup` `max`. `loop` prop on keyboard-navigable components. `as` prop to choose heading elements. `ContextMenu` `open` and `pressOpenDelay`. `FileUpload` `reject` event and custom file items in `v-model`. `InputMenu` default slot. `InputNumber` `startingValue` and `allowInvalid`. `NavigationMenu` `viewport`. `Sidebar` `breakpoint`. Toast actions `closeOnClick`. `ProsePrompt` `prompt`. Prose components importable from `@nuxt/ui/components/prose`. `UApp` follows the `@nuxtjs/i18n` locale.

**4.11** - `USplitter` (resizable panels). `UProgressGroup` (segmented progress). `icon` in `CheckboxGroup`/`RadioGroup` items. Vue plugin `experimental.componentDetection`.

**4.10** - `UInputRating`. `Modal`/`Slideover` `unmountOnHide`. `Drawer` `close` and `closeIcon`. `Empty` `loading` and `loadingIcon`. `Popover` `enableTouch`. `Table` and `ScrollArea` virtualizer `getScrollElement`. Configurable prose heading anchors and code copy button. Used icons are pre-bundled in Nuxt and Vite builds.

**4.9** - `Calendar` month and year selection. `icon: false` hides a component's default icon. `FileUpload` exposes `removeFile` in slots. `Modal`/`Slideover` `enter` and `leave` events. `PinInput` `separator`. `ScrollArea` `shadow`. `Sidebar` `transition`. `theme.unstyled` option. Slot classes can be replaced with a function. Focus styles are the same across components. Vite plugin `root` option for the `.nuxt-ui` directory.

Release notes: <https://github.com/nuxt/ui/releases>.
