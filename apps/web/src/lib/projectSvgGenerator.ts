import DOMPurify from "dompurify";
import { deriveProjectIdentity } from "../projectIdentity";

export type SvgIconStyle = "auto" | "emblem" | "geometric" | "orbit" | "pixel" | "monogram";

export type SvgIconPaletteId =
  | "auto"
  | "white"
  | "indigo"
  | "cyan"
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "sunset"
  | "ocean"
  | "mint"
  | "mono";

export interface SvgIconPalette {
  readonly id: Exclude<SvgIconPaletteId, "auto">;
  readonly bgStart: string;
  readonly bgEnd: string;
  readonly fg: string;
  readonly accent: string;
  readonly rim: string;
  readonly swatch: string;
}

export const SVG_ICON_PALETTES: ReadonlyArray<SvgIconPalette> = [
  {
    id: "indigo",
    bgStart: "#312e81",
    bgEnd: "#1e1b4b",
    fg: "#e0e7ff",
    accent: "#818cf8",
    rim: "#a5b4fc",
    swatch: "linear-gradient(135deg, #4f46e5, #1e1b4b)",
  },
  {
    id: "cyan",
    bgStart: "#0e7490",
    bgEnd: "#083344",
    fg: "#ecfeff",
    accent: "#22d3ee",
    rim: "#67e8f9",
    swatch: "linear-gradient(135deg, #06b6d4, #083344)",
  },
  {
    id: "emerald",
    bgStart: "#047857",
    bgEnd: "#022c22",
    fg: "#ecfdf5",
    accent: "#34d399",
    rim: "#6ee7b7",
    swatch: "linear-gradient(135deg, #10b981, #022c22)",
  },
  {
    id: "amber",
    bgStart: "#b45309",
    bgEnd: "#451a03",
    fg: "#fffbeb",
    accent: "#fbbf24",
    rim: "#fcd34d",
    swatch: "linear-gradient(135deg, #f59e0b, #451a03)",
  },
  {
    id: "rose",
    bgStart: "#be123c",
    bgEnd: "#4c0519",
    fg: "#fff1f2",
    accent: "#fb7185",
    rim: "#fda4af",
    swatch: "linear-gradient(135deg, #f43f5e, #4c0519)",
  },
  {
    id: "violet",
    bgStart: "#6d28d9",
    bgEnd: "#2e1065",
    fg: "#f5f3ff",
    accent: "#c084fc",
    rim: "#d8b4fe",
    swatch: "linear-gradient(135deg, #8b5cf6, #2e1065)",
  },
  {
    id: "sunset",
    bgStart: "#ea580c",
    bgEnd: "#881337",
    fg: "#fff7ed",
    accent: "#fdba74",
    rim: "#fed7aa",
    swatch: "linear-gradient(135deg, #f97316, #9f1239)",
  },
  {
    id: "ocean",
    bgStart: "#1d4ed8",
    bgEnd: "#0f766e",
    fg: "#eff6ff",
    accent: "#38bdf8",
    rim: "#7dd3fc",
    swatch: "linear-gradient(135deg, #2563eb, #0f766e)",
  },
  {
    id: "mint",
    bgStart: "#0f766e",
    bgEnd: "#14532d",
    fg: "#f0fdfa",
    accent: "#4ade80",
    rim: "#86efac",
    swatch: "linear-gradient(135deg, #14b8a6, #15803d)",
  },
  {
    id: "white",
    bgStart: "#27272a",
    bgEnd: "#09090b",
    fg: "#ffffff",
    accent: "#d4d4d8",
    rim: "#ffffff",
    swatch: "linear-gradient(135deg, #3f3f46, #09090b)",
  },
  {
    id: "mono",
    bgStart: "#f4f4f5",
    bgEnd: "#d4d4d8",
    fg: "#18181b",
    accent: "#52525b",
    rim: "#18181b",
    swatch: "linear-gradient(135deg, #ffffff, #a1a1aa)",
  },
] as const;

const PALETTE_BY_ID = new Map(SVG_ICON_PALETTES.map((palette) => [palette.id, palette]));

const COLOR_KEYWORD_TO_PALETTE: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly paletteId: Exclude<SvgIconPaletteId, "auto">;
}> = [
  { pattern: /\b(white|obsidian|noir|minimal|clean|slate|black)\b/i, paletteId: "white" },
  { pattern: /\b(light|silver|paper|chalk|mono|monochrome|gray|grey)\b/i, paletteId: "mono" },
  { pattern: /\b(sunset|coral|flame|fire|peach|warm)\b/i, paletteId: "sunset" },
  { pattern: /\b(ocean|sea|aqua|marine|wave|water)\b/i, paletteId: "ocean" },
  { pattern: /\b(mint|lime|forest|leaf|eco|plant|garden)\b/i, paletteId: "mint" },
  { pattern: /\b(indigo|cobalt|navy)\b/i, paletteId: "indigo" },
  { pattern: /\b(cyan|teal|sky|ice|frost|neon)\b/i, paletteId: "cyan" },
  { pattern: /\b(green|emerald|jade|matrix)\b/i, paletteId: "emerald" },
  { pattern: /\b(amber|gold|yellow|orange|sun|solar|honey|coffee)\b/i, paletteId: "amber" },
  { pattern: /\b(red|rose|crimson|ruby|pink|magenta|heart)\b/i, paletteId: "rose" },
  { pattern: /\b(purple|violet|lavender|amethyst|grape|magic)\b/i, paletteId: "violet" },
  { pattern: /\b(blue|azure)\b/i, paletteId: "ocean" },
];

