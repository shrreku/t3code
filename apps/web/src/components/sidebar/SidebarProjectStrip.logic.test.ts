import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import {
  buildAllViewProjectGroups,
  buildSidebarProjectStrip,
  collectProjectTriageThreads,
  resolveProjectTileTargetThread,
} from "./SidebarProjectStrip.logic";

const ENV_ID = EnvironmentId.make("local");
const NOW = "2026-12-17T12:00:00.000Z";

function makeProjectSnapshot(
  id: string,
  options?: { readonly pinned?: boolean },
): SidebarProjectSnapshot {
  const projectId = ProjectId.make(id);
  const member = {
    id: projectId,
    environmentId: ENV_ID,
    title: id,
    workspaceRoot: `/projects/${id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
    physicalProjectKey: `${ENV_ID}:${projectId}`,
    environmentLabel: null,
  };
  return {
    ...member,
    projectKey: `${ENV_ID}:${projectId}`,
    displayName: id,
    groupedProjectCount: 1,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    memberProjects: [member],
    memberProjectRefs: [scopeProjectRef(ENV_ID, projectId)],
    remoteEnvironmentLabels: [],
    pinned: options?.pinned ?? false,
    archived: false,
  };
}

function makeThreadShell(
  projectId: string,
  id: string,
  overrides?: Partial<EnvironmentThreadShell>,
): EnvironmentThreadShell {
  return {
    id: ThreadId.make(id),
    environmentId: ENV_ID,
    projectId: ProjectId.make(projectId),
    title: id,
    modelSelection: { provider: "codex", model: "gpt-6.1-sol" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T11:00:00.000Z",
    archivedAt: null,
    pinnedAt: null,
    pinOrderKey: null,
    activeOrderKey: null,
    settledAt: null,
    settledOverride: null,
    unsettledAt: null,
    snoozedAt: null,
    snoozedUntil: null,
    lastVisitedAt: null,
    latestUserMessageAt: "2026-12-17T10:30:00.000Z",
    latestUserAuthoredMessageAt: "2026-12-17T10:30:00.000Z",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    pendingGuestMessageCount: 0,
    pendingSubagentRequest: null,
    pendingUserInputAt: null,
    remoteWorking: false,
    group: null,
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      sideChat: false,
      workflowStep: false,
    },
    handoff: null,
    providerInstanceHistory: [],
    latestRun: null,
    runtime: {
      status: "ready",
      updatedAt: "2026-12-17T11:00:00.000Z",
    },
    source: {
      pendingRuntimeRequest: null,
    },
    ...overrides,
  } as unknown as EnvironmentThreadShell;
}

describe("buildSidebarProjectStrip", () => {
  it("places pinned projects first and surfaces active, dotted, and selected unpinned projects", () => {
    const alpha = makeProjectSnapshot("alpha", { pinned: true });
    const beta = makeProjectSnapshot("beta", { pinned: true });
    const gamma = makeProjectSnapshot("gamma");
    const delta = makeProjectSnapshot("delta");
    const epsilon = makeProjectSnapshot("epsilon");

    const model = buildSidebarProjectStrip({
      scopeGroups: [alpha, beta, gamma, delta, epsilon],
      projectScopeKeys: [epsilon.projectKey],
      threads: [
        makeThreadShell("gamma", "t-working", {
          runtime: { status: "running", updatedAt: NOW } as EnvironmentThreadShell["runtime"],
        }),
        makeThreadShell("alpha", "t-approval", { hasPendingApprovals: true }),
      ],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });

    expect(model.pinnedItems.map((item) => item.group.displayName)).toEqual(["alpha", "beta"]);
    expect(model.pinnedItems[0]?.dot).toBe("attention");
    expect(model.pinnedItems[1]?.dot).toBeNull();
    expect(model.activeItems.map((item) => item.group.displayName)).toEqual(["gamma", "epsilon"]);
    expect(model.activeItems[0]?.dot).toBe("working");
    expect(model.activeItems[1]?.isSelected).toBe(true);
    expect(model.hiddenCount).toBe(1);
    expect(model.overflowDot).toBeNull();
  });

  it("ignores settled, snoozed, and archived threads when computing project dots and counts", () => {
    const alpha = makeProjectSnapshot("alpha", { pinned: true });
    const beta = makeProjectSnapshot("beta");

    const model = buildSidebarProjectStrip({
      scopeGroups: [alpha, beta],
      projectScopeKeys: [],
      threads: [
        makeThreadShell("alpha", "t-settled", {
          settledOverride: "settled",
          hasPendingApprovals: true,
        }),
        makeThreadShell("alpha", "t-snoozed", {
          snoozedAt: "2026-12-17T11:00:00.000Z",
          snoozedUntil: "2026-12-18T12:00:00.000Z",
          runtime: { status: "running", updatedAt: NOW } as EnvironmentThreadShell["runtime"],
        }),
        makeThreadShell("alpha", "t-archived", {
          archivedAt: "2026-12-17T11:30:00.000Z",
          hasPendingApprovals: true,
        }),
      ],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });

    expect(model.pinnedItems[0]?.dot).toBeNull();
    expect(model.pinnedItems[0]?.activeThreadCount).toBe(0);
    expect(model.activeItems).toHaveLength(0);
    expect(model.hiddenCount).toBe(1);
  });

  it("keeps idle unpinned projects in overflow so only pinned and active projects occupy the strip", () => {
    const groups = Array.from({ length: 9 }, (_, index) =>
      makeProjectSnapshot(`project-${index + 1}`),
    );
    const model = buildSidebarProjectStrip({
      scopeGroups: groups,
      projectScopeKeys: [],
      threads: [makeThreadShell("project-3", "t-open")],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });

    expect(model.pinnedItems).toHaveLength(0);
    expect(model.activeItems.map((item) => item.group.displayName)).toEqual(["project-3"]);
    expect(model.hiddenCount).toBe(8);
  });

  it("keeps pinned tiles in stable order while sorting unpinned active tiles by urgency and recency", () => {
    const pinnedFirst = makeProjectSnapshot("pinned-first", { pinned: true });
    const pinnedSecond = makeProjectSnapshot("pinned-second", { pinned: true });
    const workingProj = makeProjectSnapshot("working-proj");
    const doneProj = makeProjectSnapshot("done-proj");
    const failedProj = makeProjectSnapshot("failed-proj");
    const attentionProj = makeProjectSnapshot("attention-proj");
    const idleVisitedProj = makeProjectSnapshot("idle-visited-proj");

    const model = buildSidebarProjectStrip({
      scopeGroups: [
        pinnedFirst,
        pinnedSecond,
        idleVisitedProj,
        workingProj,
        doneProj,
        failedProj,
        attentionProj,
      ],
      projectScopeKeys: [],
      threads: [
        // Second pinned project gets attention, yet pinned order must not change.
        makeThreadShell("pinned-second", "t-pinned-attn", { hasPendingApprovals: true }),
        makeThreadShell("idle-visited-proj", "t-visited", {
          updatedAt: "2026-12-17T11:10:00.000Z",
          lastVisitedAt: "2026-12-17T11:50:00.000Z",
        }),
        makeThreadShell("working-proj", "t-working", {
          updatedAt: "2026-12-17T11:55:00.000Z",
          runtime: { status: "running", updatedAt: NOW } as EnvironmentThreadShell["runtime"],
        }),
        makeThreadShell("done-proj", "t-done", {
          updatedAt: "2026-12-17T11:40:00.000Z",
          lastVisitedAt: "2026-12-17T10:00:00.000Z",
          latestRun: {
            status: "completed",
            completedAt: "2026-12-17T11:40:00.000Z",
          } as EnvironmentThreadShell["latestRun"],
        }),
        makeThreadShell("failed-proj", "t-failed", {
          updatedAt: "2026-12-17T11:30:00.000Z",
          lastVisitedAt: "2026-12-17T10:00:00.000Z",
          runtime: {
            status: "failed",
            updatedAt: "2026-12-17T11:30:00.000Z",
          } as EnvironmentThreadShell["runtime"],
          latestRun: {
            status: "failed",
            completedAt: "2026-12-17T11:30:00.000Z",
          } as EnvironmentThreadShell["latestRun"],
        }),
        makeThreadShell("attention-proj", "t-attn", {
          updatedAt: "2026-12-17T11:20:00.000Z",
          hasPendingApprovals: true,
        }),
      ],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });

    expect(model.pinnedItems.map((item) => item.group.displayName)).toEqual([
      "pinned-first",
      "pinned-second",
    ]);
    expect(model.activeItems.map((item) => item.group.displayName)).toEqual([
      "attention-proj",
      "failed-proj",
      "done-proj",
      "working-proj",
      "idle-visited-proj",
    ]);
  });

  it("counts multiple Done threads per project and keeps unread above working", () => {
    const alpha = makeProjectSnapshot("alpha", { pinned: true });
    const tDone1 = makeThreadShell("alpha", "t-done-1", {
      updatedAt: "2026-12-17T11:40:00.000Z",
      lastVisitedAt: "2026-12-17T10:00:00.000Z",
      latestRun: {
        status: "completed",
        completedAt: "2026-12-17T11:40:00.000Z",
      } as EnvironmentThreadShell["latestRun"],
    });
    const tDone2 = makeThreadShell("alpha", "t-done-2", {
      updatedAt: "2026-12-17T11:50:00.000Z",
      lastVisitedAt: "2026-12-17T10:00:00.000Z",
      latestRun: {
        status: "completed",
        completedAt: "2026-12-17T11:50:00.000Z",
      } as EnvironmentThreadShell["latestRun"],
    });
    const tWorking = makeThreadShell("alpha", "t-working", {
      updatedAt: "2026-12-17T11:55:00.000Z",
      runtime: { status: "running", updatedAt: NOW } as EnvironmentThreadShell["runtime"],
    });

    const beforeVisit = buildSidebarProjectStrip({
      scopeGroups: [alpha],
      projectScopeKeys: [alpha.projectKey],
      threads: [tDone1, tDone2, tWorking],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });
    expect(beforeVisit.pinnedItems[0]?.dot).toBe("unread");
    expect(beforeVisit.pinnedItems[0]?.dotCount).toBe(2);

    // Visiting one Done thread leaves the remaining Done thread counted and green.
    const afterOneVisit = buildSidebarProjectStrip({
      scopeGroups: [alpha],
      projectScopeKeys: [alpha.projectKey],
      threads: [tDone1, { ...tDone2, lastVisitedAt: "2026-12-17T11:55:00.000Z" }, tWorking],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
      localLastVisitedAtById: {},
    });
    expect(afterOneVisit.pinnedItems[0]?.dot).toBe("unread");
    expect(afterOneVisit.pinnedItems[0]?.dotCount).toBe(1);
  });
});

describe("resolveProjectTileTargetThread", () => {
  it("prioritizes attention, then unread, then last visited, then most recently updated, and stays put if already in project", () => {
    const alpha = makeProjectSnapshot("alpha");
    const beta = makeProjectSnapshot("beta");

    const tOldUpdated = makeThreadShell("alpha", "t-old", {
      updatedAt: "2026-12-17T09:00:00.000Z",
      lastVisitedAt: "2026-12-17T11:50:00.000Z",
    });
    const tRecentUpdated = makeThreadShell("alpha", "t-recent", {
      updatedAt: "2026-12-17T11:30:00.000Z",
      lastVisitedAt: "2026-12-17T11:30:00.000Z",
    });
    const tUnread = makeThreadShell("alpha", "t-unread", {
      updatedAt: "2026-12-17T11:40:00.000Z",
      lastVisitedAt: "2026-12-17T08:00:00.000Z",
      latestRun: {
        status: "completed",
        completedAt: "2026-12-17T11:40:00.000Z",
      } as EnvironmentThreadShell["latestRun"],
    });
    const tAttention = makeThreadShell("alpha", "t-attn", {
      updatedAt: "2026-12-17T11:00:00.000Z",
      hasPendingApprovals: true,
    });
    const betaThread = makeThreadShell("beta", "t-beta");
    const betaRef = scopeThreadRef(ENV_ID, betaThread.id);

    // 1. Attention wins over unread & visited.
    expect(
      resolveProjectTileTargetThread({
        group: alpha,
        threads: [tOldUpdated, tRecentUpdated, tUnread, tAttention, betaThread],
        delegatedUnderParent: new Set(),
        snoozeNow: NOW,
        localLastVisitedAtById: {},
        activeThreadRef: betaRef,
      }),
    ).toEqual(scopeThreadRef(ENV_ID, tAttention.id));

    // 2. Unread (done) wins over visited.
    expect(
      resolveProjectTileTargetThread({
        group: alpha,
        threads: [tOldUpdated, tRecentUpdated, tUnread, betaThread],
        delegatedUnderParent: new Set(),
        snoozeNow: NOW,
        localLastVisitedAtById: {},
        activeThreadRef: betaRef,
      }),
    ).toEqual(scopeThreadRef(ENV_ID, tUnread.id));

    // 3. Last visited wins over merely more recently updated (Arc Space memory).
    expect(
      resolveProjectTileTargetThread({
        group: alpha,
        threads: [tOldUpdated, tRecentUpdated, betaThread],
        delegatedUnderParent: new Set(),
        snoozeNow: NOW,
        localLastVisitedAtById: {},
        activeThreadRef: betaRef,
      }),
    ).toEqual(scopeThreadRef(ENV_ID, tOldUpdated.id));

    // 4. Stays on current thread when already inside the clicked project.
    expect(
      resolveProjectTileTargetThread({
        group: alpha,
        threads: [tOldUpdated, tAttention],
        delegatedUnderParent: new Set(),
        snoozeNow: NOW,
        localLastVisitedAtById: {},
        activeThreadRef: scopeThreadRef(ENV_ID, tOldUpdated.id),
      }),
    ).toBeNull();

    // 5. Empty project returns null.
    expect(
      resolveProjectTileTargetThread({
        group: beta,
        threads: [tOldUpdated],
        delegatedUnderParent: new Set(),
        snoozeNow: NOW,
        localLastVisitedAtById: {},
        activeThreadRef: null,
      }),
    ).toBeNull();
  });
});

describe("collectProjectTriageThreads", () => {
  it("splits visible non-settled project threads into open and snoozed while ignoring other projects", () => {
    const alpha = makeProjectSnapshot("alpha");
    const openA = makeThreadShell("alpha", "t-open");
    const snoozedA = makeThreadShell("alpha", "t-snoozed", {
      snoozedAt: "2026-12-17T11:00:00.000Z",
      snoozedUntil: "2026-12-18T12:00:00.000Z",
    });
    const settledA = makeThreadShell("alpha", "t-settled", { settledOverride: "settled" });
    const archivedA = makeThreadShell("alpha", "t-archived", {
      archivedAt: "2026-12-17T11:30:00.000Z",
    });
    const openB = makeThreadShell("beta", "t-beta");

    const result = collectProjectTriageThreads({
      group: alpha,
      threads: [openA, snoozedA, settledA, archivedA, openB],
      delegatedUnderParent: new Set(),
      snoozeNow: NOW,
    });

    expect(result.openThreads.map((t) => t.id)).toEqual([openA.id]);
    expect(result.snoozedThreads.map((t) => t.id)).toEqual([snoozedA.id]);
  });
});

describe("buildAllViewProjectGroups", () => {
  it("groups active threads by project, omits empty projects, and mirrors mini-grid ordering", () => {
    const pinnedA = makeProjectSnapshot("pinned-a", { pinned: true });
    const pinnedEmpty = makeProjectSnapshot("pinned-empty", { pinned: true });
    const workingB = makeProjectSnapshot("working-b");
    const doneC = makeProjectSnapshot("done-c");
    const idleD = makeProjectSnapshot("idle-d");

    const tPinned = makeThreadShell("pinned-a", "t-pinned", {
      updatedAt: "2026-12-17T10:00:00.000Z",
    });
    const tWorking = makeThreadShell("working-b", "t-working", {
      updatedAt: "2026-12-17T11:55:00.000Z",
      runtime: { status: "running", updatedAt: NOW } as EnvironmentThreadShell["runtime"],
    });
    const tDone1 = makeThreadShell("done-c", "t-done-1", {
      updatedAt: "2026-12-17T11:30:00.000Z",
      lastVisitedAt: "2026-12-17T09:00:00.000Z",
      latestRun: {
        status: "completed",
        completedAt: "2026-12-17T11:30:00.000Z",
      } as EnvironmentThreadShell["latestRun"],
    });
    const tDone2 = makeThreadShell("done-c", "t-done-2", {
      updatedAt: "2026-12-17T11:40:00.000Z",
      lastVisitedAt: "2026-12-17T09:00:00.000Z",
      latestRun: {
        status: "completed",
        completedAt: "2026-12-17T11:40:00.000Z",
      } as EnvironmentThreadShell["latestRun"],
    });
    const tIdle = makeThreadShell("idle-d", "t-idle", {
      updatedAt: "2026-12-17T11:20:00.000Z",
    });

    const groups = buildAllViewProjectGroups({
      scopeGroups: [pinnedA, pinnedEmpty, idleD, workingB, doneC],
      activeThreads: [tWorking, tDone2, tDone1, tIdle, tPinned],
    });

    expect(groups.map((entry) => entry.group.displayName)).toEqual([
      "pinned-a",
      "done-c",
      "working-b",
      "idle-d",
    ]);
    expect(groups[1]?.dot).toBe("unread");
    expect(groups[1]?.dotCount).toBe(2);
    expect(groups[1]?.threads.map((t) => t.id)).toEqual([tDone2.id, tDone1.id]);
  });
});
