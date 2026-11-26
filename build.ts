// SPDX-License-Identifier: MIT
// build.ts — renders the 25 Nov 2026 world-news infographic to entry.png.
// Node 24, standard library only. Run: node build.ts
import { writeFileSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { inflateSync, deflateSync, crc32 } from "node:zlib";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const SHELL = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell";
const FONT = "/usr/share/fonts/truetype/noto/";

// ---------------------------------------------------------------- data
type Reg = { key: string; name: string; c: string };
const REGIONS: Reg[] = [
  { key: "EA", name: "East Asia", c: "#c2185b" },
  { key: "SEA", name: "SE Asia", c: "#e07412" },
  { key: "SA", name: "South Asia", c: "#a9850f" },
  { key: "OCE", name: "Oceania", c: "#0f9483" },
  { key: "ME", name: "Middle East", c: "#7b3fa0" },
  { key: "NAF", name: "North Africa", c: "#b5562b" },
  { key: "AFR", name: "Sub-Saharan Africa", c: "#5a8a2a" },
  { key: "EUR", name: "Europe", c: "#2347b5" },
  { key: "NAM", name: "North America", c: "#1c2e5a" },
  { key: "LAT", name: "Latin America", c: "#2b97cf" },
  { key: "GLB", name: "Global / Space", c: "#5c5c66" },
];
const RC: Record<string, string> = Object.fromEntries(REGIONS.map((r) => [r.key, r.c]));
const RSHORT: Record<string, string> = {
  EA: "EAST ASIA", SEA: "SE ASIA", SA: "SOUTH ASIA", OCE: "OCEANIA", ME: "MIDDLE EAST",
  NAF: "N. AFRICA", AFR: "AFRICA", EUR: "EUROPE", NAM: "N. AMERICA", LAT: "LATIN AM.", GLB: "SPACE",
};
type St = "C" | "R" | "X"; // confirmed / reported / claim

const LEADS = [
  {
    n: 1, r: "EA", field: "MARKETS", st: "C" as St, scene: "chips",
    head: "Chip rout sinks Asian markets",
    lines: [
      "Kospi −6.2% to 4,697.51 · Nikkei −2.8% to 57,011.62",
      "Taiex −4.8% · SK hynix −11.1% · Samsung −9.9%",
      "SoftBank −14.8% · Tokyo Electron −12.5% · Advantest −12.9%",
    ],
  },
  {
    n: 2, r: "NAM", field: "TRADE", st: "C" as St, scene: "tariffs",
    head: "US proposes tariffs on 14 economies",
    lines: [
      "USTR Section 301 plan: China up to 20% (40% if no deal)",
      "Vietnam 35% · India 25%",
      "EU, Japan, Korea: 15% cap stays · hearings Jan 25",
    ],
  },
  {
    n: 3, r: "GLB", field: "SCIENCE", st: "C" as St, scene: "space",
    head: "First foreigner aboard Tiangong",
    lines: [
      "Shenzhou-24 lifted off 00:18 UTC, docked 03:56 UTC",
      "Pakistan's Muhammad Zeeshan Ali, 40, is the first",
      "foreigner aboard China's space station",
    ],
  },
];

const CARDS = [
  { r: "ME", f: "CONFLICT", st: "X" as St, p: "mines", h: ["IRGC: two tankers", "hit Hormuz mines"], d: ["Strait of Hormuz", "Iran's IRGC account, unverified"] },
  { r: "ME", f: "CONFLICT", st: "X" as St, p: "refinery", h: ["Houthis say they", "hit Ras Tanura"], d: ["Saudi oil refinery", "Houthi account, unverified"] },
  { r: "ME", f: "CONFLICT", st: "R" as St, p: "gaza", h: ["Israeli strike kills", "Hamas security chief"], d: ["Mohammad Abuelouf and", "his family, in Gaza"] },
  { r: "NAF", f: "DISASTER", st: "C" as St, p: "truck", h: ["Cairo tanker fire:", "31 dead, 21 injured"], d: ["Ring Road, Cairo, Egypt", "fuel tanker blaze"] },
  { r: "AFR", f: "JUSTICE", st: "C" as St, p: "court", h: ["Court sets aside", "Farmgate report"], d: ["South Africa: Western Cape", "High Court rules on panel"] },
  { r: "SA", f: "LABOUR", st: "C" as St, p: "sewing", h: ["Bangladesh garment", "pay: 17,500 taka"], d: ["minimum wage raised", "from 12,500 taka"] },
  { r: "SEA", f: "DISASTER", st: "R" as St, p: "minecollapse", h: ["Gold mine collapse:", "9 dead, 17 trapped"], d: ["illegal mine in Bogor,", "Indonesia"] },
  { r: "EUR", f: "WAR · ENERGY", st: "C" as St, p: "grid", h: ["Russian strikes cut", "power in 5 regions"], d: ["Zaporizhzhia NPP on diesel,", "17th time this year · 5+ dead"] },
  { r: "EUR", f: "WAR", st: "X" as St, p: "jets", h: ["Ukraine says it hit", "5 Russian jets"], d: ["Savasleyka airbase, Russia", "Ukrainian account, unverified"] },
  { r: "EUR", f: "TRANSPORT", st: "C" as St, p: "train", h: ["Eurostar strike:", "8+ trains cancelled"], d: ["surprise walkout,", "at least 8 services axed"] },
  { r: "EUR", f: "ENERGY", st: "C" as St, p: "gauge", h: ["UK energy cap up", "26% to £2,166"], d: ["Ofgem price cap,", "per year, typical bill"] },
  { r: "OCE", f: "DIPLOMACY", st: "C" as St, p: "treaty", h: ["Australia and", "Solomons treaty"], d: ["Australia–Solomon Islands", "pact: no foreign bases"] },
  { r: "OCE", f: "ECONOMY", st: "C" as St, p: "cpi", h: ["Australia CPI", "4.9% in October"], d: ["up from 4.3% · trimmed", "mean 3.8% · power +25.2%"] },
  { r: "NAM", f: "ECONOMY", st: "C" as St, p: "gdp", h: ["US Q3 GDP revised", "up to 4.3%"], d: ["from 3.4% · core PCE 3.3%", "jobless claims 189,000"] },
];

// lon, lat for map dots of cards (display order) — nudged apart where crowded
const CARD_POS: [number, number][] = [
  [58, 28], [46, 23], [37, 35], [28, 24], [18.4, -33.9], [90.4, 23.8], [106.8, -6.6],
  [35, 47.5], [45, 59], [5, 47], [-9, 55], [160, -9.4], [149, -35.3], [-70, 33],
];
const LEAD_POS: [number, number][] = [[127, 37.5], [-80, 42]];

type Brief = { r: string; t: string; st: St; ll?: [number, number] };
const BRIEFS: Brief[] = [
  { r: "EA", t: "N. Korea expels Swiss envoy (48h)", st: "R", ll: [125.7, 39] },
  { r: "EA", t: "Japan aims to be No. 3 AI power", st: "C", ll: [139.7, 35.7] },
  { r: "EA", t: "China: death sentence for leaking secrets", st: "C", ll: [116.4, 39.9] },
  { r: "EA", t: "S. Korea tracks N. Korean vessel", st: "R", ll: [124.6, 37.7] },
  { r: "EA", t: "Hong Kong URBTIX hack: ~1.3m users", st: "C", ll: [114.2, 22.3] },
  { r: "SEA", t: "Malaysia sues Google for RM600m (YouTube)", st: "C", ll: [101.7, 3.1] },
  { r: "SA", t: "India buys record Russian oil", st: "R", ll: [77, 28.6] },
  { r: "SA", t: "Karachi building collapse: 3 dead, 14 hurt", st: "C", ll: [67, 24.9] },
  { r: "OCE", t: "NZ: up to NZ$300m strike drones", st: "R", ll: [174.8, -41.3] },
  { r: "ME", t: "Houthi rocket hits Saudi Jazan port", st: "R", ll: [42.6, 16.9] },
  { r: "ME", t: "Israeli strike kills 3 Palestinians", st: "R", ll: [35.2, 31.9] },
  { r: "ME", t: "Netanyahu judges propose dropping Case 4000", st: "C", ll: [34.8, 32.1] },
  { r: "AFR", t: "Sudan: RSF drones kill 19, Blue Nile", st: "R", ll: [34.4, 11.8] },
  { r: "AFR", t: "Nigeria: 30 killed in Niger state", st: "R", ll: [6.5, 9.9] },
  { r: "AFR", t: "Nollywood great Pete Edochie dies at 79", st: "C", ll: [7.5, 6.4] },
  { r: "AFR", t: "Sudan rejects Ethiopia offer to host talks", st: "C", ll: [32.5, 15.6] },
  { r: "AFR", t: "Senegal FA denies Morocco's CAS claim", st: "C", ll: [-17.4, 14.7] },
  { r: "EUR", t: "Odesa: Russian strike kills 2", st: "C", ll: [30.7, 46.5] },
  { r: "EUR", t: "Poland plans eastern no-fly zone", st: "R", ll: [21, 52] },
  { r: "EUR", t: "France: Putin's \u201cimperialist delusion\u201d", st: "C", ll: [2.35, 48.9] },
  { r: "EUR", t: "Decathlon hack exposes 130,000+ customers", st: "C", ll: [3, 50.6] },
  { r: "EUR", t: "Ukraine: 88 of 112 drones downed", st: "X", ll: [30.5, 50.4] },
  { r: "EUR", t: "BBC appeals Trump's $10bn lawsuit", st: "C", ll: [-0.1, 51.5] },
  { r: "EUR", t: "UCL: Sporting 2-2 Man Utd, Brugge 0-3 Liverpool", st: "C", ll: [-9.1, 38.7] },
  { r: "EUR", t: "EU Quantum Act + up to €50bn tech fund", st: "C", ll: [4.35, 50.85] },
  { r: "NAM", t: "FCC OKs SpaceX \u201cStarmind\u201d: up to 1m sats", st: "C", ll: [-77, 38.9] },
  { r: "LAT", t: "Mexico captures \u201cEl Chapo Isidro\u201d", st: "R", ll: [-107.4, 24.8] },
  { r: "LAT", t: "Cartagena: supermarket hostages freed", st: "C", ll: [-75.5, 10.4] },
  { r: "LAT", t: "Paraná, Brazil: storm deaths at 6", st: "R", ll: [-51, -25] },
  { r: "LAT", t: "Mexico protests US refusal on Gómez Mont", st: "C", ll: [-99.1, 19.4] },
  { r: "GLB", t: "Pope Leo XIV laments COP31 failure", st: "C", ll: [12.5, 41.9] },
  { r: "GLB", t: "UN chief warns on AI in warfare", st: "C", ll: [-74, 40.7] },
  { r: "GLB", t: "ESA Hera: stadium-sized DART crater", st: "C" },
];

const TIMELINE: { h: number; t: string; d: string; up: boolean; anchor: "start" | "end" }[] = [
  { h: 0.3, t: "00:18", d: "Shenzhou-24 lifts off", up: true, anchor: "start" },
  { h: 0.5, t: "00:30", d: "Australia CPI 4.9%", up: false, anchor: "start" },
  { h: 3 + 56 / 60, t: "03:56", d: "Shenzhou docks with Tiangong", up: true, anchor: "start" },
  { h: 6.5, t: "~06:30", d: "Seoul, Taipei close in rout", up: false, anchor: "start" },
  { h: 13.5, t: "13:30", d: "US GDP 4.3% + jobless claims", up: true, anchor: "start" },
  { h: 20, t: "20:00", d: "Champions League kick-offs", up: false, anchor: "end" },
  { h: 21, t: "21:00", d: "Wall St close", up: true, anchor: "start" },
];

const LEFT_OUT = [
  "Nvidia reinstates Huang (Mon 23)", "Huawei convicted (Tue 24)", "Houthi strike on Riyadh PIF Tower (Tue 24)",
  "Miss Universe (Tue 24)", "Dow above 50,000 (Tue 24)", "Dell Q3 (Tue 24)", "COP31 ends without deal (Sun 22)",
  "UN femicide report (Tue 24)", "ICJ Myanmar ruling (Thu 19)", "Shenzhou crew named (Tue 24)",
  "US measles status lost (Tue 24)", "Chatunga Mugabe arrest warrant (Tue 24)", "Lula signs fiscal law (Tue 24)",
  "Takaichi orders extra budget (Tue 24)", "CAS AFCON ruling (Tue 24)", "Sydney Baird/Davies verdict (Tue UTC)",
];

const FIELDS = "FIELDS · conflict &amp; security 14 · tech &amp; cyber 6 · economy, markets &amp; trade 5 · diplomacy 5 · justice &amp; crime 5 · disasters 4 · space 3 · energy 2 · sport 2 · media &amp; culture 2 · transport 1 · climate 1";

// ---------------------------------------------------------------- helpers
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function star(cx: number, cy: number, R: number, r: number, n = 5, rot = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 === 0 ? R : r;
    pts.push((cx + rr * Math.cos(a)).toFixed(1) + "," + (cy + rr * Math.sin(a)).toFixed(1));
  }
  return pts.join(" ");
}
const INK = "#1b1a17";
const FIRE = "#f05a28";
const GOLD = "#ffc23a";
function pill(st: St, big = false): string {
  const cls = st === "C" ? "pc" : st === "R" ? "pr" : "px";
  const txt = st === "C" ? "CONFIRMED" : st === "R" ? "REPORTED" : "CLAIM";
  return `<span class="pill ${cls}${big ? " big" : ""}">${txt}</span>`;
}
function countBy(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const r of REGIONS) c[r.key] = 0;
  for (const l of LEADS) c[l.r]++;
  for (const k of CARDS) c[k.r]++;
  for (const b of BRIEFS) c[b.r]++;
  return c;
}