interface MotifDefinition {
  readonly id: string;
  readonly keywords: ReadonlyArray<string>;
  readonly render: (palette: SvgIconPalette) => string;
}

const MOTIFS: ReadonlyArray<MotifDefinition> = [
  {
    id: "circle",
    keywords: ["circle", "ring", "whitecircle", "orb", "halo", "portal", "zero", "dot", "sphere"],
    render: (p) =>
      `<circle cx="32" cy="32" r="17" fill="none" stroke="${p.fg}" stroke-width="5.5"/><circle cx="32" cy="32" r="6" fill="${p.accent}" opacity="0.9"/>`,
  },
  {
    id: "target",
    keywords: ["target", "action", "center", "hub", "focus", "radar", "goal", "aim"],
    render: (p) =>
      `<circle cx="32" cy="32" r="18" fill="none" stroke="${p.accent}" stroke-width="3.5" opacity="0.75"/><circle cx="32" cy="32" r="11" fill="none" stroke="${p.fg}" stroke-width="3.5"/><circle cx="32" cy="32" r="4.5" fill="${p.fg}"/>`,
  },
  {
    id: "rocket",
    keywords: ["rocket", "launch", "ship", "space", "fast", "boost", "deploy", "astro", "fly"],
    render: (p) =>
      `<path d="M32 12c7 5 11 13 11 22l-6 5H27l-6-5c0-9 4-17 11-22Z" fill="${p.fg}"/><circle cx="32" cy="27" r="4" fill="${p.bgEnd}"/><path d="M21 31l-5 6 5 2v-8Zm22 0l5 6-5 2v-8Z" fill="${p.accent}"/><path d="M28 42l4 9 4-9h-8Z" fill="${p.accent}"/>`,
  },
  {
    id: "terminal",
    keywords: ["terminal", "cli", "shell", "cmd", "bash", "zsh", "console", "prompt", "tty"],
    render: (p) =>
      `<path d="M18 22l12 10-12 10" fill="none" stroke="${p.fg}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><line x1="33" y1="42" x2="47" y2="42" stroke="${p.accent}" stroke-width="5" stroke-linecap="round"/>`,
  },
  {
    id: "code",
    keywords: ["code", "dev", "sdk", "api", "repo", "git", "web", "app", "ts", "js", "script"],
    render: (p) =>
      `<path d="M24 22l-10 10 10 10M40 22l10 10-10 10" fill="none" stroke="${p.fg}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="35" y1="18" x2="29" y2="46" stroke="${p.accent}" stroke-width="4" stroke-linecap="round"/>`,
  },
  {
    id: "spark",
    keywords: ["spark", "ai", "agent", "llm", "bot", "magic", "smart", "star", "nova", "gemini"],
    render: (p) =>
      `<path d="M32 11c2.5 12 9 18.5 21 21-12 2.5-18.5 9-21 21-2.5-12-9-18.5-21-21 12-2.5 18.5-9 21-21Z" fill="${p.fg}"/><circle cx="48" cy="17" r="3.5" fill="${p.accent}"/>`,
  },
  {
    id: "brain",
    keywords: ["brain", "neural", "study", "learn", "mind", "memory", "think", "intel", "graph"],
    render: (p) =>
      `<g stroke="${p.accent}" stroke-width="3" stroke-linecap="round"><line x1="20" y1="22" x2="32" y2="16"/><line x1="44" y1="22" x2="32" y2="16"/><line x1="20" y1="22" x2="32" y2="32"/><line x1="44" y1="22" x2="32" y2="32"/><line x1="20" y1="42" x2="32" y2="32"/><line x1="44" y1="42" x2="32" y2="32"/><line x1="20" y1="42" x2="32" y2="48"/><line x1="44" y1="42" x2="32" y2="48"/></g><circle cx="32" cy="16" r="4.5" fill="${p.fg}"/><circle cx="20" cy="22" r="4" fill="${p.fg}"/><circle cx="44" cy="22" r="4" fill="${p.fg}"/><circle cx="32" cy="32" r="5" fill="${p.accent}"/><circle cx="20" cy="42" r="4" fill="${p.fg}"/><circle cx="44" cy="42" r="4" fill="${p.fg}"/><circle cx="32" cy="48" r="4.5" fill="${p.fg}"/>`,
  },
  {
    id: "database",
    keywords: ["database", "db", "sql", "postgres", "sqlite", "data", "store", "cache", "redis"],
    render: (p) =>
      `<ellipse cx="32" cy="19" rx="16" ry="6" fill="${p.fg}"/><path d="M16 19v10c0 3.3 7.2 6 16 6s16-2.7 16-6V19" fill="none" stroke="${p.fg}" stroke-width="4"/><path d="M16 29v13c0 3.3 7.2 6 16 6s16-2.7 16-6V29" fill="none" stroke="${p.accent}" stroke-width="4"/>`,
  },
  {
    id: "cloud",
    keywords: ["cloud", "sync", "server", "host", "infra", "aws", "worker", "edge", "remote"],
    render: (p) =>
      `<path d="M22 45h22a10 10 0 0 0 2-19.8A13 13 0 0 0 21 22a9.5 9.5 0 0 0 1 23Z" fill="${p.fg}"/><circle cx="25" cy="36" r="3.5" fill="${p.accent}"/>`,
  },
  {
    id: "shield",
    keywords: ["shield", "auth", "security", "sec", "guard", "safe", "trust", "protect", "policy"],
    render: (p) =>
      `<path d="M32 13l16 6v12c0 10-7 17-16 21-9-4-16-11-16-21V19l16-6Z" fill="${p.fg}"/><path d="M32 18v29c6.5-3 11-8.5 11-16V22l-11-4Z" fill="${p.accent}" opacity="0.45"/>`,
  },
  {
    id: "lock",
    keywords: ["lock", "key", "secret", "vault", "crypto", "pass", "token", "encrypt"],
    render: (p) =>
      `<path d="M23 29v-5a9 9 0 0 1 18 0v5" fill="none" stroke="${p.accent}" stroke-width="4.5" stroke-linecap="round"/><rect x="17" y="28" width="30" height="21" rx="6" fill="${p.fg}"/><circle cx="32" cy="38.5" r="3.5" fill="${p.bgEnd}"/>`,
  },
  {
    id: "bolt",
    keywords: ["bolt", "zap", "flash", "lightning", "power", "energy", "vite", "turbo", "speed"],
    render: (p) =>
      `<polygon points="36,11 18,35 31,35 28,53 46,29 33,29" fill="${p.fg}"/><polygon points="36,11 33,29 46,29" fill="${p.accent}" opacity="0.7"/>`,
  },
  {
    id: "flame",
    keywords: ["flame", "fire", "hot", "burn", "blaze", "ember", "ignite", "gleam"],
    render: (p) =>
      `<path d="M33 12c5 8 13 13 13 24a14 14 0 1 1-28 0c0-6 3-11 7-15 0 4 2 6 4 7 0-6 1-11 4-16Z" fill="${p.fg}"/><path d="M32 30c3 4 6 6.5 6 11a6 6 0 1 1-12 0c0-4 2.5-7 6-11Z" fill="${p.accent}"/>`,
  },
  {
    id: "leaf",
    keywords: ["leaf", "tree", "eco", "grove", "plant", "garden", "nature", "seed", "bloom"],
    render: (p) =>
      `<path d="M47 16C31 16 19 25 18 42c16 0 29-10 29-26Z" fill="${p.fg}"/><path d="M17 47c6-7 14-14 23-20" fill="none" stroke="${p.bgEnd}" stroke-width="3.5" stroke-linecap="round"/><circle cx="20" cy="45" r="3" fill="${p.accent}"/>`,
  },
  {
    id: "globe",
    keywords: ["globe", "world", "earth", "net", "site", "browser", "domain", "dns", "map"],
    render: (p) =>
      `<circle cx="32" cy="32" r="18" fill="none" stroke="${p.fg}" stroke-width="4"/><ellipse cx="32" cy="32" rx="8.5" ry="18" fill="none" stroke="${p.accent}" stroke-width="3.5"/><line x1="15" y1="32" x2="49" y2="32" stroke="${p.fg}" stroke-width="3.5"/>`,
  },
  {
    id: "cube",
    keywords: ["cube", "box", "package", "pkg", "block", "docker", "container", "build", "3d"],
    render: (p) =>
      `<polygon points="32,12 49,22 32,32 15,22" fill="${p.fg}"/><polygon points="15,22 32,32 32,51 15,41" fill="${p.accent}" opacity="0.9"/><polygon points="49,22 32,32 32,51 49,41" fill="${p.fg}" opacity="0.65"/>`,
  },
  {
    id: "layers",
    keywords: ["layers", "stack", "ui", "design", "kit", "theme", "canvas", "studio", "component"],
    render: (p) =>
      `<polygon points="32,14 49,23 32,32 15,23" fill="${p.fg}"/><path d="M16 32l16 9 16-9" fill="none" stroke="${p.accent}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 41l16 9 16-9" fill="none" stroke="${p.fg}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"/>`,
  },
  {
    id: "compass",
    keywords: ["compass", "nav", "explore", "route", "path", "guide", "way", "pilot"],
    render: (p) =>
      `<circle cx="32" cy="32" r="18" fill="none" stroke="${p.accent}" stroke-width="3.5"/><polygon points="40,22 35,35 24,42 29,29" fill="${p.fg}"/><circle cx="32" cy="32" r="2.5" fill="${p.bgEnd}"/>`,
  },
  {
    id: "eye",
    keywords: ["eye", "vision", "watch", "preview", "lens", "view", "monitor", "observe"],
    render: (p) =>
      `<path d="M12 32c5-9 12-13 20-13s15 4 20 13c-5 9-12 13-20 13s-15-4-20-13Z" fill="none" stroke="${p.fg}" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="32" r="7" fill="${p.accent}"/><circle cx="32" cy="32" r="3" fill="${p.bgEnd}"/>`,
  },
  {
    id: "wave",
    keywords: ["wave", "audio", "sound", "voice", "speech", "pulse", "signal", "radio", "podcast"],
    render: (p) =>
      `<g stroke-linecap="round" stroke-width="5"><line x1="16" y1="27" x2="16" y2="37" stroke="${p.accent}"/><line x1="24" y1="19" x2="24" y2="45" stroke="${p.fg}"/><line x1="32" y1="14" x2="32" y2="50" stroke="${p.fg}"/><line x1="40" y1="21" x2="40" y2="43" stroke="${p.accent}"/><line x1="48" y1="27" x2="48" y2="37" stroke="${p.fg}"/></g>`,
  },
  {
    id: "book",
    keywords: ["book", "docs", "doc", "wiki", "notes", "note", "read", "paper", "library"],
    render: (p) =>
      `<path d="M15 20c6-2 12-1 17 3 5-4 11-5 17-3v25c-6-2-12-1-17 3-5-4-11-5-17-3V20Z" fill="${p.fg}"/><line x1="32" y1="23" x2="32" y2="47" stroke="${p.bgEnd}" stroke-width="3.5"/>`,
  },
  {
    id: "chat",
    keywords: ["chat", "message", "msg", "mail", "inbox", "talk", "slack", "discord", "social"],
    render: (p) =>
      `<path d="M15 22a7 7 0 0 1 7-7h20a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7H29l-9 7v-7h-2a3 3 0 0 1-3-3V22Z" fill="${p.fg}"/><circle cx="25" cy="29" r="3" fill="${p.bgEnd}"/><circle cx="32" cy="29" r="3" fill="${p.accent}"/><circle cx="39" cy="29" r="3" fill="${p.bgEnd}"/>`,
  },
  {
    id: "chart",
    keywords: ["chart", "analytics", "metrics", "finance", "trade", "stats", "growth", "dash"],
    render: (p) =>
      `<rect x="15" y="34" width="8" height="15" rx="2.5" fill="${p.accent}"/><rect x="28" y="25" width="8" height="24" rx="2.5" fill="${p.fg}"/><rect x="41" y="15" width="8" height="34" rx="2.5" fill="${p.fg}"/>`,
  },
  {
    id: "diamond",
    keywords: ["diamond", "gem", "prism", "crystal", "ruby", "jewel", "lux", "shard"],
    render: (p) =>
      `<polygon points="32,12 50,32 32,52 14,32" fill="${p.fg}"/><polygon points="32,12 50,32 32,32" fill="${p.accent}" opacity="0.6"/><polygon points="14,32 32,32 32,52" fill="${p.bgEnd}" opacity="0.22"/>`,
  },
  {
    id: "hex",
    keywords: ["hex", "hexagon", "mesh", "grid", "hive", "cluster", "node", "chain"],
    render: (p) =>
      `<polygon points="32,13 48,22.5 48,41.5 32,51 16,41.5 16,22.5" fill="none" stroke="${p.fg}" stroke-width="4.5" stroke-linejoin="round"/><polygon points="32,22 40.5,27 40.5,37 32,42 23.5,37 23.5,27" fill="${p.accent}"/>`,
  },
  {
    id: "coffee",
    keywords: ["coffee", "cafe", "tea", "brew", "espresso", "cup", "mug"],
    render: (p) =>
      `<path d="M17 26h24v12a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10V26Z" fill="${p.fg}"/><path d="M41 29h4a5 5 0 0 1 0 10h-4" fill="none" stroke="${p.accent}" stroke-width="4"/><path d="M24 20c0-3 2-4 2-6M32 20c0-3 2-4 2-6" fill="none" stroke="${p.accent}" stroke-width="3.5" stroke-linecap="round"/>`,
  },
  {
    id: "moon",
    keywords: ["moon", "night", "lunar", "eclipse", "dark", "sleep", "dream"],
    render: (p) =>
      `<path d="M41 16a17 17 0 1 0 7 28 14 14 0 0 1-7-28Z" fill="${p.fg}"/><circle cx="43" cy="21" r="3" fill="${p.accent}"/>`,
  },
  {
    id: "sun",
    keywords: ["sun", "solar", "day", "bright", "dawn", "ray", "morning"],
    render: (p) =>
      `<circle cx="32" cy="32" r="10" fill="${p.fg}"/><g stroke="${p.accent}" stroke-width="4" stroke-linecap="round"><line x1="32" y1="12" x2="32" y2="16"/><line x1="32" y1="48" x2="32" y2="52"/><line x1="12" y1="32" x2="16" y2="32"/><line x1="48" y1="32" x2="52" y2="32"/><line x1="18" y1="18" x2="21" y2="21"/><line x1="43" y1="43" x2="46" y2="46"/><line x1="46" y1="18" x2="43" y2="21"/><line x1="21" y1="43" x2="18" y2="46"/></g>`,
  },
  {
    id: "owl",
    keywords: ["owl", "cat", "fox", "pet", "animal", "bird", "claw", "paw", "bear", "wolf"],
    render: (p) =>
      `<path d="M18 18l8 6h12l8-6v19c0 8-6 14-14 14s-14-6-14-14V18Z" fill="${p.fg}"/><circle cx="26" cy="33" r="4" fill="${p.bgEnd}"/><circle cx="38" cy="33" r="4" fill="${p.bgEnd}"/><polygon points="32,37 28,42 36,42" fill="${p.accent}"/>`,
  },
  {
    id: "heart",
    keywords: ["heart", "love", "health", "care", "pulse", "fit", "life"],
    render: (p) =>
      `<path d="M32 49C22 42 15 35 15 26a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 9-7 16-17 23Z" fill="${p.fg}"/>`,
  },
  {
    id: "crown",
    keywords: ["crown", "king", "queen", "pro", "prime", "royal", "vip", "rank"],
    render: (p) =>
      `<path d="M14 44l4-20 14 10 14-10 4 20H14Z" fill="${p.fg}"/><circle cx="18" cy="21" r="3" fill="${p.accent}"/><circle cx="32" cy="18" r="3.5" fill="${p.accent}"/><circle cx="46" cy="21" r="3" fill="${p.accent}"/>`,
  },
  {
    id: "gear",
    keywords: ["gear", "cog", "tool", "tools", "ops", "engine", "config", "system", "mech"],
    render: (p) =>
      `<circle cx="32" cy="32" r="11" fill="none" stroke="${p.fg}" stroke-width="6"/><g stroke="${p.accent}" stroke-width="5" stroke-linecap="round"><line x1="32" y1="12" x2="32" y2="17"/><line x1="32" y1="47" x2="32" y2="52"/><line x1="12" y1="32" x2="17" y2="32"/><line x1="47" y1="32" x2="52" y2="32"/><line x1="18" y1="18" x2="21.5" y2="21.5"/><line x1="42.5" y1="42.5" x2="46" y2="46"/><line x1="46" y1="18" x2="42.5" y2="21.5"/><line x1="21.5" y1="42.5" x2="18" y2="46"/></g>`,
  },
  {
    id: "check",
    keywords: ["check", "verify", "test", "qa", "done", "task", "todo", "ok", "pass"],
    render: (p) =>
      `<circle cx="32" cy="32" r="18" fill="none" stroke="${p.accent}" stroke-width="3.5" opacity="0.8"/><path d="M22 33l7 7 14-15" fill="none" stroke="${p.fg}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
];

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function escapeXmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function tokenizePrompt(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^a-z0-9]+/u)
    .filter((token) => token.length > 0);
}

export function matchMotifForText(text: string): MotifDefinition | null {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return null;
  const tokens = new Set(tokenizePrompt(normalized));
  for (const motif of MOTIFS) {
    for (const keyword of motif.keywords) {
      if (tokens.has(keyword) || (keyword.length >= 4 && normalized.includes(keyword))) {
        return motif;
      }
    }
  }
  return null;
}

export function resolveSvgPalette(
  paletteId: SvgIconPaletteId,
  seedText: string,
  promptText: string,
): SvgIconPalette {
  if (paletteId !== "auto") {
    return PALETTE_BY_ID.get(paletteId) ?? SVG_ICON_PALETTES[0]!;
  }
  const combined = `${promptText} ${seedText}`.trim();
  for (const rule of COLOR_KEYWORD_TO_PALETTE) {
    if (rule.pattern.test(combined)) {
      const matched = PALETTE_BY_ID.get(rule.paletteId);
      if (matched) return matched;
    }
  }
  const index = fnv1aHash(seedText || "project") % (SVG_ICON_PALETTES.length - 1);
  return SVG_ICON_PALETTES[index] ?? SVG_ICON_PALETTES[0]!;
}

function wrapBadgeSvg(palette: SvgIconPalette, innerMarkup: string, angleVariant: number): string {
  const angles: ReadonlyArray<readonly [string, string, string, string]> = [
    ["0%", "0%", "100%", "100%"],
    ["100%", "0%", "0%", "100%"],
    ["0%", "100%", "100%", "0%"],
    ["50%", "0%", "50%", "100%"],
  ];
  const [x1, y1, x2, y2] = angles[angleVariant % angles.length]!;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">`,
    `<defs>`,
    `<linearGradient id="bg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">`,
    `<stop offset="0%" stop-color="${palette.bgStart}"/>`,
    `<stop offset="100%" stop-color="${palette.bgEnd}"/>`,
    `</linearGradient>`,
    `</defs>`,
    `<rect x="2" y="2" width="60" height="60" rx="15" fill="url(#bg)"/>`,
    `<rect x="3" y="3" width="58" height="58" rx="14" fill="none" stroke="${palette.rim}" stroke-opacity="0.22" stroke-width="2"/>`,
    innerMarkup,
    `</svg>`,
  ].join("");
}

