/**
 * Global setup: warm up Next.js dev-mode lazy-compiled chunks by pre-visiting
 * the pages we'll use in tests. Without this, app-pages-internals.js and
 * main-app.js are 404 on first Playwright visit and React never hydrates.
 */
export default async function globalSetup() {
  const pages = ['/play/create', '/play/join'];
  for (const path of pages) {
    try {
      await fetch(`http://localhost:3000${path}`);
    } catch {
      // server may not be up yet — Playwright's webServer handles the wait
    }
  }
  // Small pause to allow compilation to finish
  await new Promise(r => setTimeout(r, 1000));
}
