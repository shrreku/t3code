import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { buildSidebarProjectStrip } from "./SidebarProjectStrip.logic";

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
      status: "idle",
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
});