function renderGeometricComposition(palette: SvgIconPalette, hash: number): string {
  const variant = hash % 6;
  switch (variant) {
    case 0:
      // Overlapping Bauhaus twin discs + inner cutout
      return `<circle cx="25" cy="32" r="14" fill="${palette.fg}"/><circle cx="39" cy="32" r="14" fill="${palette.accent}" opacity="0.82"/><circle cx="32" cy="32" r="6" fill="${palette.bgEnd}"/>`;
    case 1:
      // Split semicircle + floating orb
      return `<path d="M16 44a16 16 0 0 1 32 0Z" fill="${palette.fg}"/><circle cx="32" cy="22" r="7.5" fill="${palette.accent}"/>`;
    case 2:
      // Stepped diagonal ribbons
      return `<rect x="14" y="16" width="22" height="10" rx="5" fill="${palette.fg}"/><rect x="21" y="27" width="22" height="10" rx="5" fill="${palette.accent}"/><rect x="28" y="38" width="22" height="10" rx="5" fill="${palette.fg}"/>`;
    case 3:
      // Quarter-tile Bauhaus quad
      return `<path d="M15 31a16 16 0 0 1 16-16v16Z" fill="${palette.fg}"/><circle cx="41" cy="23" r="8" fill="${palette.accent}"/><rect x="15" y="35" width="16" height="14" rx="4" fill="${palette.accent}" opacity="0.85"/><path d="M35 35h14a14 14 0 0 1-14 14Z" fill="${palette.fg}"/>`;
    case 4:
      // Rotated prism & nested diamond
      return `<polygon points="32,12 51,32 32,52 13,32" fill="${palette.accent}" opacity="0.45"/><polygon points="32,17 46,32 32,47 18,32" fill="${palette.fg}"/><circle cx="32" cy="32" r="5.5" fill="${palette.bgEnd}"/>`;
    default:
      // Concentric arch portal
      return `<path d="M16 48V32a16 16 0 0 1 32 0v16" fill="none" stroke="${palette.fg}" stroke-width="6" stroke-linecap="round"/><path d="M24 48V33a8 8 0 0 1 16 0v15" fill="none" stroke="${palette.accent}" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="34" r="3.5" fill="${palette.fg}"/>`;
  }
}

