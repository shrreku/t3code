import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";
import type { ContextMenuSource, ScopedThreadRef } from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { msg, plural, part, T, useGT, useMessages, Var } from "gt-react";
import { CheckIcon, XIcon } from "lucide-react";
import {
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { contextMenuSourceOf } from "~/contextMenuSource";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { textDirection } from "~/textDirection";
import { useUiStateStore } from "~/uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import type { SnoozePreset } from "../Sidebar.snooze";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ProjectSnoozeMenuButton } from "./SidebarProjectGroupSection";
import {
  buildSidebarProjectStrip,
  resolveProjectTileTargetThread,
  type SidebarProjectStripItem,
} from "./SidebarProjectStrip.logic";

const STRIP_DOT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info animate-pulse motion-reduce:animate-none",
};

const STRIP_COUNT_BADGE_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning text-zinc-950",
  failed: "bg-error text-white",
  unread: "bg-success text-white",
  working: "bg-info text-white",
};

const TILE_STATUS_TINT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "border-warning/60 bg-warning/10 hover:border-warning/80 hover:bg-warning/15",
  failed: "border-error/60 bg-error/10 hover:border-error/80 hover:bg-error/15",
  unread: "border-success/55 bg-success/10 hover:border-success/80 hover:bg-success/15",
  working: "border-info/45 hover:border-info/70",
};

const SELECTED_TILE_STATUS_TINT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention:
    "border-warning/80 bg-warning/15 text-sidebar-foreground shadow-xs ring-1 ring-inset ring-warning/35",
  failed:
    "border-error/80 bg-error/15 text-sidebar-foreground shadow-xs ring-1 ring-inset ring-error/35",
  unread:
    "border-success/75 bg-success/15 text-sidebar-foreground shadow-xs ring-1 ring-inset ring-success/30",
  working:
    "border-info/70 bg-sidebar-row-active text-sidebar-foreground shadow-xs ring-1 ring-inset ring-info/30",
};

const STRIP_DOT_STATUS_LABEL = {
  attention: msg({ context: "project strip status tooltip" })`Needs you`,
  failed: msg({ context: "project strip status tooltip" })`Failed`,
  unread: msg({ context: "project strip status tooltip" })`Done`,
  working: msg({ context: "project strip status tooltip" })`Working`,
} as const;

const STRIP_DOT_SR_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

export interface SidebarProjectStripProps {
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  readonly projectScopeKeys: readonly string[];
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly snoozeNow: string;
  readonly activeThreadRef?: ScopedThreadRef | null | undefined;
  readonly timestampFormat?: TimestampFormat | undefined;
  readonly canSettleProject?: ((group: SidebarProjectSnapshot) => boolean) | undefined;
  readonly canSnoozeProject?: ((group: SidebarProjectSnapshot) => boolean) | undefined;
  readonly onSetProjectScopeKeys: (keys: readonly string[]) => void;
  readonly onToggleProjectScopeKey: (key: string) => void;
  readonly onOpenThread?: ((threadRef: ScopedThreadRef) => void) | undefined;
  readonly onSettleProject?: ((group: SidebarProjectSnapshot) => void) | undefined;
  readonly onSnoozeProject?:
    | ((group: SidebarProjectSnapshot, preset: Pick<SnoozePreset, "snoozedUntil">) => void)
    | undefined;
  readonly onProjectContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly onOpenAllProjects: () => void;
}

function handleGridKeyDown(event: ReactKeyboardEvent<HTMLElement>, columns: number) {
  if (
    event.key !== "ArrowLeft" &&
    event.key !== "ArrowRight" &&
    event.key !== "ArrowUp" &&
    event.key !== "ArrowDown" &&
    event.key !== "Home" &&
    event.key !== "End"
  ) {
    return;
  }
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) return;
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
  ];
  const currentIndex = buttons.indexOf(target);
  if (currentIndex === -1 || buttons.length === 0) return;

  let nextIndex = currentIndex;
  if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % buttons.length;
  else if (event.key === "ArrowLeft")
    nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
  else if (event.key === "ArrowDown") {
    const candidate = currentIndex + columns;
    nextIndex = candidate < buttons.length ? candidate : currentIndex;
  } else if (event.key === "ArrowUp") {
    const candidate = currentIndex - columns;
    nextIndex = candidate >= 0 ? candidate : currentIndex;
  } else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = buttons.length - 1;

  event.preventDefault();
  buttons[nextIndex]?.focus();
}