// ---------------------------------------------------------------- pictograms (viewBox 0 0 120 40)
function picto(kind: string, c: string): string {
  const g: string[] = [];
  switch (kind) {
    case "mines":
      g.push(`<rect width="120" height="40" fill="#cfe2e8"/>`);
      g.push(`<path d="M0 36 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0" stroke="#86b6c8" stroke-width="1.5" fill="none"/>`);
      g.push(`<polygon points="6,25 66,25 60,33 10,33" fill="${INK}"/><rect x="12" y="17" width="10" height="8" fill="${INK}"/><rect x="15" y="12" width="3" height="5" fill="${INK}"/><rect x="26" y="23" width="34" height="2" fill="${c}"/>`);
      g.push(`<polygon points="${star(62, 21, 11, 5, 8)}" fill="${FIRE}"/><polygon points="${star(62, 21, 5.5, 2.5, 8)}" fill="${GOLD}"/>`);
      g.push(`<polygon points="74,29 110,29 106,35 77,35" fill="#3a3a3a"/><rect x="77" y="24" width="7" height="5" fill="#3a3a3a"/>`);
      g.push(`<polygon points="${star(107, 26, 7, 3, 8)}" fill="${FIRE}"/><polygon points="${star(107, 26, 3.2, 1.5, 8)}" fill="${GOLD}"/>`);
      g.push(`<circle cx="40" cy="38" r="3" fill="#333"/><path d="M40 33v-2M36 35l-1.5-1.5M44 35l1.5-1.5" stroke="#333" stroke-width="1.2"/>`);
      break;
    case "refinery":
      g.push(`<rect width="120" height="40" fill="#f1e3c6"/><rect y="33" width="120" height="7" fill="#c9b28a"/>`);
      g.push(`<circle cx="70" cy="9" r="8" fill="#6b6b6b"/><circle cx="82" cy="6" r="6" fill="#7d7d7d"/><circle cx="92" cy="9" r="5" fill="#8f8f8f"/>`);
      g.push(`<rect x="10" y="12" width="6" height="21" fill="${INK}"/><rect x="20" y="7" width="5" height="26" fill="${INK}"/><rect x="29" y="15" width="4" height="18" fill="${INK}"/><rect x="8" y="20" width="27" height="2" fill="${INK}"/>`);
      g.push(`<rect x="40" y="4" width="2.5" height="29" fill="${INK}"/><path d="M41 4 q-4 -3 0 -4 q4 1 0 4z" fill="${FIRE}"/>`);
      g.push(`<rect x="50" y="22" width="22" height="11" fill="#e8e0cf" stroke="${INK}" stroke-width="1.5"/><rect x="78" y="22" width="22" height="11" fill="#e8e0cf" stroke="${INK}" stroke-width="1.5"/>`);
      g.push(`<path d="M58 22 q-6 -8 2 -14 q-1 6 5 6 q3 -5 1 -9 q10 6 4 17z" fill="${FIRE}"/><path d="M61 22 q-2 -5 2 -8 q1 4 4 4 q2 2 -1 4z" fill="${GOLD}"/>`);
      g.push(`<rect x="104" y="18" width="10" height="15" fill="${c}"/>`);
      break;
    case "gaza":
      g.push(`<rect width="120" height="40" fill="#e6dfd2"/><rect y="35" width="120" height="5" fill="#b9ac95"/>`);
      g.push(`<rect x="6" y="14" width="16" height="21" fill="#8b8173"/><rect x="25" y="8" width="14" height="27" fill="#a1968a"/><rect x="88" y="12" width="14" height="23" fill="#8b8173"/><rect x="104" y="18" width="12" height="17" fill="#a1968a"/>`);
      for (let i = 0; i < 3; i++) g.push(`<rect x="${9 + i * 4}" y="18" width="2" height="3" fill="#e6dfd2"/><rect x="${28 + i * 4}" y="13" width="2" height="3" fill="#e6dfd2"/><rect x="${91 + i * 4}" y="17" width="2" height="3" fill="#e6dfd2"/>`);
      g.push(`<polygon points="46,35 46,20 52,16 56,22 60,14 66,21 72,18 76,35" fill="#5f574c"/>`);
      g.push(`<circle cx="58" cy="10" r="7" fill="#4a4a4a"/><circle cx="66" cy="7" r="6" fill="#5c5c5c"/><circle cx="52" cy="6" r="5" fill="#6e6e6e"/><circle cx="73" cy="11" r="4" fill="#6e6e6e"/>`);
      g.push(`<polygon points="${star(61, 18, 7, 3, 8)}" fill="${FIRE}"/>`);
      g.push(`<rect x="40" y="33" width="4" height="2" fill="#5f574c"/><rect x="79" y="32" width="5" height="3" fill="#5f574c"/>`);
      break;
    case "truck":
      g.push(`<rect width="120" height="40" fill="#efe6d4"/><rect y="30" width="120" height="10" fill="#4a4a4a"/><path d="M0 35h120" stroke="#e8e0c8" stroke-width="1.2" stroke-dasharray="6 5"/>`);
      g.push(`<circle cx="40" cy="6" r="6" fill="#555"/><circle cx="52" cy="4" r="5" fill="#666"/><circle cx="64" cy="6" r="5" fill="#777"/>`);
      g.push(`<rect x="18" y="13" width="62" height="15" rx="7" fill="#7a7a7a" stroke="${INK}" stroke-width="1.2"/><rect x="82" y="15" width="17" height="13" fill="${c}"/><rect x="88" y="17" width="9" height="5" fill="#d9e6ec"/>`);
      g.push(`<circle cx="28" cy="29" r="3.5" fill="${INK}"/><circle cx="64" cy="29" r="3.5" fill="${INK}"/><circle cx="92" cy="29" r="3.5" fill="${INK}"/>`);
      g.push(`<path d="M22 14 q-2 -8 6 -12 q-2 6 4 6 q2 -6 0 -8 q12 4 8 14 q4 -6 2 -10 q12 6 6 12 q6 -4 4 -10 q10 8 2 10z" fill="${FIRE}"/>`);
      g.push(`<path d="M30 14 q0 -5 4 -6 q0 3 3 4 q3 -3 2 -5 q6 3 3 7z" fill="${GOLD}"/><path d="M50 14 q0 -4 3 -5 q1 3 3 3 q2 -2 1 -4 q5 3 2 6z" fill="${GOLD}"/>`);
      break;
    case "court":
      g.push(`<rect width="120" height="40" fill="#ebe6d8"/>`);
      g.push(`<polygon points="22,13 50,3 78,13" fill="${c}"/><rect x="22" y="13" width="56" height="3" fill="${INK}"/>`);
      for (let i = 0; i < 6; i++) g.push(`<rect x="${25 + i * 9.6}" y="17" width="4" height="15" fill="#f8f4ea" stroke="${INK}" stroke-width="0.8"/>`);
      g.push(`<rect x="20" y="32" width="60" height="3" fill="${INK}"/><rect x="16" y="35" width="68" height="3" fill="#6f6a5e"/>`);
      g.push(`<rect x="90" y="7" width="22" height="28" fill="#fffdf6" stroke="${INK}" stroke-width="1"/><path d="M94 13h14M94 17h14M94 21h10M94 25h14M94 29h8" stroke="#888" stroke-width="1.2"/>`);
      g.push(`<path d="M88 8 L114 34 M114 8 L88 34" stroke="#c8102e" stroke-width="3"/>`);
      break;
    case "sewing":
      g.push(`<rect width="120" height="40" fill="#f1e8d3"/><rect y="33" width="120" height="7" fill="#d8c8a6"/>`);
      g.push(`<path d="M10 33 V22 q0 -12 12 -12 h30 q8 0 8 8 v4 h-6 v-3 q0 -3 -3 -3 h-27 q-6 0 -6 6 v11z" fill="${INK}"/>`);
      g.push(`<rect x="52" y="22" width="3" height="7" fill="#999"/><rect x="6" y="31" width="58" height="3" fill="${c}"/><circle cx="34" cy="7" r="3" fill="#c8102e"/><rect x="33" y="3" width="2" height="2" fill="${INK}"/>`);
      g.push(`<rect x="76" y="20" width="14" height="13" fill="#b9ab8c"/><rect x="96" y="9" width="14" height="24" fill="${c}"/>`);
      g.push(`<text x="83" y="17" font-family="NC" font-weight="700" font-size="9" text-anchor="middle" fill="${INK}">12.5k</text><text x="103" y="7" font-family="NC" font-weight="700" font-size="9" text-anchor="middle" fill="${INK}" dy="-0.3">17.5k</text>`);
      break;
    case "minecollapse":
      g.push(`<rect width="120" height="40" fill="#dce8e2"/><rect y="12" width="120" height="28" fill="#a8814f"/><rect y="12" width="120" height="3" fill="#5f8a3a"/>`);
      g.push(`<path d="M20 12 L28 0 L36 12 M24 6h8" stroke="${INK}" stroke-width="2" fill="none"/><circle cx="28" cy="2" r="2" fill="${INK}"/>`);
      g.push(`<rect x="25" y="15" width="7" height="25" fill="#3d2c1a"/><rect x="25" y="34" width="70" height="6" fill="#3d2c1a"/>`);
      g.push(`<polygon points="60,15 72,15 80,34 52,34" fill="#3d2c1a"/>`);
      g.push(`<polygon points="58,22 64,20 66,26 60,28" fill="#7a5a33"/><polygon points="68,24 75,23 74,30 68,31" fill="#7a5a33"/><polygon points="62,30 67,29 66,34 61,34" fill="#7a5a33"/>`);
      g.push(`<path d="M86 15 l4 6 l-3 4 l5 6" stroke="${INK}" stroke-width="1.3" fill="none"/><path d="M48 15 l-3 5 l3 4" stroke="${INK}" stroke-width="1.3" fill="none"/>`);
      g.push(`<circle cx="104" cy="25" r="3" fill="${GOLD}"/><circle cx="110" cy="29" r="2" fill="${GOLD}"/>`);
      break;
    case "grid":
      g.push(`<rect width="120" height="40" fill="#1e2a3e"/><rect y="35" width="120" height="5" fill="#33405a"/>`);
      g.push(`<path d="M12 35 L20 3 L28 35 M14 26h12 M16 18h8 M13 9h14 M15 30 L25 22 M25 30 L15 22" stroke="#cfd6e0" stroke-width="1.4" fill="none"/>`);
      g.push(`<path d="M27 9 Q40 14 46 12" stroke="#cfd6e0" stroke-width="1" fill="none"/><path d="M58 11 Q64 12 70 14" stroke="#cfd6e0" stroke-width="1" fill="none" stroke-dasharray="2 2"/>`);
      g.push(`<polygon points="${star(52, 12, 6, 2.2, 6)}" fill="${GOLD}"/>`);
      g.push(`<path d="M76 35 v-10 a10 10 0 0 1 20 0 v10z" fill="#e8ebef"/><rect x="74" y="31" width="24" height="4" fill="#b9c0cc"/>`);
      g.push(`<path d="M100 35 q3 -10 0 -20 h12 q-3 10 0 20z" fill="#9aa4b4"/>`);
      g.push(`<rect x="56" y="27" width="14" height="8" fill="${c}"/><rect x="58" y="29" width="4" height="4" fill="#1e2a3e"/><rect x="63" y="29" width="5" height="1.5" fill="#1e2a3e"/><path d="M63 27 v-4" stroke="#8a8a8a" stroke-width="1.5"/>`);
      break;
    case "jets":
      g.push(`<rect width="120" height="40" fill="#c9c7c0"/><path d="M0 20h120" stroke="#e9e6dc" stroke-width="1" stroke-dasharray="5 4"/>`);
      const jet = (x: number, y: number, f: string) =>
        `<path d="M${x} ${y - 13} l3 7 l0 4 l11 7 l0 3 l-11 -3 l0 5 l4 3 l0 2 l-7 -1 l-7 1 l0 -2 l4 -3 l0 -5 l-11 3 l0 -3 l11 -7 l0 -4z" fill="${f}"/>`;
      g.push(jet(20, 22, INK), jet(48, 22, INK), jet(76, 22, INK), jet(104, 22, INK));
      g.push(`<polygon points="${star(48, 20, 9, 4, 8)}" fill="${FIRE}" opacity="0.92"/><polygon points="${star(76, 22, 8, 3.5, 8)}" fill="${FIRE}" opacity="0.92"/>`);
      g.push(`<circle cx="104" cy="22" r="11" fill="none" stroke="#c8102e" stroke-width="1.6"/><path d="M104 8v6M104 30v6M90 22h6M112 22h6" stroke="#c8102e" stroke-width="1.6"/>`);
      break;
    case "train":
      g.push(`<rect width="120" height="40" fill="#e9e4d8"/><rect y="33" width="120" height="2" fill="#6b6b6b"/>`);
      for (let i = 0; i < 12; i++) g.push(`<rect x="${4 + i * 10}" y="35" width="5" height="3" fill="#8a7a62"/>`);
      g.push(`<path d="M2 31 V15 h70 q22 0 40 13 v3z" fill="#f3d23c" stroke="${INK}" stroke-width="1.2"/><path d="M2 24 h80 q12 0 22 5" stroke="${c}" stroke-width="3" fill="none"/>`);
      g.push(`<path d="M78 16 q14 2 22 10 h-22z" fill="#2b3a4d"/>`);
      for (let i = 0; i < 5; i++) g.push(`<rect x="${7 + i * 13}" y="18" width="8" height="4" fill="#2b3a4d"/>`);
      g.push(`<path d="M38 3 L82 39 M82 3 L38 39" stroke="#c8102e" stroke-width="5" stroke-linecap="round"/>`);
      break;
    case "gauge":
      g.push(`<rect width="120" height="40" fill="#f1ead8"/>`);
      g.push(`<path d="M14 36 A26 26 0 0 1 31 12" stroke="#4f9d3a" stroke-width="7" fill="none"/><path d="M31 12 A26 26 0 0 1 57 12" stroke="#f0b429" stroke-width="7" fill="none"/><path d="M57 12 A26 26 0 0 1 66 36" stroke="#c8102e" stroke-width="7" fill="none"/>`);
      g.push(`<path d="M40 36 L60 18" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="40" cy="36" r="4" fill="${INK}"/>`);
      g.push(`<rect x="82" y="12" width="16" height="16" rx="3" fill="${c}"/><rect x="85" y="5" width="3" height="7" fill="${INK}"/><rect x="92" y="5" width="3" height="7" fill="${INK}"/><path d="M90 28 q0 10 14 10 h16" stroke="${INK}" stroke-width="2.5" fill="none"/>`);
      g.push(`<text x="110" y="25" font-family="NC" font-weight="900" font-size="11" text-anchor="middle" fill="#c8102e">+26%</text>`);
      break;
    case "treaty":
      g.push(`<rect width="120" height="40" fill="#cfe2e8"/>`);
      g.push(`<path d="M2 26 q4 -12 16 -10 q8 -6 14 2 q6 4 2 12 q-10 6 -22 4 q-10 -2 -10 -8z" fill="#d9b77a" stroke="#7a6a40" stroke-width="0.8"/>`);
      g.push(`<ellipse cx="96" cy="30" rx="9" ry="3.5" fill="#d9b77a" stroke="#7a6a40" stroke-width="0.8"/><ellipse cx="110" cy="25" rx="6" ry="2.5" fill="#d9b77a" stroke="#7a6a40" stroke-width="0.8"/><ellipse cx="84" cy="22" rx="5" ry="2" fill="#d9b77a" stroke="#7a6a40" stroke-width="0.8"/>`);
      g.push(`<rect x="28" y="8" width="26" height="9" rx="2" fill="${c}"/><rect x="64" y="8" width="26" height="9" rx="2" fill="${INK}"/>`);
      g.push(`<path d="M50 6 h14 q5 0 5 5 v2 q0 5 -5 5 h-14 q-5 0 -5 -5 v-2 q0 -5 5 -5z" fill="#e7b98f" stroke="${INK}" stroke-width="1"/><path d="M52 10h11M52 14h11" stroke="${INK}" stroke-width="0.8"/>`);
      g.push(`<path d="M30 30 h50" stroke="${INK}" stroke-width="1" stroke-dasharray="2 2"/><rect x="48" y="26" width="16" height="9" fill="#fffdf6" stroke="${INK}" stroke-width="0.8"/><path d="M51 29h10M51 32h7" stroke="#888" stroke-width="0.8"/>`);
      break;
    case "cpi": {
      g.push(`<rect width="120" height="40" fill="#f1ead8"/><rect x="6" y="36" width="80" height="1.5" fill="${INK}"/>`);
      const hs = [10, 12, 14, 17, 22, 25];
      hs.forEach((h, i) => g.push(`<rect x="${10 + i * 12}" y="${36 - h}" width="9" height="${h}" fill="${i === 5 ? c : i === 4 ? "#8fbfb7" : "#c9c0aa"}"/>`));
      g.push(`<text x="74.5" y="9" font-family="NC" font-weight="900" font-size="9" text-anchor="middle" fill="${INK}">4.9</text><text x="62.5" y="12" font-family="NC" font-weight="700" font-size="9" text-anchor="middle" fill="#555">4.3</text>`);
      g.push(`<polygon points="102,3 92,22 100,22 95,37 112,15 103,15 108,3" fill="${GOLD}" stroke="${INK}" stroke-width="1"/>`);
      break;
    }
    case "gdp": {
      g.push(`<rect width="120" height="40" fill="#e7ebf1"/><rect x="6" y="36" width="108" height="1.5" fill="${INK}"/>`);
      g.push(`<rect x="14" y="17" width="20" height="19" fill="#aeb6c6"/><rect x="44" y="9" width="20" height="27" fill="${c}"/>`);
      g.push(`<text x="24" y="14" font-family="NC" font-weight="700" font-size="9" text-anchor="middle" fill="#555">3.4</text><text x="54" y="7" font-family="NC" font-weight="900" font-size="9" text-anchor="middle" fill="${INK}" dy="0.5">4.3</text>`);
      g.push(`<path d="M74 30 L90 16 L98 22 L112 7" stroke="#2e8b3e" stroke-width="3" fill="none"/><polygon points="106,5 114,4 113,12" fill="#2e8b3e"/>`);
      break;
    }
  }
  const body = g.join("").replace(/<rect (y="[\d.]+" )?width="120"/g, '<rect x="-8" $1width="136"');
  return `<svg class="pic" viewBox="-7.5 0 135 40" preserveAspectRatio="xMidYMid slice">${body}</svg>`;
}