function renderOrbitComposition(palette: SvgIconPalette, hash: number): string {
  const variant = hash % 4;
  switch (variant) {
    case 0:
      return `<ellipse cx="32" cy="32" rx="20" ry="9" transform="rotate(-30 32 32)" fill="none" stroke="${palette.accent}" stroke-width="3.5"/><ellipse cx="32" cy="32" rx="20" ry="9" transform="rotate(30 32 32)" fill="none" stroke="${palette.fg}" stroke-width="3.5" opacity="0.85"/><circle cx="32" cy="32" r="6" fill="${palette.fg}"/>`;
    case 1:
      return `<circle cx="32" cy="32" r="17" fill="none" stroke="${palette.fg}" stroke-width="3.5" stroke-dasharray="68 20"/><circle cx="32" cy="32" r="7" fill="${palette.fg}"/><circle cx="46" cy="21" r="4.5" fill="${palette.accent}"/>`;
    case 2:
      return `<circle cx="32" cy="32" r="19" fill="none" stroke="${palette.accent}" stroke-width="3" opacity="0.6"/><circle cx="32" cy="32" r="11" fill="none" stroke="${palette.fg}" stroke-width="3.5"/><circle cx="32" cy="13" r="4" fill="${palette.fg}"/><circle cx="43" cy="32" r="3.5" fill="${palette.accent}"/>`;
    default:
      return `<path d="M16 42C20 22 44 22 48 42" fill="none" stroke="${palette.accent}" stroke-width="4" stroke-linecap="round"/><path d="M16 22C20 42 44 42 48 22" fill="none" stroke="${palette.fg}" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="32" r="5" fill="${palette.fg}"/>`;
  }
}

