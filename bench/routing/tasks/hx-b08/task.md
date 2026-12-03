We're launching in Brazil and Russia next quarter and the storefront UI (`src/ui/*.mjs`) has English text and US formatting hardcoded all over the place. I need internationalization: pull the strings out into locale catalogs, plural rules for English, Portuguese and Russian, and per-locale money/date/number formatting with fallback to English.

The README has the full spec: module paths, locale resolution, plural rules, number/money/date formats, and the exact translations for every key (don't invent your own wording). Please read it all, there are a few gotchas (Portuguese treats 0 as singular, Russian has three forms, missing translations must fall back, ...).

Acceptance criteria:

- `createApp({ locale })` from `src/app.mjs` returns `{ i18n, render(screen, data) }` and every user-visible string and formatted value on every screen comes from the i18n layer. `createApp()` with no locale keeps today's English output.
- New modules exactly as described in the README (`src/i18n/index.mjs` with `createI18n` and `pluralCategory`, locale catalogs under `src/i18n/locales/`, ...). No external dependencies, and don't use `Intl` for the formats (we want identical output on every Node build).
- Existing tests keep passing; add tests for the plural rules, fallback and formatting.