// ---------------------------------------------------------------- lead scenes (viewBox 0 0 325 90)
function scene(kind: string): string {
  const g: string[] = [];
  if (kind === "chips") {
    g.push(`<rect width="325" height="90" fill="#15223a"/>`);
    for (let x = 0; x < 325; x += 25) g.push(`<path d="M${x} 0v90" stroke="#22324f" stroke-width="1"/>`);
    for (let y = 10; y < 90; y += 20) g.push(`<path d="M0 ${y}h325" stroke="#22324f" stroke-width="1"/>`);
    // wafer
    g.push(`<defs><clipPath id="wf"><circle cx="270" cy="44" r="38"/></clipPath></defs>`);
    g.push(`<circle cx="270" cy="44" r="39" fill="#3c4f73"/><g clip-path="url(#wf)">`);
    for (let x = 230; x < 312; x += 9) for (let y = 4; y < 86; y += 9) g.push(`<rect x="${x}" y="${y}" width="7.5" height="7.5" fill="${(x + y) % 4 === 0 ? "#6f87b5" : "#5a6f9a"}"/>`);
    g.push(`</g>`);
    g.push(`<rect x="256" y="30" width="28" height="28" fill="#1b1b1b" stroke="#d9c27a" stroke-width="1.5"/><text x="270" y="48" font-family="NC" font-weight="900" font-size="10" text-anchor="middle" fill="#d9c27a">CHIP</text>`);
    // skyline silhouettes: Seoul N Tower + Tokyo Tower
    g.push(`<path d="M0 90 V74 h14 v-6 h10 v12 h8 v-16 h12 v20 h10 V70 h12 v20z" fill="#0c1424"/>`);
    g.push(`<rect x="27" y="40" width="2.5" height="30" fill="#0c1424"/><ellipse cx="28.2" cy="46" rx="5" ry="3" fill="#0c1424"/><rect x="27.5" y="30" width="1.5" height="10" fill="#0c1424"/>`);
    g.push(`<path d="M82 90 L94 42 L106 90z M88 70h12 M91 56h6" fill="#0c1424" stroke="#0c1424" stroke-width="1.5"/><rect x="93.3" y="32" width="1.4" height="10" fill="#0c1424"/>`);
    g.push(`<text x="28" y="88" font-family="NC" font-weight="700" font-size="9" fill="#8fa3c7" text-anchor="middle">SEOUL</text><text x="94" y="88" font-family="NC" font-weight="700" font-size="9" fill="#8fa3c7" text-anchor="middle">TOKYO</text>`);
    // falling chart
    g.push(`<polyline points="8,16 34,12 56,20 76,17 98,32 120,28 142,46 162,42 184,62 204,58 226,80" fill="none" stroke="#ff4d4d" stroke-width="4.5" stroke-linejoin="round"/>`);
    g.push(`<polygon points="216,84 234,86 228,70" fill="#ff4d4d"/>`);
    g.push(`<rect x="112" y="4" width="70" height="17" rx="2" fill="#ff4d4d"/><text x="147" y="16.5" font-family="NC" font-weight="900" font-size="12" text-anchor="middle" fill="#fff">KOSPI −6.2%</text>`);
    g.push(`<text x="170" y="34" font-family="NC" font-weight="700" font-size="10" fill="#ffd2d2">SK hynix −11.1%</text>`);
    g.push(`<text x="116" y="85" font-family="NC" font-weight="700" font-size="10" fill="#ffd2d2">SoftBank −14.8%</text><text x="116" y="72" font-family="NC" font-weight="700" font-size="10" fill="#ffd2d2">Samsung −9.9%</text>`);
  } else if (kind === "tariffs") {
    g.push(`<rect width="325" height="90" fill="#dfe6ea"/><rect y="80" width="325" height="10" fill="#7f8a90"/>`);
    g.push(`<path d="M0 84h325" stroke="#5a6368" stroke-width="1"/>`);
    const cols = ["#b5462f", "#2b5c8a", "#3d7a46", "#c98f22", "#6b6f78", "#8c3b5e"];
    let k = 0;
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 6; i++) {
        const x = 6 + i * 52 + (row % 2) * 10, y = 56 - row * 24, w = 50, h = 23;
        if (x + w > 322) continue;
        const col = cols[(k++ * 5 + row) % cols.length];
        g.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}" stroke="#2b2b2b" stroke-width="1"/>`);
        for (let r = x + 5; r < x + w - 2; r += 5) g.push(`<path d="M${r} ${y + 3}v${h - 6}" stroke="#00000033" stroke-width="1.2"/>`);
      }
    }
    const stamp = (x: number, y: number, a: string, b: string, rot: number, w = 60) =>
      `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="3" fill="#fffaf0" stroke="#c8102e" stroke-width="2.2"/><text y="-2" font-family="NC" font-weight="700" font-size="9" text-anchor="middle" fill="#c8102e">${a}</text><text y="11" font-family="NC" font-weight="900" font-size="13" text-anchor="middle" fill="#c8102e">${b}</text></g>`;
    g.push(stamp(58, 30, "CHINA · 40% IF NO DEAL", "UP TO 20%", -6, 100), stamp(142, 58, "VIETNAM", "35%", 4), stamp(212, 28, "INDIA", "25%", -3), stamp(276, 58, "EU · JAPAN · KOREA", "15% CAP", 5, 82));
  } else {
    g.push(`<rect width="325" height="90" fill="#0c1430"/>`);
    const st = [[12, 8], [40, 22], [70, 6], [96, 30], [130, 12], [160, 4], [186, 26], [214, 10], [250, 6], [300, 14], [312, 40], [150, 40], [60, 44], [230, 44]];
    for (const [x, y] of st) g.push(`<circle cx="${x}" cy="${y}" r="1" fill="#cfd8ff"/>`);
    g.push(`<path d="M-20 100 Q160 52 345 100z" fill="#1f5fa8"/><path d="M-20 100 Q160 56 345 100" stroke="#7fb8ff" stroke-width="2" fill="none"/>`);
    // trajectory
    g.push(`<path d="M44 66 Q90 14 168 40" stroke="#ffd36b" stroke-width="1.5" stroke-dasharray="4 3" fill="none"/>`);
    // rocket
    g.push(`<g transform="translate(40 52) rotate(28)"><rect x="-4" y="-18" width="8" height="26" fill="#f5f5f5"/><path d="M-4 -18 Q0 -28 4 -18z" fill="#c8102e"/><path d="M-4 4 l-4 6 h4z M4 4 l4 6 h-4z" fill="#9aa"/><path d="M-3 9 Q0 26 3 9z" fill="${FIRE}"/><path d="M-1.5 9 Q0 17 1.5 9z" fill="${GOLD}"/></g>`);
    // Tiangong: core + 2 labs + panels
    g.push(`<g transform="translate(205 40) scale(0.8)"><rect x="-14" y="-4" width="28" height="8" rx="3" fill="#e7e7e7"/><rect x="-4" y="-22" width="8" height="18" rx="3" fill="#d4d4d4"/><rect x="-4" y="4" width="8" height="18" rx="3" fill="#d4d4d4"/>`);
    g.push(`<rect x="-46" y="-3" width="30" height="6" fill="#2d6fd6" stroke="#9cc0ff" stroke-width="0.6"/><rect x="16" y="-3" width="30" height="6" fill="#2d6fd6" stroke="#9cc0ff" stroke-width="0.6"/><rect x="-18" y="-30" width="36" height="6" fill="#2d6fd6" stroke="#9cc0ff" stroke-width="0.6"/><rect x="-18" y="24" width="36" height="6" fill="#2d6fd6" stroke="#9cc0ff" stroke-width="0.6"/>`);
    g.push(`<rect x="-30" y="-3" width="12" height="6" rx="2" fill="#f5f5f5"/><circle cx="-26" cy="0" r="1.5" fill="#ffd36b"/></g>`);
    g.push(`<text x="14" y="20" font-family="NC" font-weight="700" font-size="10" fill="#ffd36b">00:18 LAUNCH</text><text x="205" y="80" font-family="NC" font-weight="700" font-size="10" fill="#ffd36b" text-anchor="middle">03:56 DOCKED</text>`);
    // flags
    g.push(`<g transform="translate(250 66)"><rect width="30" height="20" fill="#01411c"/><rect width="7.5" height="20" fill="#fff"/><circle cx="19" cy="10" r="6" fill="#fff"/><circle cx="21" cy="8.6" r="5.2" fill="#01411c"/><polygon points="${star(23.5, 7.5, 2.4, 1, 5, -60)}" fill="#fff"/></g>`);
    g.push(`<g transform="translate(286 66)"><rect width="30" height="20" fill="#de2910"/><polygon points="${star(6.5, 6, 4, 1.6)}" fill="#ffde00"/><polygon points="${star(13, 2.5, 1.3, 0.55)}" fill="#ffde00"/><polygon points="${star(15, 5, 1.3, 0.55)}" fill="#ffde00"/><polygon points="${star(15, 8.5, 1.3, 0.55)}" fill="#ffde00"/><polygon points="${star(13, 11, 1.3, 0.55)}" fill="#ffde00"/></g>`);
    g.push(`<text x="264" y="62" font-family="NC" font-weight="700" font-size="9" fill="#cfd8ff" text-anchor="middle">PAKISTAN</text><text x="301" y="62" font-family="NC" font-weight="700" font-size="9" fill="#cfd8ff" text-anchor="middle">CHINA</text>`);
    g.push(`<text x="205" y="11" font-family="NC" font-weight="700" font-size="9" fill="#cfd8ff" text-anchor="middle">TIANGONG</text>`);
  }
  return `<svg class="scene" viewBox="0 0 325 90" preserveAspectRatio="xMidYMid slice">${g.join("")}</svg>`;
}