function renderPixelIdenticon(palette: SvgIconPalette, hash: number): string {
  // Symmetric 5x5 grid: 3 left/center columns x 5 rows = 15 bits.
  const cell = 7;
  const gap = 1.5;
  const gridSize = 5 * cell + 4 * gap;
  const offset = (64 - gridSize) / 2;
  const rects: string[] = [];
  let filled = 0;

  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const bitIndex = row * 3 + col;
      const on = (((hash >>> bitIndex) ^ (hash >>> (bitIndex + 11))) & 1) === 1;
      if (!on) continue;
      filled += 1;
      const fill = (row + col) % 2 === 0 ? palette.fg : palette.accent;
      const y = (offset + row * (cell + gap)).toFixed(1);
      const xLeft = (offset + col * (cell + gap)).toFixed(1);
      rects.push(
        `<rect x="${xLeft}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${fill}"/>`,
      );
      if (col < 2) {
        const mirrorCol = 4 - col;
        const xRight = (offset + mirrorCol * (cell + gap)).toFixed(1);
        rects.push(
          `<rect x="${xRight}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${fill}"/>`,
        );
      }
    }
  }

  // Guarantee non-empty grid on pathological hash collisions.
  if (filled < 3) {
    rects.push(
      `<rect x="28.5" y="20" width="7" height="7" rx="2" fill="${palette.fg}"/>`,
      `<rect x="20" y="28.5" width="7" height="7" rx="2" fill="${palette.accent}"/>`,
      `<rect x="28.5" y="28.5" width="7" height="7" rx="2" fill="${palette.fg}"/>`,
      `<rect x="37" y="28.5" width="7" height="7" rx="2" fill="${palette.accent}"/>`,
      `<rect x="28.5" y="37" width="7" height="7" rx="2" fill="${palette.fg}"/>`,
    );
  }
  return rects.join("");
}

