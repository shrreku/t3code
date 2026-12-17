import { normalizeProjectPathForComparison } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentId } from "@t3tools/contracts";
import { create } from "zustand";

import { sanitizeProjectSvg, type SvgIconStyle } from "./lib/projectSvgGenerator";

export const PROJECT_SVG_ICONS_STORAGE_KEY = "t3code:project-svg-icons:v1";

export interface StoredProjectSvgIcon {
  readonly svg: string;
  readonly prompt?: string;
  readonly style?: SvgIconStyle;
  readonly source?: "generated" | "ai" | "custom";
  readonly updatedAt: string;
}

export interface ProjectSvgTarget {
  readonly environmentId: EnvironmentId;
  readonly workspaceRoot: string;
}

export function projectSvgIconKey(environmentId: EnvironmentId, workspaceRoot: string): string {
  return `${environmentId}\0${normalizeProjectPathForComparison(workspaceRoot)}`;
}

function readStorage(): Record<string, StoredProjectSvgIcon> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PROJECT_SVG_ICONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, StoredProjectSvgIcon> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || !value || typeof value !== "object") continue;
      const candidate = value as Partial<StoredProjectSvgIcon>;
      if (typeof candidate.svg !== "string") continue;
      const sanitized = sanitizeProjectSvg(candidate.svg);
      if (!sanitized) continue;
      result[key] = {
        svg: sanitized,
        ...(typeof candidate.prompt === "string" && candidate.prompt.length > 0
          ? { prompt: candidate.prompt }
          : {}),
        ...(typeof candidate.style === "string" ? { style: candidate.style } : {}),
        ...(candidate.source === "generated" ||
        candidate.source === "ai" ||
        candidate.source === "custom"
          ? { source: candidate.source }
          : {}),
        updatedAt:
          typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date().toISOString(),
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeStorage(iconsByKey: Record<string, StoredProjectSvgIcon>): void {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(iconsByKey).length === 0) {
      window.localStorage.removeItem(PROJECT_SVG_ICONS_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(PROJECT_SVG_ICONS_STORAGE_KEY, JSON.stringify(iconsByKey));
  } catch {
    // Best-effort persistence: storage quota or disabled storage should not throw in UI handlers.
  }
}

export interface ProjectSvgIconState {
  readonly iconsByKey: Record<string, StoredProjectSvgIcon>;
  readonly setIcons: (
    targets: ReadonlyArray<ProjectSvgTarget>,
    entry: Omit<StoredProjectSvgIcon, "updatedAt"> & { readonly updatedAt?: string },
  ) => boolean;
  readonly clearIcons: (targets: ReadonlyArray<ProjectSvgTarget>) => void;
  readonly bulkSetIcons: (
    items: ReadonlyArray<{
      readonly targets: ReadonlyArray<ProjectSvgTarget>;
      readonly entry: Omit<StoredProjectSvgIcon, "updatedAt"> & { readonly updatedAt?: string };
    }>,
  ) => number;
  readonly clearAll: () => void;
  readonly resetForTests: () => void;
}

export const useProjectSvgIconStore = create<ProjectSvgIconState>((set) => ({
  iconsByKey: readStorage(),
  setIcons: (targets, entry) => {
    const sanitized = sanitizeProjectSvg(entry.svg);
    if (!sanitized || targets.length === 0) return false;
    const nextEntry: StoredProjectSvgIcon = {
      svg: sanitized,
      ...(entry.prompt ? { prompt: entry.prompt } : {}),
      ...(entry.style ? { style: entry.style } : {}),
      ...(entry.source ? { source: entry.source } : {}),
      updatedAt: entry.updatedAt ?? new Date().toISOString(),
    };
    set((state) => {
      const next = { ...state.iconsByKey };
      for (const target of targets) {
        next[projectSvgIconKey(target.environmentId, target.workspaceRoot)] = nextEntry;
      }
      writeStorage(next);
      return { iconsByKey: next };
    });
    return true;
  },
  clearIcons: (targets) => {
    if (targets.length === 0) return;
    set((state) => {
      let changed = false;
      const next = { ...state.iconsByKey };
      for (const target of targets) {
        const key = projectSvgIconKey(target.environmentId, target.workspaceRoot);
        if (key in next) {
          delete next[key];
          changed = true;
        }
      }
      if (!changed) return state;
      writeStorage(next);
      return { iconsByKey: next };
    });
  },
  bulkSetIcons: (items) => {
    if (items.length === 0) return 0;
    let updatedGroups = 0;
    set((state) => {
      const next = { ...state.iconsByKey };
      for (const item of items) {
        const sanitized = sanitizeProjectSvg(item.entry.svg);
        if (!sanitized || item.targets.length === 0) continue;
        const nextEntry: StoredProjectSvgIcon = {
          svg: sanitized,
          ...(item.entry.prompt ? { prompt: item.entry.prompt } : {}),
          ...(item.entry.style ? { style: item.entry.style } : {}),
          ...(item.entry.source ? { source: item.entry.source } : {}),
          updatedAt: item.entry.updatedAt ?? new Date().toISOString(),
        };
        for (const target of item.targets) {
          next[projectSvgIconKey(target.environmentId, target.workspaceRoot)] = nextEntry;
        }
        updatedGroups += 1;
      }
      if (updatedGroups === 0) return state;
      writeStorage(next);
      return { iconsByKey: next };
    });
    return updatedGroups;
  },
  clearAll: () => {
    set((state) => {
      if (Object.keys(state.iconsByKey).length === 0) return state;
      writeStorage({});
      return { iconsByKey: {} };
    });
  },
  resetForTests: () => {
    writeStorage({});
    set({ iconsByKey: {} });
  },
}));

export function readProjectSvgIcon(
  project: ProjectSvgTarget,
  fallbackProjects?: ReadonlyArray<ProjectSvgTarget>,
): StoredProjectSvgIcon | null {
  const icons = useProjectSvgIconStore.getState().iconsByKey;
  const direct = icons[projectSvgIconKey(project.environmentId, project.workspaceRoot)];
  if (direct) return direct;
  if (fallbackProjects) {
    for (const candidate of fallbackProjects) {
      const found = icons[projectSvgIconKey(candidate.environmentId, candidate.workspaceRoot)];
      if (found) return found;
    }
  }
  return null;
}

export function useProjectSvgIcon(
  project: ProjectSvgTarget,
  fallbackProjects?: ReadonlyArray<ProjectSvgTarget>,
): string | null {
  return useProjectSvgIconStore((state) => {
    const direct =
      state.iconsByKey[projectSvgIconKey(project.environmentId, project.workspaceRoot)]?.svg;
    if (direct) return direct;
    if (fallbackProjects) {
      for (const candidate of fallbackProjects) {
        const found =
          state.iconsByKey[projectSvgIconKey(candidate.environmentId, candidate.workspaceRoot)]
            ?.svg;
        if (found) return found;
      }
    }
    return null;
  });
}