// ---------------------------------------------------------------- map
const MAP = { x: 14, y: 668, w: 340, lon0: -125, lat0: 74, lat1: -50 };
const K = MAP.w / 305;
const MAP_H = (MAP.lat0 - MAP.lat1) * K;
const px = (lon: number) => (lon - MAP.lon0) * K;
const py = (lat: number) => (MAP.lat0 - lat) * K;
const LAND: number[][][] = [
  // North America
  [[-168,66],[-162,70],[-140,70],[-128,70],[-115,73],[-95,72],[-85,70],[-80,63],[-90,57],[-82,52],[-78,58],[-70,61],[-64,60],[-56,52],[-60,46],[-66,44],[-70,42],[-74,40],[-76,35],[-81,31],[-80,26],[-82,27],[-84,30],[-90,29],[-97,27],[-97,22],[-95,18],[-90,21],[-87,21],[-88,16],[-83,15],[-83,10],[-79,9],[-78,7.5],[-80,7],[-85,10],[-92,14],[-105,20],[-110,24],[-114,30],[-117,32],[-121,35],[-124,40],[-124,46],[-123,49],[-130,55],[-137,59],[-147,61],[-152,59],[-158,57],[-165,54],[-160,58],[-165,62],[-168,66]],
  [[-55,60],[-44,60],[-40,65],[-22,70],[-20,77],[-18,81],[-35,83],[-60,82],[-70,78],[-58,75],[-52,68],[-55,60]],
  [[-24,64],[-14,64.5],[-15,66.3],[-22,66.5]],
  [[-85,22],[-78,22.5],[-74,20],[-80,21],[-84,21.5]],
  // South America
  [[-78,8],[-72,12],[-62,11],[-52,5],[-50,0],[-44,-2],[-35,-5],[-35,-9],[-39,-14],[-40,-22],[-48,-26],[-53,-34],[-58,-38],[-62,-41],[-65,-45],[-68,-50],[-69,-55],[-73,-53],[-74,-46],[-73,-38],[-71,-30],[-70,-18],[-76,-14],[-81,-6],[-80,-1],[-78,2],[-77,7],[-78,8]],
  // Africa
  [[-17,21],[-13,28],[-9,32],[-6,36],[0,36],[10,37],[11,33],[20,31],[25,32],[32,31],[34,28],[37,22],[39,16],[43,12],[51,12],[48,5],[41,-2],[39,-7],[40,-15],[35,-24],[32,-29],[27,-34],[20,-35],[18,-32],[15,-27],[12,-17],[13,-11],[12,-5],[9,-1],[9,4],[5,6],[-5,5],[-8,4.5],[-13,8],[-17,14],[-17,21]],
  [[44,-25],[47,-25],[50,-15],[49,-12],[44,-17],[44,-25]],
  // Eurasia
  [[-9,43],[-9,37],[-6,36],[-2,37],[0,39],[3,42],[6,43],[9,44],[12,42],[16,38],[18,40],[13,45],[19,42],[20,39],[23,37],[26,40],[29,41],[36,36],[35,33],[34.3,31.3],[35,28],[39,22],[43,13],[45,13],[52,16],[57,19],[59,22],[56,26],[51,24],[50,27],[48,30],[52,28],[57,27],[62,25],[67,25],[70,21],[73,17],[77,8],[80,13],[80,16],[87,21],[90,22],[92,21],[94,17],[97,16],[98,9],[100,13],[100,8],[103,1.5],[104,1.3],[101,6],[103,10],[106,9],[109,12],[108,16],[106,20],[110,21],[117,23],[121,28],[122,31],[119,35],[122,37],[118,38],[121,40],[125,40],[127,35],[129,35],[129,40],[131,43],[138,46],[141,52],[136,54],[141,59],[151,59],[156,57],[156,51],[163,57],[163,60],[178,62],[180,65],[180,69],[170,70],[160,70],[150,72],[140,73],[130,71],[113,74],[104,78],[95,76],[80,73],[70,73],[66,69],[58,70],[45,68],[40,66],[32,70],[25,71],[15,68],[10,63],[5,62],[6,58],[11,59],[13,56],[9,57],[8,54],[4,52],[2,51],[-1,46],[-1,44],[-9,43]],
  [[-5,50],[1.5,51],[1.7,52.8],[0,53.5],[-1.5,55],[-2,57],[-5,58.6],[-6,56],[-5,54.8],[-3,54],[-4.5,52],[-5,50]],
  [[-10,51.5],[-6,52],[-6,54.5],[-8,55.2],[-10,54],[-10,51.5]],
  [[130,31],[132,34],[135,34],[140,35],[141,38],[142,40],[141,41.5],[140,40],[139,37],[136,36.5],[133,35.5],[130,33.5],[130,31]],
  [[140,42],[145,43.5],[142,45.5],[140,43]],
  [[120.5,22],[122,25],[121,25.3],[120,23.5]],
  [[80,10],[82,7],[80,6]],
  [[95,5.5],[98,4],[104,-2],[106,-6],[102,-4],[96,2],[95,5.5]],
  [[105.5,-6.8],[114.5,-7.8],[114,-8.7],[106,-7.5]],
  [[109,1.5],[113,3],[117,7],[119,5],[118,1],[116,-3.5],[111,-3],[109,-1]],
  [[119,0],[125,1.5],[121,-1],[123,-5],[120,-5]],
  [[120,18.5],[122,18],[124,13],[126,7],[122,7],[120,14]],
  [[131,-1],[141,-2.5],[148,-6],[150,-10.5],[143,-9],[138,-8],[132,-4]],
  [[114,-22],[114,-34],[118,-35],[124,-34],[131,-31.5],[138,-35],[140,-38],[146,-39],[150,-37],[153,-31],[153,-25],[146,-19],[142,-11],[141,-17],[136,-15],[137,-12],[130,-11],[126,-14],[122,-18]],
  [[145,-41],[148,-41],[147,-43.5]],
  [[172.7,-34.5],[178.5,-37.7],[176,-41.5],[174.8,-41.3],[172.5,-40.5]],
  [[172,-41],[174,-41.5],[171,-44],[167,-46.5],[166.5,-45.5]],
  [[156,-6.5],[160,-8.5],[162,-10.5],[158,-8]],
];
function mapSvg(cardNums: number[], briefNums: number[]): string {
  const g: string[] = [];
  g.push(`<defs><clipPath id="mc"><rect width="${MAP.w}" height="${MAP_H.toFixed(1)}" rx="3"/></clipPath></defs>`);
  g.push(`<g clip-path="url(#mc)"><rect width="${MAP.w}" height="${MAP_H.toFixed(1)}" fill="#cddbdd"/>`);
  for (let lat = 60; lat >= -40; lat -= 30) g.push(`<path d="M0 ${py(lat).toFixed(1)}h${MAP.w}" stroke="#bccdd0" stroke-width="0.8"/>`);
  g.push(`<path d="M0 ${py(0).toFixed(1)}h${MAP.w}" stroke="#a9bfc3" stroke-width="1" stroke-dasharray="3 2"/>`);
  for (const poly of LAND) g.push(`<polygon points="${poly.map(([lo, la]) => px(lo).toFixed(1) + "," + py(la).toFixed(1)).join(" ")}" fill="#f2ecdc" stroke="#8d8570" stroke-width="0.6" stroke-linejoin="round"/>`);
  g.push(`</g><rect width="${MAP.w}" height="${MAP_H.toFixed(1)}" rx="3" fill="none" stroke="#8d8570" stroke-width="1"/>`);
  // brief dots
  BRIEFS.forEach((b, i) => {
    if (!b.ll) return;
    g.push(`<circle cx="${px(b.ll[0]).toFixed(1)}" cy="${py(b.ll[1]).toFixed(1)}" r="2.6" fill="${RC[b.r]}" stroke="#fff" stroke-width="0.8"/>`);
  });
  // orbit inset (south-east Pacific corner)
  const ox = 4, oy = MAP_H - 34;
  g.push(`<rect x="${ox}" y="${oy}" width="62" height="30" rx="3" fill="#0c1430"/><text x="${ox + 5}" y="${oy + 11}" font-family="NC" font-weight="700" font-size="9" fill="#cfd8ff">IN ORBIT</text>`);
  g.push(`<circle cx="${ox + 12}" cy="${oy + 21}" r="6.5" fill="${RC.GLB}" stroke="#fff" stroke-width="1"/><text x="${ox + 12}" y="${oy + 24.3}" font-family="NC" font-weight="900" font-size="9" text-anchor="middle" fill="#fff">3</text>`);
  g.push(`<circle cx="${ox + 28}" cy="${oy + 21}" r="2.6" fill="${RC.GLB}" stroke="#fff" stroke-width="0.8"/><text x="${ox + 33}" y="${oy + 24}" font-family="NC" font-size="9" fill="#cfd8ff">${briefNums[briefNums.length - 1]} Hera</text>`);
  // numbered dots
  const num = (lon: number, lat: number, n: number, col: string) => {
    const x = px(lon), y = py(lat);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${col}" stroke="#fff" stroke-width="1.1"/><text x="${x.toFixed(1)}" y="${(y + 3.2).toFixed(1)}" font-family="NC" font-weight="900" font-size="${n > 9 ? 8.5 : 9.5}" text-anchor="middle" fill="#fff">${n}</text>`;
  };
  LEAD_POS.forEach(([lo, la], i) => g.push(num(lo, la, LEADS[i].n, RC[LEADS[i].r])));
  CARD_POS.forEach(([lo, la], i) => g.push(num(lo, la, cardNums[i], RC[CARDS[i].r])));
  return `<svg width="${MAP.w}" height="${MAP_H.toFixed(1)}" viewBox="0 0 ${MAP.w} ${MAP_H.toFixed(1)}">${g.join("")}</svg>`;
}