function renderMonogramComposition(
  palette: SvgIconPalette,
  projectName: string,
  prompt: string,
  hash: number,
): string {
  const source =
    prompt.trim().length > 0 && prompt.trim().length <= 3 ? prompt.trim() : projectName;
  const letters = deriveProjectIdentity(source || "P").monogram;
  const fontSize = letters.length === 1 ? 30 : 23;
  const accentCorner =
    hash % 2 === 0
      ? `<circle cx="49" cy="15" r="4.5" fill="${palette.accent}"/>`
      : `<rect x="14" y="47" width="36" height="4" rx="2" fill="${palette.accent}" opacity="0.85"/>`;
  return `${accentCorner}<text x="32" y="${letters.length === 1 ? 42 : 40}" text-anchor="middle" fill="${palette.fg}" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="-0.5">${escapeXmlText(letters)}</text>`;
}

export interface GenerateProjectSvgOptions {
  readonly projectName: string;
  readonly prompt?: string;
  readonly style?: SvgIconStyle;
  readonly palette?: SvgIconPaletteId;
  readonly seed?: number;
}

export interface GeneratedProjectSvg {
  readonly svg: string;
  readonly resolvedStyle: Exclude<SvgIconStyle, "auto">;
  readonly paletteId: Exclude<SvgIconPaletteId, "auto">;
  readonly matchedMotifId: string | null;
}