function ArcProjectTile(props: {
  readonly item: SidebarProjectStripItem;
  readonly onClick: (event: ReactMouseEvent<HTMLButtonElement>, projectKey: string) => void;
  readonly onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { item } = props;
  const { group, isSelected, isPinned, dot, dotCount, activeThreadCount } = item;

  const statusText = dot
    ? dotCount > 1
      ? `${m(STRIP_DOT_STATUS_LABEL[dot])} (${dotCount})`
      : m(STRIP_DOT_STATUS_LABEL[dot])
    : null;
  const countText =
    activeThreadCount > 0
      ? gt`${plural({ count: activeThreadCount }, { one: part`${{ count: activeThreadCount }} active thread`, other: part`${{ count: activeThreadCount }} active threads` })}`
      : null;
  const pinnedText = isPinned ? gt`Pinned` : null;
  const subtitle = [pinnedText, statusText, countText].filter(Boolean).join(" · ");

  return (
    <SharedTooltipTrigger
      label={
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{group.displayName}</span>
          {subtitle ? <span className="text-muted-foreground">{subtitle}</span> : null}
          <span className="text-muted-foreground">
            <T>Click to open & filter · Shift+click to multi-select</T>
          </span>
        </span>
      }
      render={
        <button
          type="button"
          data-testid="sidebar-project-strip-item"
          data-project-key={group.projectKey}
          data-pinned={isPinned ? "true" : "false"}
          aria-pressed={isSelected}
          aria-label={dot ? `${group.displayName}${m(STRIP_DOT_SR_LABEL[dot])}` : group.displayName}
          onClick={(event) => props.onClick(event, group.projectKey)}
          onContextMenu={(event) => {
            event.preventDefault();
            props.onContextMenu(
              group,
              { x: event.clientX, y: event.clientY },
              contextMenuSourceOf(event),
            );
          }}
          className={cn(
            "relative flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border outline-none select-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-95 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            isSelected
              ? dot
                ? SELECTED_TILE_STATUS_TINT_CLASS_NAME[dot]
                : "border-sidebar-foreground/25 bg-sidebar-row-active text-sidebar-foreground shadow-xs ring-1 ring-inset ring-sidebar-foreground/10"
              : isPinned
                ? cn(
                    "border-sidebar-border/50 bg-sidebar-control-surface/85 text-sidebar-foreground shadow-2xs hover:border-sidebar-border/80 hover:bg-sidebar-row-hover",
                    dot ? TILE_STATUS_TINT_CLASS_NAME[dot] : null,
                  )
                : cn(
                    "border-dashed border-sidebar-border/55 bg-sidebar-control-surface/35 text-sidebar-muted-foreground hover:border-solid hover:border-sidebar-border/80 hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
                    dot ? TILE_STATUS_TINT_CLASS_NAME[dot] : null,
                  ),
          )}
        />
      }
    >
      <ProjectFavicon
        project={group}
        fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
        className="size-5 shrink-0"
        defer
      />
      {dot ? (
        dotCount > 1 ? (
          <span
            aria-hidden
            data-testid="sidebar-project-strip-dot"
            data-dot-kind={dot}
            data-dot-count={dotCount}
            className={cn(
              "pointer-events-none absolute top-1 right-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-3xs leading-none font-semibold tabular-nums ring-2",
              isSelected ? "ring-sidebar-row-active" : "ring-sidebar-control-surface",
              STRIP_COUNT_BADGE_CLASS_NAME[dot],
            )}
          >
            {dotCount > 9 ? "9+" : dotCount}
          </span>
        ) : (
          <span
            aria-hidden
            data-testid="sidebar-project-strip-dot"
            data-dot-kind={dot}
            data-dot-count={dotCount}
            className={cn(
              "pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2",
              isSelected ? "ring-sidebar-row-active" : "ring-sidebar-control-surface",
              STRIP_DOT_CLASS_NAME[dot],
            )}
          />
        )
      ) : null}
    </SharedTooltipTrigger>
  );
}

/**
 * Arc-style favorites mini-grid for one-click project filtering in the sidebar header.
 * Keeps pinned projects in stable solid tiles first, auto-surfaces active or attention
 * projects in subtle dashed tiles beside them, and preserves exact slot positions on click.
 */
export function SidebarProjectStrip({
  scopeGroups,
  projectScopeKeys,
  threads,
  delegatedUnderParent,
  snoozeNow,
  activeThreadRef = null,
  timestampFormat = "locale",
  canSettleProject,
  canSnoozeProject,
  onSetProjectScopeKeys,
  onToggleProjectScopeKey,
  onOpenThread,
  onSettleProject,
  onSnoozeProject,
  onProjectContextMenu,
  onOpenAllProjects,
}: SidebarProjectStripProps) {
  const gt = useGT();
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const [filterBarSnoozeOpenRaw, setFilterBarSnoozeOpen] = useState(false);

  const model = buildSidebarProjectStrip({
    scopeGroups,
    projectScopeKeys,
    threads,
    delegatedUnderParent,
    snoozeNow,
    localLastVisitedAtById,
  });

  const visibleItems = [...model.pinnedItems, ...model.activeItems];
  const singleSelectedKey = projectScopeKeys.length === 1 ? projectScopeKeys[0] : null;
  const selectedGroups = scopeGroups.filter((group) => projectScopeKeys.includes(group.projectKey));
  const soleSelectedGroup = selectedGroups.length === 1 ? (selectedGroups[0] ?? null) : null;
  const showFilterBarSnooze =
    soleSelectedGroup !== null &&
    onSnoozeProject !== undefined &&
    (canSnoozeProject?.(soleSelectedGroup) ?? false);
  const showFilterBarSettle =
    soleSelectedGroup !== null &&
    onSettleProject !== undefined &&
    (canSettleProject?.(soleSelectedGroup) ?? false);
  if (filterBarSnoozeOpenRaw && !showFilterBarSnooze) setFilterBarSnoozeOpen(false);
  const filterBarSnoozeOpen = filterBarSnoozeOpenRaw && showFilterBarSnooze;

  if (visibleItems.length === 0) {
    return null;
  }
  const totalCells = visibleItems.length + (model.hiddenCount > 0 ? 1 : 0);
  const columns = totalCells <= 2 ? 2 : totalCells === 3 ? 3 : 4;
  const gridColsClassName =
    columns === 2 ? "grid-cols-2" : columns === 3 ? "grid-cols-3" : "grid-cols-4";

  const handleProjectClick = (event: ReactMouseEvent<HTMLButtonElement>, projectKey: string) => {
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      onToggleProjectScopeKey(projectKey);
      return;
    }
    if (singleSelectedKey === projectKey) {
      onSetProjectScopeKeys([]);
      return;
    }
    onSetProjectScopeKeys([projectKey]);
    if (!onOpenThread) return;
    const clickedGroup = scopeGroups.find((group) => group.projectKey === projectKey);
    if (!clickedGroup) return;
    const targetThreadRef = resolveProjectTileTargetThread({
      group: clickedGroup,
      threads,
      delegatedUnderParent,
      snoozeNow,
      localLastVisitedAtById,
      activeThreadRef,
    });
    if (targetThreadRef !== null) {
      onOpenThread(targetThreadRef);
    }
  };

  return (
    <div data-testid="sidebar-project-strip" className="mt-2 flex flex-col gap-1.5">
      <div
        role="toolbar"
        aria-label={gt`Project quick-switch grid`}
        data-testid="sidebar-project-grid"
        data-columns={columns}
        onKeyDown={(event) => handleGridKeyDown(event, columns)}
        className={cn("grid max-h-36 gap-1.5 overflow-y-auto", gridColsClassName)}
      >
        {visibleItems.map((item) => (
          <ArcProjectTile
            key={item.group.projectKey}
            item={item}
            onClick={handleProjectClick}
            onContextMenu={onProjectContextMenu}
          />
        ))}

        {model.hiddenCount > 0 ? (
          <SharedTooltipTrigger
            label={
              <T>
                Show all <Var>{scopeGroups.length}</Var> projects
              </T>
            }
            render={
              <button
                type="button"
                data-testid="sidebar-project-strip-overflow"
                aria-label={gt`${plural({ count: model.hiddenCount }, { one: part`${{ count: model.hiddenCount }} more project`, other: part`${{ count: model.hiddenCount }} more projects` })}`}
                onClick={onOpenAllProjects}
                className="relative flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border border-dashed border-sidebar-border/55 bg-transparent text-xs font-medium tabular-nums text-sidebar-muted-foreground outline-none select-none transition-colors hover:border-solid hover:border-sidebar-border/80 hover:bg-sidebar-row-hover hover:text-sidebar-foreground active:scale-95 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          >
            +{model.hiddenCount}
            {model.overflowDot ? (
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2 ring-sidebar",
                  STRIP_DOT_CLASS_NAME[model.overflowDot],
                )}
              />
            ) : null}
          </SharedTooltipTrigger>
        ) : null}
      </div>

      {selectedGroups.length > 0 ? (
        <div
          data-testid="sidebar-project-strip-filter-bar"
          className="flex items-center justify-between gap-2 rounded-lg bg-sidebar-control-surface/60 px-2 py-1 text-xs text-sidebar-muted-foreground"
        >
          <span
            className="min-w-0 truncate font-medium text-sidebar-foreground"
            dir={
              selectedGroups.length === 1 && selectedGroups[0]
                ? textDirection(selectedGroups[0].displayName)
                : undefined
            }
          >
            {selectedGroups.length === 1 && selectedGroups[0]
              ? selectedGroups[0].displayName
              : gt`${plural({ count: selectedGroups.length }, { one: part`${{ count: selectedGroups.length }} project`, other: part`${{ count: selectedGroups.length }} projects` })}`}
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            {showFilterBarSnooze && soleSelectedGroup && onSnoozeProject ? (
              <ProjectSnoozeMenuButton
                projectName={soleSelectedGroup.displayName}
                environmentId={soleSelectedGroup.environmentId}
                timestampFormat={timestampFormat}
                open={filterBarSnoozeOpen}
                onOpenChange={setFilterBarSnoozeOpen}
                onSnooze={(preset) => onSnoozeProject(soleSelectedGroup, preset)}
                testId="sidebar-project-strip-filter-snooze"
              />
            ) : null}
            {showFilterBarSettle && soleSelectedGroup && onSettleProject ? (
              <SharedTooltipTrigger
                render={
                  <button
                    type="button"
                    data-testid="sidebar-project-strip-filter-settle"
                    aria-label={gt`Settle ${{ project: soleSelectedGroup.displayName }}`}
                    onClick={() => onSettleProject(soleSelectedGroup)}
                    className="inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground outline-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  />
                }
                label={
                  <T>
                    Settle <Var>{soleSelectedGroup.displayName}</Var>
                  </T>
                }
              >
                <CheckIcon aria-hidden className="size-3" />
              </SharedTooltipTrigger>
            ) : null}
            <button
              type="button"
              data-testid="sidebar-project-strip-all"
              onClick={() => onSetProjectScopeKeys([])}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-sidebar-muted-foreground outline-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <XIcon aria-hidden className="size-3" />
              <T context="sidebar project strip all filter">All</T>
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