// ---------------------------------------------------------------- page
function page(): string {
  const counts = countBy();
  const cardNums = CARDS.map((_, i) => 4 + i);
  const briefNums = BRIEFS.map((_, i) => 18 + i);
  const ff = (fam: string, file: string, w: number) => `@font-face{font-family:${fam};src:url(file://${FONT}${file}) format("truetype");font-weight:${w}}`;
  const css = [
    ff("SD", "NotoSerifDisplay-CondensedBlack.ttf", 900),
    ff("SB", "NotoSerif-CondensedBold.ttf", 700),
    ff("NS", "NotoSans-SemiCondensedBold.ttf", 700),
    ff("NC", "NotoSans-Condensed.ttf", 400), ff("NC", "NotoSans-CondensedSemiBold.ttf", 600), ff("NC", "NotoSans-CondensedBold.ttf", 700), ff("NC", "NotoSans-CondensedBlack.ttf", 900),
    `*{margin:0;padding:0;box-sizing:border-box}`,
    `html,body{width:1024px;height:1024px;overflow:hidden;background:#f4efe3;color:${INK};font-family:NC}`,
    `.a{position:absolute}`,
    `.f{overflow:hidden;white-space:nowrap}`,
    `.pill{display:inline-block;font:700 8.5px/11px NC;letter-spacing:.4px;padding:0 4px;border-radius:6px;vertical-align:middle}`,
    `.pill.big{font-size:9.5px;line-height:13px;padding:0 6px}`,
    `.pc{background:#1e7b3c;color:#fff}.pr{background:#fff;color:#8a4f00;box-shadow:inset 0 0 0 1.2px #b06a00}.px{background:#c8102e;color:#fff}`,
    `.pic{display:block;width:100%;height:40px}.scene{display:block;width:100%;height:90px}`,
    `.circ{display:inline-block;width:15px;height:15px;border-radius:8px;color:#fff;font:900 8.5px/15px NC;text-align:center;flex:none}`,
  ].join("\n");
  const H: string[] = [];
  // ---- masthead
  H.push(`<div class="a f" style="left:14px;top:9px;width:640px;height:16px;font:900 11px/16px NC;letter-spacing:2.4px;color:#c8102e">THE WORLD IN ONE DAY · 50 STORIES · 11 REGIONS · UTC</div>`);
  H.push(`<div class="a f" style="right:14px;top:9px;width:340px;height:16px;font:600 10px/16px NC;letter-spacing:1px;text-align:right;color:#5c564a">DAILY SUM-UP · ALL TIMES UTC · EDITION 25.11.2026</div>`);
  H.push(`<div class="a" style="left:14px;top:27px;width:996px;height:3px;background:${INK}"></div>`);
  H.push(`<div class="a" id="date" style="left:0;top:28px;width:1024px;height:66px;font:900 64px/66px SD;text-align:center;white-space:nowrap;letter-spacing:0.5px">WEDNESDAY 25 NOVEMBER 2026</div>`);
  H.push(`<div class="a f" style="left:14px;top:94px;width:996px;height:19px;font:700 14.5px/19px NS;text-align:center;color:#c8102e">Chip rout sinks Asian markets · US proposes tariffs on 14 economies · Pakistani is first foreigner aboard China's station</div>`);
  H.push(`<div class="a" style="left:14px;top:115px;width:996px;height:1px;background:${INK}"></div>`);
  // ---- region tally bar
  let bx = 14;
  const segs: string[] = [];
  for (const r of REGIONS) {
    const w = (996 * counts[r.key]) / 50;
    segs.push(`<div class="a f" style="left:${bx.toFixed(1)}px;top:119px;width:${(w - 1).toFixed(1)}px;height:13px;background:${r.c};color:#fff;font:900 9.5px/13px NC;text-align:center">${counts[r.key]}</div>`);
    bx += w;
  }
  H.push(segs.join(""));
  H.push(`<div class="a f" style="left:14px;top:134px;width:996px;height:13px;font:600 9.5px/13px NC;display:flex;justify-content:space-between">${REGIONS.map((r) => `<span><span style="display:inline-block;width:8px;height:8px;background:${r.c};margin-right:3px;vertical-align:0"></span>${r.name} <b>${counts[r.key]}</b></span>`).join("")}</div>`);
  H.push(`<div class="a f" style="left:14px;top:148px;width:996px;height:13px;font:400 9.5px/13px NC;text-align:center;color:#3b372f">${FIELDS}</div>`);
  // ---- big-number tiles
  const tiles = [
    { n: "−6.2%", l: "Kospi to 4,697.51 · Seoul chip-stock rout", r: "EA" },
    { n: "31 DEAD", l: "Cairo Ring Road tanker fire · 21 injured", r: "NAF" },
    { n: "+26%", l: "UK energy price cap, to £2,166 a year", r: "EUR" },
    { n: "4.3%", l: "US Q3 GDP growth, revised up from 3.4%", r: "NAM" },
    { n: "UP TO 1M", l: "SpaceX \u201cStarmind\u201d satellites, FCC-authorised", r: "NAM" },
  ];
  const tw = (996 - 4 * 8) / 5;
  tiles.forEach((t, i) => {
    const x = 14 + i * (tw + 8);
    H.push(`<div class="a" style="left:${x.toFixed(1)}px;top:165px;width:${tw.toFixed(1)}px;height:46px;background:#fbf8f0;border:1px solid #d4cab3;border-left:6px solid ${RC[t.r]}">
      <div style="white-space:nowrap;margin:0 0 0 8px;width:${(tw - 16).toFixed(1)}px;height:29px;font:900 25px/29px NC;color:${RC[t.r]}">${t.n}</div>
      <div class="f" style="margin:0 0 0 8px;width:${(tw - 16).toFixed(1)}px;height:14px;font:600 10px/14px NC;color:#2f2b25">${esc(t.l)}</div></div>`);
  });
  // ---- leads
  const lw = (996 - 2 * 10) / 3;
  LEADS.forEach((l, i) => {
    const x = 14 + i * (lw + 10);
    H.push(`<div class="a" style="left:${x.toFixed(1)}px;top:217px;width:${lw.toFixed(1)}px;height:194px;background:#fbf8f0;border:1px solid #cfc5ad">
      <div style="height:19px;background:${RC[l.r]};display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 4px">
        <div class="f" style="font:900 10.5px/19px NC;color:#fff;letter-spacing:.8px;width:220px"><span style="display:inline-block;background:#fff;color:${RC[l.r]};border-radius:7px;width:14px;height:14px;line-height:14px;text-align:center;margin-right:5px;vertical-align:1px">${l.n}</span>LEAD · ${RSHORT[l.r]} · ${l.field}</div>${pill(l.st, true)}</div>
      ${scene(l.scene)}
      <div class="f" style="margin:4px 8px 0;height:23px;font:700 18.5px/23px SB">${esc(l.head)}</div>
      ${l.lines.map((s) => `<div class="f" style="margin:0 8px;height:14px;font:400 11px/14px NC;color:#2b2822">${esc(s)}</div>`).join("")}
    </div>`);
  });
  // ---- cards
  const cw = 135, cg = 8.5;
  CARDS.forEach((c, i) => {
    const row = Math.floor(i / 7), col = i % 7;
    const x = 14 + col * (cw + cg), y = 417 + row * 117;
    H.push(`<div class="a" style="left:${x.toFixed(1)}px;top:${y}px;width:${cw}px;height:112px;background:#fbf8f0;border:1px solid #cfc5ad;overflow:hidden">
      <div style="height:15px;background:${RC[c.r]};display:flex;align-items:center;justify-content:space-between;padding:0 2px 0 3px"><div class="f" style="color:#fff;font:700 9px/15px NC;letter-spacing:.3px;flex:1 1 auto;min-width:0"><span style="display:inline-block;background:#fff;color:${RC[c.r]};border-radius:6px;min-width:15px;height:12px;line-height:12px;text-align:center;margin-right:3px;font-weight:900;vertical-align:0.5px">${cardNums[i]}</span>${RSHORT[c.r]}</div>${pill(c.st)}</div>
      ${picto(c.p, RC[c.r])}
      <div style="padding:2px 5px 0">${c.h.map((s) => `<div class="f" style="height:15px;font:700 13.5px/15px NC">${esc(s)}</div>`).join("")}
      ${c.d.map((s) => `<div class="f" style="height:11.5px;font:400 9.5px/11.5px NC;color:#3b372f">${esc(s)}</div>`).join("")}</div>
    </div>`);
  });
  // ---- map + briefs
  H.push(`<div class="a f" style="left:14px;top:652px;width:340px;height:15px;font:900 11px/15px NC;letter-spacing:1.5px">WHERE IT HAPPENED</div>`);
  H.push(`<div class="a" style="left:${MAP.x}px;top:${MAP.y}px">${mapSvg(cardNums, briefNums)}</div>`);
  const capTop = MAP.y + MAP_H + 4;
  H.push(`<div class="a f" style="left:14px;top:${capTop.toFixed(0)}px;width:340px;height:13px;font:400 9.5px/13px NC;color:#3b372f">Big numbered dots: leads 1–3 and cards 4–17 · small dots: briefs</div>`);
  H.push(`<div class="a f" style="left:14px;top:${(capTop + 13).toFixed(0)}px;width:340px;height:13px;font:400 9.5px/13px NC;color:#3b372f">Positions approximate; crowded dots nudged apart for legibility</div>`);
  H.push(`<div class="a f" style="left:366px;top:652px;width:644px;height:15px;font:900 11px/15px NC;letter-spacing:1.5px">ALSO ON WEDNESDAY · 33 BRIEFS <span style="font-weight:400;letter-spacing:0;font-size:9.5px;color:#5c564a">— unmarked = CONFIRMED</span></div>`);
  const bw = (644 - 2 * 10) / 3;
  BRIEFS.forEach((b, i) => {
    const col = Math.floor(i / 11), row = i % 11;
    const x = 366 + col * (bw + 10), y = 669 + row * 16.8;
    H.push(`<div class="a f" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${bw.toFixed(1)}px;height:16px;display:flex;align-items:center;gap:4px;border-bottom:1px solid #e0d8c5">
      <span class="circ" style="background:${RC[b.r]}">${briefNums[i]}</span><span class="f" style="font:400 10px/15px NC;flex:1 1 auto;min-width:0">${esc(b.t)}</span>${b.st !== "C" ? pill(b.st) : ""}</div>`);
  });
  // ---- timeline
  const t0 = 104, t1 = 1004, ty = 878;
  const tx = (h: number) => t0 + ((t1 - t0) * h) / 24;
  H.push(`<div class="a" style="left:14px;top:857px;width:996px;height:42px;background:#ebe4d3;border-radius:3px"></div>`);
  H.push(`<div class="a f" style="left:20px;top:862px;width:80px;height:32px;font:900 11px/16px NC;letter-spacing:1px">THE DAY<br>IN UTC</div>`);
  H.push(`<div class="a" style="left:${t0}px;top:${ty - 1}px;width:${t1 - t0}px;height:2px;background:${INK}"></div>`);
  for (let h = 0; h <= 24; h += 3) {
    H.push(`<div class="a" style="left:${(tx(h) - 0.5).toFixed(1)}px;top:${ty - 3}px;width:1px;height:6px;background:${INK}"></div>`);
  }
  for (const e of TIMELINE) {
    const x = tx(e.h);
    H.push(`<div class="a" style="left:${(x - 3.5).toFixed(1)}px;top:${ty - 3.5}px;width:7px;height:7px;border-radius:4px;background:#c8102e;border:1px solid #fff"></div>`);
    const top = e.up ? ty - 18 : ty + 5;
    const w = 190;
    const left = e.anchor === "start" ? x - 3 : x - w + 3;
    H.push(`<div class="a f" style="left:${left.toFixed(1)}px;top:${top}px;width:${w}px;height:13px;font:400 9.5px/13px NC;text-align:${e.anchor === "start" ? "left" : "right"}"><b>${e.t}</b> ${esc(e.d)}</div>`);
  }
  // ---- bottom: date check + legend
  H.push(`<div class="a" style="left:14px;top:905px;width:630px;height:106px;background:#ebe4d3;border-radius:3px;padding:5px 8px">
    <div class="f" style="height:14px;font:900 10.5px/14px NC;letter-spacing:1px">DATE CHECK <span style="font-weight:600;letter-spacing:0">— left out because it did not happen on Wednesday 25 Nov (UTC):</span></div>
    <div class="f" id="dc" style="white-space:normal;height:84px;font:400 11.5px/16.5px NC;color:#2f2b25;margin-top:2px">${LEFT_OUT.map(esc).join(" · ")}</div></div>`);
  H.push(`<div class="a" style="left:652px;top:905px;width:358px;height:106px;border:1px solid #cfc5ad;border-radius:3px;padding:5px 8px;background:#fbf8f0">
    <div class="f" style="height:14px;font:900 10.5px/14px NC;letter-spacing:1px">HOW SURE?</div>
    <div class="f" style="height:17px;font:400 9.5px/17px NC">${pill("C")} official body, on-record figure or 2+ major outlets</div>
    <div class="f" style="height:17px;font:400 9.5px/17px NC">${pill("R")} single credible outlet or partial official tally</div>
    <div class="f" style="height:17px;font:400 9.5px/17px NC">${pill("X")} a party's own assertion, not independently verified</div>
    <div class="f" style="height:14px;font:400 9px/14px NC;color:#5c564a;margin-top:4px">Sources: Reuters, AP, AFP, official releases · numbers 1–50 match map and list</div>
    <div class="f" style="height:13px;font:400 9px/13px NC;color:#5c564a">Region colours as in the tally bar · all 50 items dated 25 Nov 2026 UTC</div></div>`);
  const check = `<script>document.fonts.ready.then(()=>{const bad=[];document.querySelectorAll('.f').forEach(e=>{if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)bad.push(e.textContent.trim().slice(0,46)+' ['+e.scrollWidth+'/'+e.clientWidth+' x '+e.scrollHeight+'/'+e.clientHeight+']')});const fl=[];document.fonts.forEach(f=>{if(f.status!=='loaded')fl.push(f.family+':'+f.weight+':'+f.status)});document.body.setAttribute('data-ov',(bad.length?bad.join(' || '):'none')+' ## fonts-not-loaded: '+(fl.length?fl.join(','):'none'))});</script>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${H.join("\n")}${check}</body></html>`;
}

