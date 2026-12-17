import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ModelSelection,
  type ProjectId,
  type ServerConfig,
  type ThreadId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useGT, useMessages } from "gt-react";
import { useEffect, useRef, useState } from "react";

import {
  buildAiSvgIconPrompt,
  sanitizeProjectSvg,
  type SvgIconPaletteId,
} from "../lib/projectSvgGenerator";
import { newMessageId, newThreadId } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readEnvironment } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { readEnvironmentScope } from "../state/session";
import { environmentThreadDetails, threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

export interface AiSvgGenerationTarget {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly defaultModelSelection?: ModelSelection | null;
}

const AI_GENERATION_TIMEOUT_MS = 60_000;

function pickModelSelection(
  serverConfig: ServerConfig | null | undefined,
  projectDefault: ModelSelection | null | undefined,
): ModelSelection | null {
  if (!serverConfig) return null;
  const enabledProviders = serverConfig.providers.filter(
    (provider) => provider.enabled && provider.models.length > 0,
  );
  if (enabledProviders.length === 0) return null;

  const isAvailable = (
    selection: ModelSelection | null | undefined,
  ): selection is ModelSelection => {
    if (!selection) return false;
    const provider = enabledProviders.find(
      (candidate) => candidate.instanceId === selection.instanceId,
    );
    if (!provider) return false;
    return provider.models.some((model) => model.slug === selection.model);
  };

  if (isAvailable(serverConfig.settings.textGenerationModelSelection)) {
    return serverConfig.settings.textGenerationModelSelection;
  }
  if (isAvailable(projectDefault)) {
    return projectDefault;
  }
  if (isAvailable(serverConfig.settings.defaultModelSelection)) {
    return serverConfig.settings.defaultModelSelection;
  }
  const fallbackProvider = enabledProviders[0]!;
  const fallbackModel = fallbackProvider.models[0]!;
  return {
    instanceId: fallbackProvider.instanceId,
    model: fallbackModel.slug,
  };
}

export function resolveAiSvgModelLabel(
  target: AiSvgGenerationTarget | null | undefined,
): string | null {
  if (!target) return null;
  const environment = readEnvironment(target.environmentId);
  if (environment?.connection.phase !== "connected") return null;
  if (!readEnvironmentScope(target.environmentId, AuthOrchestrationOperateScope)) return null;
  const serverConfig = appAtomRegistry.get(serverEnvironment.configValueAtom(target.environmentId));
  const selection = pickModelSelection(serverConfig, target.defaultModelSelection);
  return selection?.model ?? null;
}

export function useAiSvgIconGenerator(target: AiSvgGenerationTarget | null | undefined) {
  const gt = useGT();
  const m = useMessages();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const deleteThread = useAtomCommand(threadEnvironment.delete, { reportFailure: false });

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const activeAbortRef = useRef<(() => void) | null>(null);

  // Cancel and clean up any in-flight ephemeral thread if the dialog unmounts.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tears down an active network subscription and ephemeral server thread on unmount
  useEffect(() => {
    return () => {
      activeAbortRef.current?.();
      activeAbortRef.current = null;
    };
  }, []);

  const cancel = () => {
    activeAbortRef.current?.();
    activeAbortRef.current = null;
  };

  const generate = async (input: {
    readonly projectName: string;
    readonly prompt: string;
    readonly paletteId: SvgIconPaletteId;
  }): Promise<string | null> => {
    if (!target) {
      setError(gt`AI icon generation requires a connected project.`);
      return null;
    }
    const environment = readEnvironment(target.environmentId);
    const serverConfig = appAtomRegistry.get(
      serverEnvironment.configValueAtom(target.environmentId),
    );
    if (environment?.connection.phase !== "connected" || !serverConfig) {
      setError(gt`Connect this project's environment to generate an SVG with AI.`);
      return null;
    }
    if (!readEnvironmentScope(target.environmentId, AuthOrchestrationOperateScope)) {
      setError(gt`Your session cannot run AI turns on this environment.`);
      return null;
    }
    const modelSelection = pickModelSelection(serverConfig, target.defaultModelSelection);
    if (!modelSelection) {
      setError(gt`Enable at least one AI provider model in Settings to use AI icon generation.`);
      return null;
    }

    // Cancel any previous in-flight run first.
    activeAbortRef.current?.();
    activeAbortRef.current = null;

    setIsGenerating(true);
    setError(null);
    setActiveModel(modelSelection.model);

    const threadId = newThreadId();
    const messageId = newMessageId();
    const threadRef = scopeThreadRef(target.environmentId, threadId);
    const createdAt = new Date().toISOString();
    const promptText = buildAiSvgIconPrompt(input);

    let settled = false;
    let runFinished = false;
    let threadCreated = false;
    let unsubscribeDetail: (() => void) | null = null;
    let unsubscribeItems: (() => void) | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanupThread = (createdThreadId: ThreadId, shouldInterrupt: boolean) => {
      if (!threadCreated) return;
      if (shouldInterrupt) {
        void interruptTurn({
          environmentId: target.environmentId,
          input: { threadId: createdThreadId },
        });
      }
      void deleteThread({
        environmentId: target.environmentId,
        input: { threadId: createdThreadId },
      });
    };

    const startResult = await startTurn({
      environmentId: target.environmentId,
      input: {
        threadId,
        message: {
          messageId,
          role: "user",
          text: promptText,
          attachments: [],
        },
        modelSelection,
        runtimeMode: "approval-required",
        interactionMode: "default",
        bootstrap: {
          createThread: {
            projectId: target.projectId,
            // oxlint-disable-next-line t3code/no-untranslated-copy -- ephemeral server thread title deleted immediately on finish
            title: "SVG icon generator",
            modelSelection,
            runtimeMode: "approval-required",
            interactionMode: "default",
            branch: null,
            worktreePath: null,
            createdAt,
          },
        },
        createdAt,
      },
    });

    if (startResult._tag === "Failure") {
      const failure = squashAtomCommandFailure(startResult);
      setError(thrownErrorMessage(failure, m) ?? gt`Could not start AI icon generation.`);
      setIsGenerating(false);
      return null;
    }

    threadCreated = true;

    const svg = await new Promise<string | null>((resolve) => {
      const finish = (value: string | null, errorMessage: string | null, interrupted: boolean) => {
        if (settled) return;
        settled = true;
        unsubscribeDetail?.();
        unsubscribeItems?.();
        if (timeoutId !== null) clearTimeout(timeoutId);
        activeAbortRef.current = null;
        cleanupThread(threadId, interrupted && !runFinished);
        if (errorMessage) setError(errorMessage);
        resolve(value);
      };

      const readAssistantSvg = (): {
        readonly svg: string | null;
        readonly hasNonStreamingAssistant: boolean;
      } => {
        const items = appAtomRegistry.get(environmentThreadDetails.visibleTurnItemsAtom(threadRef));
        let hasNonStreamingAssistant = false;
        for (let i = items.length - 1; i >= 0; i -= 1) {
          const entry = items[i];
          if (!entry || entry.item.type !== "assistant_message") continue;
          if (!entry.item.streaming) hasNonStreamingAssistant = true;
          const candidate = sanitizeProjectSvg(entry.item.text);
          if (candidate && !entry.item.streaming) {
            return { svg: candidate, hasNonStreamingAssistant: true };
          }
        }
        // Fall back to checking streamed SVG once the whole tag has closed.
        for (let i = items.length - 1; i >= 0; i -= 1) {
          const entry = items[i];
          if (!entry || entry.item.type !== "assistant_message") continue;
          const candidate = sanitizeProjectSvg(entry.item.text);
          if (candidate) {
            return { svg: candidate, hasNonStreamingAssistant };
          }
        }
        return { svg: null, hasNonStreamingAssistant };
      };

      const evaluate = () => {
        if (settled) return;
        const detail = appAtomRegistry.get(environmentThreadDetails.stateAtom(threadRef));
        const { svg: extractedSvg, hasNonStreamingAssistant } = readAssistantSvg();
        if (extractedSvg && hasNonStreamingAssistant) {
          runFinished = true;
          finish(extractedSvg, null, false);
          return;
        }

        if (Option.isSome(detail.data)) {
          const thread = detail.data.value;
          const run =
            thread.runs.find((candidate) => candidate.userMessageId === messageId) ??
            thread.runs[thread.runs.length - 1];
          if (run && run.completedAt !== null) {
            runFinished = true;
            if (extractedSvg) {
              finish(extractedSvg, null, false);
              return;
            }
            if (
              run.status === "failed" ||
              run.status === "cancelled" ||
              run.status === "interrupted"
            ) {
              finish(
                null,
                gt`AI generation did not complete. Try again or use a prompt preset.`,
                false,
              );
              return;
            }
            finish(
              null,
              gt`The model replied without a valid SVG element. Try a shorter, clearer icon description.`,
              false,
            );
          }
        }
      };

      activeAbortRef.current = () => {
        finish(null, null, true);
      };

      timeoutId = setTimeout(() => {
        finish(
          null,
          gt`AI icon generation timed out. Try again or use the instant generator.`,
          true,
        );
      }, AI_GENERATION_TIMEOUT_MS);

      unsubscribeDetail = appAtomRegistry.subscribe(
        environmentThreadDetails.stateAtom(threadRef),
        evaluate,
        { immediate: true },
      );
      unsubscribeItems = appAtomRegistry.subscribe(
        environmentThreadDetails.visibleTurnItemsAtom(threadRef),
        evaluate,
      );
    });

    setIsGenerating(false);
    return svg;
  };

  return {
    isGenerating,
    activeModel,
    error,
    clearError: () => setError(null),
    generate,
    cancel,
  };
}
