import { msg, T, useGT, useMessages, Var, type Msg } from "gt-react";
import {
  BotIcon,
  CheckIcon,
  Code2Icon,
  CopyIcon,
  DownloadIcon,
  FilePlus2Icon,
  ShuffleIcon,
  XIcon,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import {
  generateProjectSvgIcon,
  generateSvgIconVariations,
  sanitizeProjectSvg,
  SVG_ICON_PALETTES,
  type SvgIconPaletteId,
  type SvgIconStyle,
} from "../../lib/projectSvgGenerator";
import {
  resolveAiSvgModelLabel,
  useAiSvgIconGenerator,
  type AiSvgGenerationTarget,
} from "../../hooks/useAiSvgIconGenerator";
import { cn } from "~/lib/utils";
import { ProjectSvgGlyph } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export interface SvgGeneratorDraft {
  readonly prompt: string;
  readonly style: SvgIconStyle;
  readonly palette: SvgIconPaletteId;
  readonly seed: number;
  readonly customSvg: string | null;
  readonly source: "generated" | "ai" | "custom";
}

export function initialSvgGeneratorDraft(
  currentSvg: string | null | undefined,
  currentPrompt?: string,
  currentStyle?: SvgIconStyle,
): SvgGeneratorDraft {
  return {
    prompt: currentPrompt ?? "",
    style: currentStyle ?? "auto",
    palette: "auto",
    seed: 0,
    customSvg: currentSvg ?? null,
    source: currentSvg ? "custom" : "generated",
  };
}

export function resolveDraftSvg(draft: SvgGeneratorDraft, projectName: string): string | null {
  if (draft.customSvg !== null) {
    return sanitizeProjectSvg(draft.customSvg);
  }
  return generateProjectSvgIcon({
    projectName,
    prompt: draft.prompt,
    style: draft.style,
    palette: draft.palette,
    seed: draft.seed,
  }).svg;
}

const SVG_STYLE_OPTIONS: ReadonlyArray<{
  readonly value: SvgIconStyle;
  readonly label: string | Msg;
}> = [
  { value: "auto", label: msg({ context: "SVG icon generator style" })`Auto` },
  { value: "emblem", label: msg({ context: "SVG icon generator style" })`Emblem` },
  { value: "geometric", label: msg({ context: "SVG icon generator style" })`Geometric` },
  { value: "orbit", label: msg({ context: "SVG icon generator style" })`Orbit` },
  { value: "pixel", label: msg({ context: "SVG icon generator style" })`Pixel` },
  { value: "monogram", label: msg({ context: "SVG icon generator style" })`Initials` },
];

const SVG_PALETTE_LABELS: Record<Exclude<SvgIconPaletteId, "auto">, string | Msg> = {
  indigo: msg({ context: "SVG icon palette" })`Indigo`,
  cyan: msg({ context: "SVG icon palette" })`Cyan`,
  emerald: msg({ context: "SVG icon palette" })`Emerald`,
  amber: msg({ context: "SVG icon palette" })`Amber`,
  rose: msg({ context: "SVG icon palette" })`Rose`,
  violet: msg({ context: "SVG icon palette" })`Violet`,
  sunset: msg({ context: "SVG icon palette" })`Sunset`,
  ocean: msg({ context: "SVG icon palette" })`Ocean`,
  mint: msg({ context: "SVG icon palette" })`Mint`,
  white: msg({ context: "SVG icon palette" })`White`,
  mono: msg({ context: "SVG icon palette" })`Mono`,
};

export function ProjectSvgGeneratorPane({
  projectName,
  draft,
  onDraftChange,
  aiTarget,
  onSaveToFile,
  onEnter,
}: {
  readonly projectName: string;
  readonly draft: SvgGeneratorDraft;
  readonly onDraftChange: (next: SvgGeneratorDraft) => void;
  readonly aiTarget?: AiSvgGenerationTarget | null | undefined;
  readonly onSaveToFile?: ((svg: string) => Promise<void>) | undefined;
  readonly onEnter?: (() => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const [showCodeEditor, setShowCodeEditor] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const ai = useAiSvgIconGenerator(aiTarget);
  const availableAiModel = resolveAiSvgModelLabel(aiTarget);

  const generatedVariations = generateSvgIconVariations(
    {
      projectName,
      prompt: draft.prompt,
      style: draft.style,
      palette: draft.palette,
      seed: draft.seed,
    },
    4,
  );
  const resolvedSvg = resolveDraftSvg(draft, projectName);
  const rawSvgText = draft.customSvg ?? resolvedSvg ?? "";
  const isCustomSvgInvalid =
    draft.customSvg !== null && sanitizeProjectSvg(draft.customSvg) === null;

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.repeat) {
      if ((event.metaKey || event.ctrlKey) && availableAiModel && !ai.isGenerating) {
        event.preventDefault();
        void handleGenerateWithAi();
        return;
      }
      if (onEnter) {
        event.preventDefault();
        onEnter();
      }
    }
  };

  const handleShuffle = () => {
    ai.clearError();
    onDraftChange({
      ...draft,
      seed: draft.seed + 4,
      customSvg: null,
      source: "generated",
    });
  };

  const handleGenerateWithAi = async () => {
    const svg = await ai.generate({
      projectName,
      prompt: draft.prompt,
      paletteId: draft.palette,
    });
    if (svg) {
      onDraftChange({
        ...draft,
        customSvg: svg,
        source: "ai",
      });
    }
  };

  const handleCopySvg = () => {
    if (!resolvedSvg) return;
    void navigator.clipboard?.writeText(resolvedSvg).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const handleDownloadSvg = () => {
    if (!resolvedSvg) return;
    const blob = new Blob([resolvedSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safeName = projectName
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    anchor.href = url;
    anchor.download = `${safeName || "project"}-icon.svg`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSaveToWorkspaceFile = () => {
    if (!resolvedSvg || !onSaveToFile || savingFile) return;
    setSavingFile(true);
    void onSaveToFile(resolvedSvg).finally(() => setSavingFile(false));
  };

  return (
    <div className="space-y-3" data-testid="project-svg-generator-pane">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="project-svg-prompt" className="text-xs font-medium text-muted-foreground">
            <T>Prompt or leave blank for automatic</T>
          </label>
          {availableAiModel ? (
            <span className="truncate text-xs text-muted-foreground">
              {gt`AI: ${{ model: availableAiModel }}`}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Input
            id="project-svg-prompt"
            value={draft.prompt}
            placeholder={gt`e.g. white circle minimal, rocket, terminal, neural…`}
            autoComplete="off"
            onChange={(event) => {
              ai.clearError();
              onDraftChange({
                ...draft,
                prompt: event.currentTarget.value,
                customSvg: null,
                source: "generated",
              });
            }}
            onKeyDown={handlePromptKeyDown}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={gt`Shuffle SVG variations`}
            onClick={handleShuffle}
          >
            <ShuffleIcon className="size-4" />
          </Button>
          {ai.isGenerating ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={ai.cancel}
              data-testid="project-svg-ai-cancel"
            >
              <XIcon className="size-3.5" />
              <T>Cancel</T>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!availableAiModel}
              aria-label={
                availableAiModel
                  ? gt`Ask ${{ model: availableAiModel }} to draw a custom SVG icon`
                  : gt`Connect an environment with an enabled AI model`
              }
              onClick={() => void handleGenerateWithAi()}
              data-testid="project-svg-ai-generate"
            >
              <BotIcon className="size-3.5" />
              <T>AI</T>
            </Button>
          )}
        </div>
        {ai.isGenerating ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3" />
            <span>
              <T>
                Generating custom SVG with <Var>{ai.activeModel ?? "AI"}</Var>…
              </T>
            </span>
          </div>
        ) : null}
        {ai.error ? (
          <p className="text-xs text-destructive-foreground" role="alert">
            {ai.error}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-muted-foreground">
          <T>Style</T>
        </div>
        <ToggleGroup
          aria-label={gt`SVG generator style`}
          variant="segmented"
          className="w-full *:flex-1"
          value={[draft.style]}
          onValueChange={(next) => {
            const style = next[0] as SvgIconStyle | undefined;
            if (!style) return;
            onDraftChange({
              ...draft,
              style,
              customSvg: null,
              source: "generated",
            });
          }}
        >
          {SVG_STYLE_OPTIONS.map((option) => (
            <Toggle key={option.value} value={option.value}>
              {m(option.label)}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-muted-foreground">
          <T>Palette</T>
        </div>
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label={gt`SVG palette`}
        >
          <button
            type="button"
            aria-label={gt`Automatic palette`}
            aria-pressed={draft.palette === "auto"}
            onClick={() =>
              onDraftChange({ ...draft, palette: "auto", customSvg: null, source: "generated" })
            }
            className={cn(
              "flex h-6 items-center justify-center rounded-full border px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              draft.palette === "auto"
                ? "border-foreground/50 bg-accent text-foreground"
                : "border-border text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <T>Auto</T>
          </button>
          {SVG_ICON_PALETTES.map((palette) => (
            <button
              key={palette.id}
              type="button"
              aria-label={m(SVG_PALETTE_LABELS[palette.id])}
              aria-pressed={draft.palette === palette.id}
              onClick={() =>
                onDraftChange({
                  ...draft,
                  palette: palette.id,
                  customSvg: null,
                  source: "generated",
                })
              }
              className="flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "size-4 rounded-full border border-border/60",
                  draft.palette === palette.id &&
                    "ring-2 ring-foreground/80 ring-offset-2 ring-offset-popover",
                )}
                style={{ background: palette.swatch }}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            <T>Variations</T>
          </span>
          <button
            type="button"
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={handleShuffle}
          >
            <T>Roll 4 more</T>
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {generatedVariations.map((variation) => {
            const isSelected = draft.customSvg === null && draft.seed === variation.seed;
            return (
              <button
                key={variation.seed}
                type="button"
                data-testid="project-svg-variation"
                aria-label={gt`SVG variation ${{ number: variation.seed - draft.seed + 1 }}`}
                aria-pressed={isSelected}
                onClick={() =>
                  onDraftChange({
                    ...draft,
                    seed: variation.seed,
                    customSvg: null,
                    source: "generated",
                  })
                }
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-lg border bg-muted/30 p-2 outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  isSelected
                    ? "border-foreground/50 bg-accent ring-1 ring-inset ring-border"
                    : "border-border/70",
                )}
              >
                <ProjectSvgGlyph svg={variation.svg} className="size-9" />
                <span className="truncate text-xs capitalize text-muted-foreground">
                  {variation.matchedMotifId ?? variation.resolvedStyle}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <Button
          type="button"
          size="xs"
          variant={showCodeEditor ? "secondary" : "outline"}
          onClick={() => setShowCodeEditor((open) => !open)}
          data-testid="project-svg-toggle-code"
        >
          <Code2Icon className="size-3.5" />
          <T>Edit / Paste SVG</T>
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!resolvedSvg}
          onClick={handleCopySvg}
        >
          {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
          {copied ? <T>Copied</T> : <T>Copy SVG</T>}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={!resolvedSvg}
          onClick={handleDownloadSvg}
        >
          <DownloadIcon className="size-3.5" />
          <T>Download</T>
        </Button>
        {onSaveToFile ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!resolvedSvg || savingFile}
            onClick={handleSaveToWorkspaceFile}
            aria-label={gt`Write .t3/icon.svg in the project folder and use it as the project favicon`}
          >
            <FilePlus2Icon className="size-3.5" />
            {savingFile ? <T>Saving…</T> : <T>Save .t3/icon.svg</T>}
          </Button>
        ) : null}
      </div>

      {showCodeEditor ? (
        <div className="space-y-1.5">
          <Textarea
            value={rawSvgText}
            aria-label={gt`Custom SVG markup`}
            aria-invalid={isCustomSvgInvalid}
            rows={4}
            spellCheck={false}
            placeholder={gt`<svg viewBox="0 0 64 64">…</svg>`}
            onChange={(event) =>
              onDraftChange({
                ...draft,
                customSvg: event.currentTarget.value,
                source: "custom",
              })
            }
          />
          {isCustomSvgInvalid ? (
            <p className="text-xs text-destructive-foreground" role="alert">
              <T>Enter valid SVG markup wrapped in &lt;svg&gt;…&lt;/svg&gt;.</T>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
