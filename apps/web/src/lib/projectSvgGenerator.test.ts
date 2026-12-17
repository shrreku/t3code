import { describe, expect, it } from "vite-plus/test";
import {
  buildAiSvgIconPrompt,
  extractSvgMarkup,
  generateProjectSvgIcon,
  generateSvgIconVariations,
  matchMotifForText,
  sanitizeProjectSvg,
  svgToDataUrl,
} from "./projectSvgGenerator";

describe("projectSvgGenerator", () => {
  it("generates deterministic SVG icons from project name and seed", () => {
    const first = generateProjectSvgIcon({ projectName: "t3code", seed: 0 });
    const second = generateProjectSvgIcon({ projectName: "t3code", seed: 0 });
    const differentSeed = generateProjectSvgIcon({ projectName: "t3code", seed: 1 });

    expect(first.svg).toBe(second.svg);
    expect(first.svg).not.toBe(differentSeed.svg);
    expect(
      first.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'),
    ).toBe(true);
    expect(first.svg.endsWith("</svg>")).toBe(true);
  });

  it("matches motifs and color palettes from prompts", () => {
    const whiteCircle = generateProjectSvgIcon({
      projectName: "whitecircle",
      prompt: "white circle minimal",
      style: "auto",
      palette: "auto",
    });

    expect(whiteCircle.resolvedStyle).toBe("emblem");
    expect(whiteCircle.matchedMotifId).toBe("circle");
    expect(whiteCircle.paletteId).toBe("white");

    const rocket = generateProjectSvgIcon({
      projectName: "my-service",
      prompt: "emerald rocket ship",
      style: "auto",
      palette: "auto",
    });
    expect(rocket.matchedMotifId).toBe("rocket");
    expect(rocket.paletteId).toBe("emerald");
  });

  it("supports every explicit generator style cleanly", () => {
    for (const style of ["emblem", "geometric", "orbit", "pixel", "monogram"] as const) {
      const result = generateProjectSvgIcon({
        projectName: "study-agent",
        style,
        palette: "indigo",
        seed: 2,
      });
      expect(result.resolvedStyle).toBe(style);
      expect(result.paletteId).toBe("indigo");
      expect(sanitizeProjectSvg(result.svg)).not.toBeNull();
    }
  });

  it("produces 4 distinct variations", () => {
    const variations = generateSvgIconVariations({ projectName: "action-center" }, 4);
    expect(variations).toHaveLength(4);
    expect(new Set(variations.map((v) => v.svg)).size).toBe(4);
  });

  it("extracts and sanitizes SVG from fenced markdown and strips unsafe elements", () => {
    const raw = [
      "Here is your icon:",
      "```svg",
      '<svg viewBox="0 0 64 64" onclick="alert(1)"><script>evil()</script><rect width="64" height="64" rx="14" fill="url(#g)"/><image href="https://evil.example/x.png"/><a href="javascript:alert(1)"><circle cx="32" cy="32" r="16" fill="#fff"/></a><defs><linearGradient id="g"><stop offset="0%" stop-color="#111"/><stop offset="100%" stop-color="#333"/></linearGradient></defs></svg>',
      "```",
    ].join("\n");

    expect(extractSvgMarkup(raw)).toContain("<svg");
    const sanitized = sanitizeProjectSvg(raw);
    expect(sanitized).not.toBeNull();
    expect(sanitized).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(sanitized).toContain('fill="url(#g)"');
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("onclick");
    expect(sanitized).not.toContain("<image");
    expect(sanitized).not.toContain("javascript:");
  });

  it("encodes valid data URLs and builds concise AI icon prompts", () => {
    const icon = generateProjectSvgIcon({ projectName: "t3code" });
    const dataUrl = svgToDataUrl(icon.svg);
    expect(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(matchMotifForText("terminal cli")?.id).toBe("terminal");

    const prompt = buildAiSvgIconPrompt({
      projectName: "whitecircle",
      prompt: "luminous halo ring",
      paletteId: "white",
    });
    expect(prompt).toContain("whitecircle");
    expect(prompt).toContain("luminous halo ring");
    expect(prompt).toContain("Do NOT call any tools");
  });
});
