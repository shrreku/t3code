import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  filterVisibleThreadListThreads,
  type ProjectFolderDot,
} from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { ScopedThreadRef } from "@t3tools/contracts";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";

// Consistent status priority across tile dots, unpinned sorting, and overflow:
// actionable/finished results ("unread") surface above still-running ("working") threads.
const DOT_PRIORITY: Record<ProjectFolderDot, number> = {
  attention: 4,
  failed: 3,
  unread: 2,
  working: 1,
};

export interface SidebarProjectStripItem {
  readonly group: SidebarProjectSnapshot;
  readonly isSelected: boolean;
  readonly isPinned: boolean;
  readonly dot: ProjectFolderDot | null;
  readonly dotCount: number;
  readonly activeThreadCount: number;
  readonly latestActivityAt: string;
}

export interface SidebarProjectStripModel {
  readonly pinnedItems: readonly SidebarProjectStripItem[];
  readonly activeItems: readonly SidebarProjectStripItem[];
  readonly hiddenCount: number;
  readonly overflowDot: ProjectFolderDot | null;
}

function higherPriorityDot(
  current: ProjectFolderDot | null,
  candidate: ProjectFolderDot | null,
): ProjectFolderDot | null {
  if (candidate === null) return current;
  if (current === null) return candidate;
  return DOT_PRIORITY[candidate] > DOT_PRIORITY[current] ? candidate : current;
}

function threadActivityTimestamp(thread: EnvironmentThreadShell): string {
  return thread.updatedAt ?? thread.createdAt;
}

function compareIsoDesc(a: string | null | undefined, b: string | null | undefined): number {
  const aMs = a ? Date.parse(a) : Number.NEGATIVE_INFINITY;
  const bMs = b ? Date.parse(b) : Number.NEGATIVE_INFINITY;
  const safeA = Number.isFinite(aMs) ? aMs : Number.NEGATIVE_INFINITY;
  const safeB = Number.isFinite(bMs) ? bMs : Number.NEGATIVE_INFINITY;
  return safeB - safeA;
}

function isOpenTopLevelThread(thread: EnvironmentThreadShell, snoozeNow: string): boolean {
  if (thread.archivedAt !== null) return false;
  if (thread.settledOverride === "settled") return false;
  if (effectiveSnoozed(thread, { now: snoozeNow })) return false;
  if (thread.lineage.sideChat || thread.lineage.workflowStep) return false;
  if (thread.lineage.parentThreadId !== null) return false;
  return true;
}

export function resolveStripDotSummary(
  openThreads: readonly EnvironmentThreadShell[],
  localLastVisitedAtById: Readonly<Record<string, string>>,
): { readonly dot: ProjectFolderDot | null; readonly dotCount: number } {
  let winningDot: ProjectFolderDot | null = null;
  let winningCount = 0;

  for (const thread of openThreads) {
    const lastVisitedAt = resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
    );
    const threadDot = resolveSidebarFolderDot([{ ...thread, lastVisitedAt }]);
    if (threadDot === null) continue;
    if (winningDot === null || DOT_PRIORITY[threadDot] > DOT_PRIORITY[winningDot]) {
      winningDot = threadDot;
      winningCount = 1;
    } else if (threadDot === winningDot) {
      winningCount += 1;
    }
  }

  return { dot: winningDot, dotCount: winningCount };
}

