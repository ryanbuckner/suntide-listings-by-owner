// Builds the public site into _site/.
// Reads data/totals.json (kept up to date by a daily Apps Script trigger, which
// commits only the counts, never owner names or contact links) and data/app_url.txt
// (the Apps Script web app's /exec address), and renders index.template.html and
// sitemap.xml with those values. If app_url.txt is empty, the page still builds and
// deploys, showing a short "coming soon" message instead of a broken iframe.

import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";

const ASSETS = ["favicon.svg", "favicon-32.png", "apple-touch-icon.png", "icon-192.png",
                "icon-512.png", "social-card.png", "site.webmanifest", "404.html"];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function main() {
  const totals = JSON.parse(await readFile("data/totals.json", "utf8"));
  const appUrl = (await readFile("data/app_url.txt", "utf8")).trim();
  if (!appUrl) console.warn("data/app_url.txt is empty: the page will show a coming-soon message instead of the tool.");

  // Google Analytics: data/ga_id.txt holds the GA4 Measurement ID. Empty means no tag on the page.
  const gaId = (await readFile("data/ga_id.txt", "utf8")).trim();
  if (gaId && !/^G-[A-Z0-9]+$/.test(gaId)) throw new Error("data/ga_id.txt is not a GA4 Measurement ID: " + gaId);
  if (!gaId) console.warn("data/ga_id.txt is empty: the page will not send anything to Google Analytics.");
  const analyticsTag = !gaId ? "" : `<!-- Google Analytics -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag() { dataLayer.push(arguments); }
    gtag("js", new Date());
    gtag("config", "${gaId}");
  </script>`;

  const now = new Date();
  const updated = new Date(totals.updatedIso);
  const checked = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" })
    .format(updated) + " Eastern";
  const lastmod = now.toISOString().slice(0, 10);

  const saleWord = totals.sale === 1 ? "week" : "weeks";
  const rentWord = totals.rent === 1 ? "week" : "weeks";
  const countsSentence = `${totals.sale} ${saleWord} for sale and ${totals.rent} ${rentWord} for rent`;

  let html = await readFile("index.template.html", "utf8");
  const fill = {
    ANALYTICS_TAG: analyticsTag,
    APP_URL: JSON.stringify(appUrl).slice(1, -1),
    SALE_COUNT: String(totals.sale),
    RENT_COUNT: String(totals.rent),
    COUNTS_SENTENCE: esc(countsSentence),
    COUNTS_SENTENCE_JSON: JSON.stringify(countsSentence).slice(1, -1),
    LAST_CHECKED: esc(checked),
    LAST_CHECKED_ISO: updated.toISOString()
  };
  for (const [k, v] of Object.entries(fill)) html = html.split(`{{${k}}}`).join(v);
  if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error("Unfilled placeholder: " + html.match(/\{\{[A-Z_]+\}\}/)[0]);

  // structured data must still be valid JSON
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  JSON.parse(ld[1]);

  const sitemap = (await readFile("sitemap.template.xml", "utf8")).split("{{LASTMOD}}").join(lastmod);

  await mkdir("_site", { recursive: true });
  await writeFile("_site/index.html", html);
  await writeFile("_site/sitemap.xml", sitemap);
  for (const f of ASSETS) await copyFile(f, `_site/${f}`);
  console.log("Built _site. Counts:", countsSentence, "as of", checked, "| app url set:", !!appUrl, "| analytics:", gaId || "off");
}

main().catch((e) => { console.error(e); process.exit(1); });