export function generateProjectSvgIcon(options: GenerateProjectSvgOptions): GeneratedProjectSvg {
  const projectName = options.projectName.trim() || "Project";
  const prompt = options.prompt?.trim() ?? "";
  const style = options.style ?? "auto";
  const seed = options.seed ?? 0;
  const paletteSelection = options.palette ?? "auto";

  const seedInput = `${projectName.toLowerCase()}::${prompt.toLowerCase()}::${seed}`;
  const hash = fnv1aHash(seedInput);
  const palette = resolveSvgPalette(
    paletteSelection,
    seed === 0 ? projectName : `${projectName}#${seed}`,
    prompt,
  );
  const matchedPromptMotif = matchMotifForText(prompt);
  const matchedProjectMotif = matchedPromptMotif ?? matchMotifForText(projectName);

  let resolvedStyle: Exclude<SvgIconStyle, "auto">;
  if (style === "auto") {
    if (matchedPromptMotif) {
      resolvedStyle = "emblem";
    } else if (matchedProjectMotif && seed % 3 === 0) {
      resolvedStyle = "emblem";
    } else {
      const autoStyles: ReadonlyArray<Exclude<SvgIconStyle, "auto">> = [
        "geometric",
        "orbit",
        "pixel",
        "emblem",
      ];
      resolvedStyle = autoStyles[hash % autoStyles.length]!;
    }
  } else {
    resolvedStyle = style;
  }

  let inner: string;
  let matchedMotifId: string | null = null;
  if (resolvedStyle === "emblem") {
    const motif =
      matchedPromptMotif ??
      (seed === 0 && matchedProjectMotif ? matchedProjectMotif : MOTIFS[hash % MOTIFS.length]!);
    matchedMotifId = motif.id;
    inner = motif.render(palette);
  } else if (resolvedStyle === "geometric") {
    inner = renderGeometricComposition(palette, hash);
  } else if (resolvedStyle === "orbit") {
    inner = renderOrbitComposition(palette, hash);
  } else if (resolvedStyle === "pixel") {
    inner = renderPixelIdenticon(palette, hash);
  } else {
    inner = renderMonogramComposition(palette, projectName, prompt, hash);
  }

  return {
    svg: wrapBadgeSvg(palette, inner, hash),
    resolvedStyle,
    paletteId: palette.id,
    matchedMotifId,
  };
}