export function buildSidebarProjectStrip(input: {
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  readonly projectScopeKeys: readonly string[];
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly snoozeNow: string;
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
}): SidebarProjectStripModel {
  const {
    scopeGroups,
    projectScopeKeys,
    threads,
    delegatedUnderParent,
    snoozeNow,
    localLastVisitedAtById,
  } = input;

  if (scopeGroups.length === 0) {
    return { pinnedItems: [], activeItems: [], hiddenCount: 0, overflowDot: null };
  }

  const groupIndexByProject = new Map<string, number>();
  scopeGroups.forEach((group, index) => {
    for (const ref of group.memberProjectRefs) {
      groupIndexByProject.set(`${ref.environmentId}:${ref.projectId}`, index);
    }
  });

  const threadsByGroupIndex = scopeGroups.map((): EnvironmentThreadShell[] => []);
  const visibleThreads = filterVisibleThreadListThreads(threads, { delegatedUnderParent });
  for (const thread of visibleThreads) {
    if (thread.settledOverride === "settled") continue;
    if (effectiveSnoozed(thread, { now: snoozeNow })) continue;
    const index = groupIndexByProject.get(`${thread.environmentId}:${thread.projectId}`);
    if (index !== undefined) {
      threadsByGroupIndex[index]!.push(thread);
    }
  }

  const selectedKeySet = new Set(projectScopeKeys);
  const allItems: Array<{ readonly item: SidebarProjectStripItem; readonly index: number }> =
    scopeGroups.map((group, index) => {
      const openThreads = threadsByGroupIndex[index]!;
      const { dot, dotCount } =
        openThreads.length > 0
          ? resolveStripDotSummary(openThreads, localLastVisitedAtById)
          : { dot: null, dotCount: 0 };
      let latestActivityAt = group.updatedAt;
      for (const thread of openThreads) {
        const candidate = threadActivityTimestamp(thread);
        if (compareIsoDesc(candidate, latestActivityAt) < 0) {
          latestActivityAt = candidate;
        }
      }
      return {
        index,
        item: {
          group,
          isSelected: selectedKeySet.has(group.projectKey),
          isPinned: group.pinned,
          dot,
          dotCount,
          activeThreadCount: openThreads.length,
          latestActivityAt,
        },
      };
    });

  // Pinned tiles keep their exact stable order (Arc Favorites muscle memory).
  const pinnedItems: SidebarProjectStripItem[] = [];
  const activeEntries: Array<{ readonly item: SidebarProjectStripItem; readonly index: number }> =
    [];
  const remainingUnpinned: SidebarProjectStripItem[] = [];

  for (const entry of allItems) {
    if (entry.item.isPinned) {
      pinnedItems.push(entry.item);
    } else if (
      entry.item.isSelected ||
      entry.item.dot !== null ||
      entry.item.activeThreadCount > 0
    ) {
      activeEntries.push(entry);
    } else {
      remainingUnpinned.push(entry.item);
    }
  }

  // Unpinned active tiles bubble dynamically by urgency (attention -> failed -> done -> working)
  // and then by most recent thread activity.
  activeEntries.sort((a, b) => {
    const aPriority = a.item.dot ? DOT_PRIORITY[a.item.dot] : 0;
    const bPriority = b.item.dot ? DOT_PRIORITY[b.item.dot] : 0;
    if (aPriority !== bPriority) return bPriority - aPriority;
    const recency = compareIsoDesc(a.item.latestActivityAt, b.item.latestActivityAt);
    if (recency !== 0) return recency;
    return a.index - b.index;
  });

  let overflowDot: ProjectFolderDot | null = null;
  for (const item of remainingUnpinned) {
    overflowDot = higherPriorityDot(overflowDot, item.dot);
  }

  return {
    pinnedItems,
    activeItems: activeEntries.map((entry) => entry.item),
    hiddenCount: remainingUnpinned.length,
    overflowDot,
  };
}

/**
 * Picks the target thread on tile click (attention -> unread -> last visited -> most recent),
 * returning `null` if the active thread is already in this project or none are open.
 */
export function resolveProjectTileTargetThread(input: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly snoozeNow: string;
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
  readonly activeThreadRef: ScopedThreadRef | null;
}): ScopedThreadRef | null {
  const {
    group,
    threads,
    delegatedUnderParent,
    snoozeNow,
    localLastVisitedAtById,
    activeThreadRef,
  } = input;

  const projectRefKeys = new Set(
    group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );

  // If the currently opened thread already lives in this project, keep it open.
  if (activeThreadRef !== null) {
    const activeThread = threads.find(
      (thread) =>
        thread.environmentId === activeThreadRef.environmentId &&
        thread.id === activeThreadRef.threadId,
    );
    if (
      activeThread !== undefined &&
      projectRefKeys.has(`${activeThread.environmentId}:${activeThread.projectId}`)
    ) {
      return null;
    }
  }

  const visibleThreads = filterVisibleThreadListThreads(threads, { delegatedUnderParent });
  const candidates = visibleThreads
    .filter(
      (thread) =>
        projectRefKeys.has(`${thread.environmentId}:${thread.projectId}`) &&
        isOpenTopLevelThread(thread, snoozeNow),
    )
    .map((thread) => {
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      const lastVisitedAt = resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localLastVisitedAtById[scopedThreadKey(ref)],
      );
      const dot = resolveSidebarFolderDot([{ ...thread, lastVisitedAt }]);
      return {
        ref,
        dot,
        lastVisitedAt,
        activityAt: threadActivityTimestamp(thread),
      };
    });

  if (candidates.length === 0) {
    return null;
  }

  const attentionThreads = candidates
    .filter((candidate) => candidate.dot === "attention")
    .toSorted((a, b) => compareIsoDesc(a.activityAt, b.activityAt));
  if (attentionThreads[0]) return attentionThreads[0].ref;

  const unreadThreads = candidates
    .filter((candidate) => candidate.dot === "unread")
    .toSorted((a, b) => compareIsoDesc(a.activityAt, b.activityAt));
  if (unreadThreads[0]) return unreadThreads[0].ref;

  const visitedThreads = candidates
    .filter((candidate) => candidate.lastVisitedAt !== null)
    .toSorted(
      (a, b) =>
        compareIsoDesc(a.lastVisitedAt, b.lastVisitedAt) ||
        compareIsoDesc(a.activityAt, b.activityAt),
    );
  if (visitedThreads[0]) return visitedThreads[0].ref;

  const byRecency = candidates.toSorted((a, b) => compareIsoDesc(a.activityAt, b.activityAt));
  return byRecency[0]?.ref ?? null;
}

