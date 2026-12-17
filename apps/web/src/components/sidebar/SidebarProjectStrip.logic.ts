import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  filterVisibleThreadListThreads,
  type ProjectFolderDot,
} from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";

const DOT_PRIORITY: Record<ProjectFolderDot, number> = {
  attention: 4,
  failed: 3,
  working: 2,
  unread: 1,
};

export interface SidebarProjectStripItem {
  readonly group: SidebarProjectSnapshot;
  readonly isSelected: boolean;
  readonly isPinned: boolean;
  readonly dot: ProjectFolderDot | null;
  readonly activeThreadCount: number;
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
  const allItems: SidebarProjectStripItem[] = scopeGroups.map((group, index) => {
    const openThreads = threadsByGroupIndex[index]!;
    const dot =
      openThreads.length > 0
        ? resolveSidebarFolderDot(
            openThreads.map((thread) => ({
              ...thread,
              lastVisitedAt: resolveThreadLastVisitedAt(
                thread.lastVisitedAt,
                localLastVisitedAtById[
                  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
                ],
              ),
            })),
          )
        : null;
    return {
      group,
      isSelected: selectedKeySet.has(group.projectKey),
      isPinned: group.pinned,
      dot,
      activeThreadCount: openThreads.length,
    };
  });

  const pinnedItems: SidebarProjectStripItem[] = [];
  const activeItems: SidebarProjectStripItem[] = [];
  const remainingUnpinned: SidebarProjectStripItem[] = [];

  for (const item of allItems) {
    if (item.isPinned) {
      pinnedItems.push(item);
    } else if (item.isSelected || item.dot !== null || item.activeThreadCount > 0) {
      activeItems.push(item);
    } else {
      remainingUnpinned.push(item);
    }
  }

  let overflowDot: ProjectFolderDot | null = null;
  for (const item of remainingUnpinned) {
    overflowDot = higherPriorityDot(overflowDot, item.dot);
  }

  return {
    pinnedItems,
    activeItems,
    hiddenCount: remainingUnpinned.length,
    overflowDot,
  };
}