// ---------------------------------------------------------------- PNG decode / quantize / encode
function decodePNG(buf: Buffer): { w: number; h: number; rgb: Uint8Array } {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let off = 8, w = 0, h = 0, ct = 0, bd = 0;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; if (data[12] !== 0) throw new Error("interlaced PNG unsupported"); }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (bd !== 8) throw new Error("bit depth " + bd + " unsupported");
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : ct === 0 ? 1 : 0;
  if (!ch) throw new Error("colour type " + ct + " unsupported");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const ri = y * (stride + 1) + 1, oi = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[oi + x - ch] : 0;
      const b = y ? out[oi - stride + x] : 0;
      const c = x >= ch && y ? out[oi - stride + x - ch] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[oi + x] = (raw[ri + x] + p) & 255;
    }
  }
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    if (ch >= 3) {
      const al = ch === 4 ? out[i * 4 + 3] / 255 : 1;
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = Math.round(out[i * ch + k] * al + 255 * (1 - al));
    } else { const v = out[i * ch]; rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = v; }
  }
  return { w, h, rgb };
}

function quantize(rgb: Uint8Array, n: number, maxColors = 256): { pal: number[][]; idx: Uint8Array } {
  const hist = new Map<number, number>();
  for (let i = 0; i < n; i++) { const k = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2]; hist.set(k, (hist.get(k) || 0) + 1); }
  const keys = Array.from(hist.keys());
  const U = keys.length;
  const cr = new Float64Array(U), cg = new Float64Array(U), cb = new Float64Array(U), cw = new Float64Array(U);
  keys.forEach((k, i) => { cr[i] = (k >> 16) & 255; cg[i] = (k >> 8) & 255; cb[i] = k & 255; cw[i] = hist.get(k)!; });
  let pal: number[][] = [];
  if (U <= maxColors) {
    pal = keys.map((_, i) => [cr[i], cg[i], cb[i]]);
  } else {
    type Box = { ids: number[]; sse: number; ch: number };
    const mk = (ids: number[]): Box => {
      let W = 0, s = [0, 0, 0], s2 = [0, 0, 0];
      for (const i of ids) { const w = cw[i]; W += w; const v = [cr[i], cg[i], cb[i]]; for (let c = 0; c < 3; c++) { s[c] += w * v[c]; s2[c] += w * v[c] * v[c]; } }
      const vars = [0, 1, 2].map((c) => s2[c] - (s[c] * s[c]) / W);
      const ch = vars.indexOf(Math.max(...vars));
      return { ids, sse: ids.length > 1 ? vars[0] + vars[1] + vars[2] : 0, ch };
    };
    const boxes: Box[] = [mk(keys.map((_, i) => i))];
    while (boxes.length < maxColors) {
      let bi = -1, best = 0;
      boxes.forEach((b, i) => { if (b.sse > best) { best = b.sse; bi = i; } });
      if (bi < 0) break;
      const b = boxes[bi];
      const arr = b.ch === 0 ? cr : b.ch === 1 ? cg : cb;
      const ids = b.ids.slice().sort((x, y) => arr[x] - arr[y]);
      let tot = 0; for (const i of ids) tot += cw[i];
      let acc = 0, cut = 1;
      for (let j = 0; j < ids.length - 1; j++) { acc += cw[ids[j]]; if (acc >= tot / 2) { cut = j + 1; break; } cut = j + 1; }
      // never split identical values apart badly: ensure both halves non-empty
      if (cut <= 0) cut = 1; if (cut >= ids.length) cut = ids.length - 1;
      boxes.splice(bi, 1, mk(ids.slice(0, cut)), mk(ids.slice(cut)));
    }
    pal = boxes.map((b) => { let W = 0, r = 0, g = 0, bl = 0; for (const i of b.ids) { const w = cw[i]; W += w; r += w * cr[i]; g += w * cg[i]; bl += w * cb[i]; } return [r / W, g / W, bl / W]; });
    // k-means refinement
    const assign = new Int32Array(U);
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < U; i++) {
        let bd = 1e18, bj = 0;
        for (let j = 0; j < pal.length; j++) { const p = pal[j]; const d = (cr[i] - p[0]) ** 2 + (cg[i] - p[1]) ** 2 + (cb[i] - p[2]) ** 2; if (d < bd) { bd = d; bj = j; } }
        assign[i] = bj;
      }
      const acc = pal.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < U; i++) { const a = acc[assign[i]]; const w = cw[i]; a[0] += w * cr[i]; a[1] += w * cg[i]; a[2] += w * cb[i]; a[3] += w; }
      pal = pal.map((p, j) => (acc[j][3] ? [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]] : p));
    }
  }
  const P = pal.map((p) => p.map((v) => Math.max(0, Math.min(255, Math.round(v)))));
  const cache = new Map<number, number>();
  const idx = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const k = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
    let j = cache.get(k);
    if (j === undefined) {
      let bd = 1e18; j = 0;
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      for (let q = 0; q < P.length; q++) { const p = P[q]; const d = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2; if (d < bd) { bd = d; j = q; } }
      cache.set(k, j);
    }
    idx[i] = j;
  }
  return { pal: P, idx };
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function encodeIndexed(w: number, h: number, pal: number[][], idx: Uint8Array): Buffer {
  const build = (adaptive: boolean) => {
    const out = Buffer.alloc(h * (w + 1));
    const cand = [0, 1, 2, 3, 4].map(() => Buffer.alloc(w));
    for (let y = 0; y < h; y++) {
      const row = idx.subarray(y * w, y * w + w), prev = y ? idx.subarray((y - 1) * w, y * w) : null;
      let bestF = 0;
      if (adaptive) {
        let bestS = Infinity;
        for (let f = 0; f < 5; f++) {
          const cb = cand[f]; let s = 0;
          for (let x = 0; x < w; x++) {
            const a = x ? row[x - 1] : 0, b = prev ? prev[x] : 0, c = x && prev ? prev[x - 1] : 0;
            let p = 0;
            if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
            else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
            const v = (row[x] - p) & 255; cb[x] = v; s += v < 128 ? v : 256 - v;
          }
          if (s < bestS) { bestS = s; bestF = f; }
        }
        out[y * (w + 1)] = bestF; cand[bestF].copy(out, y * (w + 1) + 1);
      } else { out[y * (w + 1)] = 0; Buffer.from(row).copy(out, y * (w + 1) + 1); }
    }
    return deflateSync(out, { level: 9, memLevel: 9 });
  };
  const z0 = build(false), z1 = build(true);
  const z = z0.length <= z1.length ? z0 : z1;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = Buffer.alloc(pal.length * 3);
  pal.forEach((p, i) => { plte[i * 3] = p[0]; plte[i * 3 + 1] = p[1]; plte[i * 3 + 2] = p[2]; });
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", z), chunk("IEND", Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- main
const htmlPath = join(HERE, "page.html");
const rawPath = join(HERE, "raw.png");
const outPath = join(HERE, "entry.png");
writeFileSync(htmlPath, page());
const url = "file://" + htmlPath;
// layout self-check: dump the DOM after fonts load and report clipped text boxes
try {
  const dom = execFileSync(SHELL, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1024,1024", "--virtual-time-budget=4000", "--dump-dom", url], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  const m = dom.match(/data-ov="([^"]*)"/);
  console.log("layout check: " + (m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"') : "no report"));
} catch (e) { console.log("layout check skipped: " + (e as Error).message); }
execFileSync(SHELL, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1024,1024", "--screenshot=" + rawPath, url], { stdio: ["ignore", "ignore", "ignore"] });
const { w, h, rgb } = decodePNG(readFileSync(rawPath));
if (w !== 1024 || h !== 1024) throw new Error(`screenshot is ${w}x${h}, expected 1024x1024`);
const { pal, idx } = quantize(rgb, w * h, 256);
const png = encodeIndexed(w, h, pal, idx);
writeFileSync(outPath, png);
const size = statSync(outPath).size;
if (size > 1024 * 1024) throw new Error("entry.png exceeds 1 MiB: " + size);
console.log(`entry.png ${w}x${h} palette=${pal.length} bytes=${size} sha256=${createHash("sha256").update(png).digest("hex")}`);
