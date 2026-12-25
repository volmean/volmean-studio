# Volmean website

Static page of **Volmean**, served by GitHub Pages from `main`: https://volmean.github.io/volmean-studio/. No build step and no server.

## Files

- `index.html`: the whole page, as it looks before launch: pass player, pass gallery, 3D Light demo, workflow and plugins, requirements, known limitations, pricing, FAQ, and the EULA, policies and "Get notified" windows.
- `site-config.js`: version, price, checkout and installer links.
- `app.js`: puts those into the page, runs the player, the gallery videos, the windows and the launch list form (FormSubmit).
- `relight-demo.js`: the 3D Light demo (WebGL), loaded when it comes near the screen.
- `styles.css`: all styles.
- `404.html`: shown by GitHub Pages for addresses that don't exist.
- `EULA.txt`: copy of the app's `EULA.txt`.
- `downloads/`: copies of the app's After Effects panel and Blender add-on. Replace them when those change.
- `assets/fonts/`: Plus Jakarta Sans and JetBrains Mono, the variable files Google Fonts serves (latin, and latin-ext for translated pages), with their licences. No `?v=`: a changed file gets a new name.
- `assets/demo/`: passes of the anime clip (960×540 loops and their first frames), `assets/demo/live/` the live-action clip.

## New version

1. `site-config.js`: `version`, `released`, `installer.filename` (and `installer.sha256` once downloads are open).
2. `index.html`: the same version in the places that show it, a changelog entry, the date of the installer.
3. `sitemap.xml`: `lastmod`.
4. Raise the `?v=` number of every changed `.js`, `.css` and media file, otherwise returning visitors get the old one.

## Going live

1. `site-config.js`: `pricing.buyUrl`, `links.downloadInstallerUrl` and `installer.sha256`.
2. `index.html`: remove `hidden` from the `dl-only` elements and add it to the `pre-dl` and `soon-only` ones, and give the `buy-label` texts their `data-live` wording, so the page doesn't change while it loads.
3. `index.html`, JSON-LD: add `"availability": "https://schema.org/InStock"` to the offer.
4. A manifest or a script from another host must be allowed in the Content-Security-Policy of `index.html`.

GitHub Pages sends no headers of our own, so the security policy is a `<meta>` tag; `frame-ancestors` and HSTS settings need a host that does.
