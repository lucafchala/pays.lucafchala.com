# CLAUDE.md — pays.lucafchala.com (`subs`)

Client-side subscription tracker. No backend; data lives in the browser's `localStorage`. No build step; Cloudflare Pages deploys `main`.

- **Split:** pure logic in `core.js` (`window.SubsCore`, no DOM — keep it that way, it's unit-tested with `node --test tests/*.test.mjs`); UI in `app.js`; theme/lang in `theme.js` (`window.lfPrefs`, shared `lf_*` cookies across `*.lucafchala.com`).
- **Data compatibility matters.** `subsData` and the JSON export are a plain array whose v1 fields (`id, name, domain, price, currency, cycle, day, tags`) keep their names and types — the export feeds an external Python script. Add fields, never rename or retype existing ones. `normalize()` in `core.js` is the only place records are shaped or migrated.
- **Optional `priceHistory`** is added by `withPriceHistory()` when an edit changes the price, and only exists when non-empty, so old records keep their exact shape.
- **Encrypted backup** (`encryptBackup` / `decryptBackup` / `isEncryptedBackup` in `core.js`): the envelope is `{format:'subs-backup', v:1, kdf, salt, iv, ct}`. Never lower the PBKDF2 iterations for new files; `decryptBackup` refuses fewer than 100k.
- **Safari erases `localStorage` after 7 days without a visit** (every browser on the iPhone too, unless the page is on the Home Screen). `ERASES` in `app.js` changes the backup reminder's text and period there; `tests/safari.test.mjs` pins it.
- **`dialog()`** ignores a `close` event that arrives while it's open again (chained dialogs). Keep that guard.
- **Dates are `YYYY-MM-DD` strings in local time.** Use the helpers in `core.js` (`occurrences`, `nextOccurrence`, `nextMonthDay`, `prevMonthDay`, `addDays`, `daysIn`). `day` is the intended day of the month; `renews` is a known charge date; no occurrence is generated before `renews`.
- **`.ics` output must stay RFC 5545-valid:** CRLF, 75-octet folding, escaping, `UID` + `DTSTAMP`, `VALARM`. The tests cover it — run them after touching `toICS`.
- **Exchange rates have two sources:** AwesomeAPI, then Frankfurter (v2 API) only when the first fails. Each host must be in `connect-src` (`_headers`), or that source fails silently and the page keeps the saved rate. Frankfurter's rate is daily, so the page shows the quote's date, never the time it was fetched.
- **CSP is `script-src 'self'; style-src 'self'`:**
  - no inline scripts, no `on*=`, and no `style="…"` in HTML or in markup built by `innerHTML` — set styles through `element.style` (CSSOM is allowed);
  - escape every interpolated value with `esc()`;
  - CI greps for violations.
- **Every `<script>` has `data-cfasync="false"`.**
- **Keep `<h1 class="name">subs</h1>` exactly** — status.lucafchala.com looks for `subs`.
- **Nothing moves after the first paint:** `core.js` and `app.js` carry `blocking="render"`, so the browser paints once, already in the right language and with the calendar shown or hidden. It only works in `<head>`; browsers that don't know it ignore it. The exchange-rate line has its height reserved (`.rates { min-height }`).
- **Fields are 16 px on touch screens** (`@media (pointer: coarse)` in `style.css`): with smaller text, Safari on the iPhone zooms the page in when one is tapped. `tests/campos.test.mjs` pins it.
- **Strings** go in the `T.pt` / `T.en` objects in `app.js`. Static elements use `data-i18n` / `data-i18n-attr`.

## Album launch notice

- **Album launch notice: server-side only.** fotos' strip is inserted by `functions/_middleware.js` (`functions/_lib/destaque-servidor.js`, an identical copy in keys, pays and proof). Never load fotos' `/destaque.js` here or add fotos to the CSP: a third-party script would reach the subscriptions in `localStorage`. Keep `_routes.json` limited to `/`, keep fotos' answer escaped and limited to known album hosts, and change the copies together. See README → "Album launch notice".
