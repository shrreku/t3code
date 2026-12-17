import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";
import type { ContextMenuSource } from "@t3tools/contracts";
import { msg, plural, part, T, useGT, useMessages, Var } from "gt-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { contextMenuSourceOf } from "~/contextMenuSource";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { textDirection } from "~/textDirection";
import { useUiStateStore } from "~/uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  buildSidebarProjectStrip,
  type SidebarProjectStripItem,
} from "./SidebarProjectStrip.logic";

const STRIP_DOT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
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
  readonly onSetProjectScopeKeys: (keys: readonly string[]) => void;
  readonly onToggleProjectScopeKey: (key: string) => void;
  readonly onProjectContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly onOpenAllProjects: () => void;
}

function handleToolbarKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
  if (
    event.key !== "ArrowLeft" &&
    event.key !== "ArrowRight" &&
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
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = buttons.length - 1;

  event.preventDefault();
  buttons[nextIndex]?.focus();
}

function StripProjectButton(props: {
  readonly item: SidebarProjectStripItem;
  readonly showExpandedLabel: boolean;
  readonly onClick: (event: ReactMouseEvent<HTMLButtonElement>, projectKey: string) => void;
  readonly onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { item, showExpandedLabel } = props;
  const { group, isSelected, dot, activeThreadCount } = item;

  const statusText = dot ? m(STRIP_DOT_STATUS_LABEL[dot]) : null;
  const countText =
    activeThreadCount > 0
      ? gt`${plural({ count: activeThreadCount }, { one: part`${{ count: activeThreadCount }} active thread`, other: part`${{ count: activeThreadCount }} active threads` })}`
      : null;
  const subtitle = [statusText, countText].filter(Boolean).join(" · ");

  return (
    <SharedTooltipTrigger
      label={
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{group.displayName}</span>
          {subtitle ? <span className="text-muted-foreground">{subtitle}</span> : null}
          <span className="text-muted-foreground">
            <T>Click to filter · Shift+click to multi-select</T>
          </span>
        </span>
      }
      render={
        <button
          type="button"
          data-testid="sidebar-project-strip-item"
          data-project-key={group.projectKey}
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
            "relative flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md outline-none select-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            showExpandedLabel ? "max-w-36 px-2" : "w-7 px-1",
            isSelected
              ? "bg-sidebar-row-active text-sidebar-foreground shadow-2xs ring-1 ring-inset ring-sidebar-border/80"
              : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
          )}
        />
      }
    >
      <span className="relative flex shrink-0">
        <ProjectFavicon
          project={group}
          fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
          className="size-4 shrink-0"
          defer
        />
        {dot ? (
          <span
            aria-hidden
            data-testid="sidebar-project-strip-dot"
            data-dot-kind={dot}
            className={cn(
              "pointer-events-none absolute -top-0.5 -right-0.5 size-1.5 rounded-full ring-2 ring-sidebar",
              STRIP_DOT_CLASS_NAME[dot],
            )}
          />
        ) : null}
      </span>
      {showExpandedLabel ? (
        <span
          className="min-w-0 truncate text-xs font-medium"
          dir={textDirection(group.displayName)}
        >
          {group.displayName}
        </span>
      ) : null}
    </SharedTooltipTrigger>
  );
}

/**
 * Always-visible horizontal strip for one-click project filtering in the sidebar header.
 * Keeps pinned projects in stable slots on the left and auto-surfaces active or attention
 * projects beside them, while reusing the existing sidebar project scope state.
 */
export function SidebarProjectStrip({
  scopeGroups,
  projectScopeKeys,
  threads,
  delegatedUnderParent,
  snoozeNow,
  onSetProjectScopeKeys,
  onToggleProjectScopeKey,
  onProjectContextMenu,
  onOpenAllProjects,
}: SidebarProjectStripProps) {
  const gt = useGT();
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);

  const model = buildSidebarProjectStrip({
    scopeGroups,
    projectScopeKeys,
    threads,
    delegatedUnderParent,
    snoozeNow,
    localLastVisitedAtById,
  });

  if (model.pinnedItems.length === 0 && model.activeItems.length === 0) {
    return null;
  }

  const allSelected = projectScopeKeys.length === 0;
  const singleSelectedKey = projectScopeKeys.length === 1 ? projectScopeKeys[0] : null;
  const showDivider = model.pinnedItems.length > 0 && model.activeItems.length > 0;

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
  };

  return (
    <div
      role="toolbar"
      aria-label={gt`Project filter strip`}
      data-testid="sidebar-project-strip"
      onKeyDown={handleToolbarKeyDown}
      className="mt-1.5 flex items-center gap-1"
    >
      <SharedTooltipTrigger
        label={gt`Show threads from all projects`}
        render={
          <button
            type="button"
            data-testid="sidebar-project-strip-all"
            aria-pressed={allSelected}
            onClick={() => onSetProjectScopeKeys([])}
            className={cn(
              "flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-medium outline-none select-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              allSelected
                ? "bg-sidebar-row-active text-sidebar-foreground shadow-2xs ring-1 ring-inset ring-sidebar-border/80"
                : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
            )}
          />
        }
      >
        <T context="sidebar project strip all filter">All</T>
      </SharedTooltipTrigger>

      <ScrollArea
        scrollFade
        scrollFadePadding={false}
        hideScrollbars
        chainVerticalScroll
        focusRing={false}
        className="h-7 min-w-0 flex-1"
        onWheel={(event) => {
          const viewport = event.currentTarget.querySelector<HTMLElement>(
            '[data-slot="scroll-area-viewport"]',
          );
          if (!viewport || viewport.scrollWidth <= viewport.clientWidth) return;
          if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
          viewport.scrollLeft += event.deltaY;
        }}
      >
        <div className="flex w-max items-center gap-1">
          {model.pinnedItems.map((item) => (
            <StripProjectButton
              key={item.group.projectKey}
              item={item}
              showExpandedLabel={singleSelectedKey === item.group.projectKey}
              onClick={handleProjectClick}
              onContextMenu={onProjectContextMenu}
            />
          ))}
          {showDivider ? (
            <span
              aria-hidden
              data-testid="sidebar-project-strip-divider"
              className="mx-0.5 h-3.5 w-px shrink-0 bg-sidebar-border/80"
            />
          ) : null}
          {model.activeItems.map((item) => (
            <StripProjectButton
              key={item.group.projectKey}
              item={item}
              showExpandedLabel={singleSelectedKey === item.group.projectKey}
              onClick={handleProjectClick}
              onContextMenu={onProjectContextMenu}
            />
          ))}
        </div>
      </ScrollArea>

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
              className="relative flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5 text-2xs font-medium tabular-nums text-sidebar-muted-foreground outline-none select-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
          }
        >
          +{model.hiddenCount}
          {model.overflowDot ? (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute top-0.5 right-0.5 size-1.5 rounded-full ring-2 ring-sidebar",
                STRIP_DOT_CLASS_NAME[model.overflowDot],
              )}
            />
          ) : null}
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
}