export interface ProjectTriageThreads {
  readonly openThreads: readonly EnvironmentThreadShell[];
  readonly snoozedThreads: readonly EnvironmentThreadShell[];
}

/** Collects visible non-settled threads belonging to a project, split into open vs snoozed. */
export function collectProjectTriageThreads(input: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly snoozeNow: string;
}): ProjectTriageThreads {
  const { group, threads, delegatedUnderParent, snoozeNow } = input;
  const projectRefKeys = new Set(
    group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );
  const visibleThreads = filterVisibleThreadListThreads(threads, { delegatedUnderParent });
  const openThreads: EnvironmentThreadShell[] = [];
  const snoozedThreads: EnvironmentThreadShell[] = [];
  for (const thread of visibleThreads) {
    if (thread.settledOverride === "settled") continue;
    if (!projectRefKeys.has(`${thread.environmentId}:${thread.projectId}`)) continue;
    if (effectiveSnoozed(thread, { now: snoozeNow })) {
      snoozedThreads.push(thread);
    } else {
      openThreads.push(thread);
    }
  }
  return { openThreads, snoozedThreads };
}

export interface AllViewProjectGroup {
  readonly group: SidebarProjectSnapshot;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly dot: ProjectFolderDot | null;
  readonly dotCount: number;
  readonly latestActivityAt: string;
}

/**
 * Groups active threads by project for the sidebar's "All" view.
 * Mirrors the mini-grid ordering: pinned projects stay in stable order first, then unpinned
 * projects sort by urgency (attention -> failed -> done -> working) and recency.
 */
export function buildAllViewProjectGroups(input: {
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  readonly archivedGroups?: readonly SidebarProjectSnapshot[] | undefined;
  readonly activeThreads: readonly EnvironmentThreadShell[];
  readonly localLastVisitedAtById?: Readonly<Record<string, string>> | undefined;
}): readonly AllViewProjectGroup[] {
  const { scopeGroups, archivedGroups = [], activeThreads, localLastVisitedAtById = {} } = input;
  if (activeThreads.length === 0) return [];

  const allGroups = [...scopeGroups, ...archivedGroups];
  if (allGroups.length === 0) return [];

  const groupIndexByProject = new Map<string, number>();
  allGroups.forEach((group, index) => {
    for (const ref of group.memberProjectRefs) {
      groupIndexByProject.set(`${ref.environmentId}:${ref.projectId}`, index);
    }
  });

  const threadsByGroupIndex = allGroups.map((): EnvironmentThreadShell[] => []);
  for (const thread of activeThreads) {
    const index = groupIndexByProject.get(`${thread.environmentId}:${thread.projectId}`);
    if (index !== undefined) {
      threadsByGroupIndex[index]!.push(thread);
    }
  }

  const pinnedEntries: AllViewProjectGroup[] = [];
  const unpinnedEntries: Array<{ readonly entry: AllViewProjectGroup; readonly index: number }> =
    [];
  const archivedEntries: AllViewProjectGroup[] = [];

  allGroups.forEach((group, index) => {
    const groupThreads = threadsByGroupIndex[index]!;
    if (groupThreads.length === 0) return;
    const { dot, dotCount } = resolveStripDotSummary(groupThreads, localLastVisitedAtById);
    let latestActivityAt = group.updatedAt;
    for (const thread of groupThreads) {
      const candidate = threadActivityTimestamp(thread);
      if (compareIsoDesc(candidate, latestActivityAt) < 0) {
        latestActivityAt = candidate;
      }
    }
    const entry: AllViewProjectGroup = {
      group,
      threads: groupThreads,
      dot,
      dotCount,
      latestActivityAt,
    };
    if (group.archived) {
      archivedEntries.push(entry);
    } else if (group.pinned) {
      pinnedEntries.push(entry);
    } else {
      unpinnedEntries.push({ entry, index });
    }
  });

  unpinnedEntries.sort((a, b) => {
    const aPriority = a.entry.dot ? DOT_PRIORITY[a.entry.dot] : 0;
    const bPriority = b.entry.dot ? DOT_PRIORITY[b.entry.dot] : 0;
    if (aPriority !== bPriority) return bPriority - aPriority;
    const recency = compareIsoDesc(a.entry.latestActivityAt, b.entry.latestActivityAt);
    if (recency !== 0) return recency;
    return a.index - b.index;
  });

  return [...pinnedEntries, ...unpinnedEntries.map((item) => item.entry), ...archivedEntries];
}
