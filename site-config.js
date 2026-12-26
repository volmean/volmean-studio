/**
 * Volmean website: version, price and links. The page reads everything else from index.html.
 *
 * While `pricing.buyUrl` / `links.downloadInstallerUrl` are empty, the buttons open the "Get notified" window.
 * Opening the sales or the download: see "Going live" in README.md.
 */
window.VOLMEAN_SITE_CONFIG = {
  version: "3.10.54",
  released: "2026-12-26",

  // One-time purchase per numbered version: Studio 01 gets every update until Studio 02, then bug fixes.
  pricing: {
    product: "Volmean 01",
    amount: "$10",
    period: "one-time",
    badge: "Studio 01",
    note: "One payment. No subscription, nothing to cancel.",
    buyUrl: "",  // the store's checkout page, https only
    seats: "1 Windows PC at a time, move it whenever you like",
    offlineGrace: "Works offline for up to 7 days between license checks",
    updates: "Every Studio 01 update until Studio 02 comes out, then bug-fix updates"
  },

  links: {
    downloadInstallerUrl: "",  // Setup.exe, https only
    // Optional: https address of latest_commercial.json; the page then shows its version and SHA-256 by itself.
    // Its host has to be added to connect-src in the Content-Security-Policy of index.html.
    manifestUrl: "",
    blenderPluginUrl: "./downloads/volmean_studio_addon.py",
    afterEffectsPluginUrl: "./downloads/Volmean_Studio_AE_Panel.jsx",
    supportEmail: "volmean@gmail.com"
  },

  installer: {
    filename: "Volmean_Studio_v3.10.54_Setup.exe",
    sha256: ""  // installer_sha256 in latest_commercial.json
  }
};