export function generateSvgIconVariations(
  options: GenerateProjectSvgOptions,
  count = 4,
): ReadonlyArray<GeneratedProjectSvg & { readonly seed: number }> {
  const baseSeed = options.seed ?? 0;
  const results: Array<GeneratedProjectSvg & { readonly seed: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const seed = baseSeed + i;
    results.push({
      ...generateProjectSvgIcon({ ...options, seed }),
      seed,
    });
  }
  return results;
}

const MAX_SVG_BYTES = 24_000;
const FORBIDDEN_TAG_RE =
  /<\s*(script|foreignObject|iframe|object|embed|image|a|audio|video|animate|animateTransform|set|handler|listener)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|foreignObject|iframe|object|embed|image|a|audio|video|animate|animateTransform|set|handler|listener)\b[^>]*\/?>/gi;
const EVENT_ATTR_RE = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const EXTERNAL_HREF_ATTR_RE =
  /\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*'|(?!(?:"|')?#)[^\s>]+)/gi;
const EXTERNAL_SRC_ATTR_RE = /\s+(?:src|srcset)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const EXTERNAL_URL_FUNC_RE = /url\(\s*(?:"(?!#)|'(?!#)|(?!#))[^)]*\)/gi;

export function extractSvgMarkup(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /<svg\b[\s\S]*?<\/svg>/i.exec(trimmed);
  return match ? match[0].trim() : null;
}

let svgPurifier: ReturnType<typeof DOMPurify> | null = null;

function sanitizeSvgStructurally(rawSvg: string): string {
  return rawSvg
    .replace(FORBIDDEN_TAG_RE, "")
    .replace(EVENT_ATTR_RE, "")
    .replace(EXTERNAL_HREF_ATTR_RE, "")
    .replace(EXTERNAL_SRC_ATTR_RE, "")
    .replace(EXTERNAL_URL_FUNC_RE, "none")
    .trim();
}

/**
 * Extracts and strictly sanitizes an `<svg>...</svg>` document for safe standalone image rendering.
 * Returns `null` when the input does not contain a valid, non-empty SVG element or exceeds the size limit.
 */
export function sanitizeProjectSvg(raw: string): string | null {
  const extracted = extractSvgMarkup(raw);
  if (!extracted || extracted.length > MAX_SVG_BYTES) return null;

  let cleaned = sanitizeSvgStructurally(extracted);
  if (typeof window !== "undefined") {
    svgPurifier ??= DOMPurify(window);
    cleaned = svgPurifier.sanitize(cleaned, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        "script",
        "foreignObject",
        "iframe",
        "object",
        "embed",
        "image",
        "a",
        "style",
        "use",
        "animate",
        "animateTransform",
        "set",
      ],
      FORBID_ATTR: ["href", "xlink:href", "src", "srcset"],
    });
    cleaned = sanitizeSvgStructurally(cleaned);
  }

  const normalized = extractSvgMarkup(cleaned);
  if (!normalized || normalized.length > MAX_SVG_BYTES) return null;

  // Ensure standalone SVG XML namespace and a viewBox so `<img>` renders predictably at all sizes.
  let result = normalized;
  if (!/\bxmlns\s*=/i.test(result)) {
    result = result.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/\bviewBox\s*=/i.test(result)) {
    result = result.replace(/^<svg\b/i, '<svg viewBox="0 0 64 64"');
  }
  return result;
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildAiSvgIconPrompt(input: {
  readonly projectName: string;
  readonly prompt: string;
  readonly paletteId: SvgIconPaletteId;
}): string {
  const paletteHint =
    input.paletteId === "auto"
      ? "Choose a cohesive, high-contrast color palette suitable for both dark and light sidebars."
      : `Use a ${input.paletteId} color palette.`;
  const concept = input.prompt.trim()
    ? `Icon concept requested by the user: "${input.prompt.trim()}".`
    : `Design a memorable, clean symbolic icon representing the software project "${input.projectName}".`;

  return [
    `Create a crisp, minimal app icon SVG for the project "${input.projectName}".`,
    concept,
    paletteHint,
    "Rules:",
    "- Do NOT call any tools, do NOT read or edit any files, and do NOT write any explanation or markdown prose.",
    '- Output ONLY one valid `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">...</svg>` element.',
    '- Keep shapes bold, simple, and immediately legible at 16x16px (rounded square badge rx="15" with clean vector geometry or subtle linearGradient).',
    "- Only use basic SVG elements (`rect`, `circle`, `ellipse`, `path`, `polygon`, `polyline`, `line`, `g`, `defs`, `linearGradient`, `radialGradient`, `stop`).",
    "- Never include `<script>`, `<style>`, `<image>`, `<foreignObject>`, `<use>`, or external URLs.",
  ].join("\n");
}
