/**
 * Volmean Studio Website Configuration
 * ---------------------------------------------------------------------------
 * Update this single file when your checkout links, pricing, installer URL,
 * or release version change.
 * Leave `buyUrl` or `downloadInstallerUrl` empty ("") before launch to show
 * visitors a clean early-access / launch notification modal.
 */
window.VOLMEAN_SITE_CONFIG = {
  version: "3.10.38",
  released: "2026-12-13",
  edition: "Commercial Edition",

  // One-time purchase per numbered version: Studio 01 gets every update until Studio 02, then bug fixes.
  pricing: {
    showPrice: true,
    product: "Volmean Studio 01",
    amount: "$10",
    period: "one-time",
    badge: "Studio 01",
    note: "One payment. No subscription, nothing to cancel.",
    // Checkout page of the store you sell through (https only). Empty = "Get notified" until sales open.
    buyUrl: "",
    seats: "1 Windows PC at a time, move it whenever you like",
    offlineGrace: "Works offline for up to 7 days between license checks",
    updates: "Every Studio 01 update until Studio 02 comes out, then bug-fix updates"
  },

  links: {
    // Fallback checkout URL if plan-specific pricing.monthly/annual.buyUrl is blank
    buyUrl: "",
    // Example: "https://updates.volmeanstudio.com/Volmean_Studio_v3.10.33_Setup.exe"
    downloadInstallerUrl: "",
    // Optional: Public Cloudflare R2 / CDN URL of latest_commercial.json for live version/SHA-256 sync
    // Example: "https://updates.volmeanstudio.com/latest_commercial.json"
    manifestUrl: "",
    blenderPluginUrl: "./downloads/volmean_studio_addon.py",
    afterEffectsPluginUrl: "./downloads/Volmean_Studio_AE_Panel.jsx",
    supportEmail: "volmean@gmail.com"
  },

  installer: {
    filename: "Volmean_Studio_v3.10.38_Setup.exe",
    sha256: "",
    sizeLabel: "Windows 10 / 11 (64-bit) Installer",
    note: "Resumable setup with NVIDIA GPU & disk pre-check"
  }
};
