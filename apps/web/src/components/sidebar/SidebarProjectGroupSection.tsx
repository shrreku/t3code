import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";
import type { ContextMenuSource, EnvironmentId } from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { CheckIcon, ChevronDownIcon, ClockIcon, PlusIcon } from "lucide-react";
import { memo, type ReactNode, useState } from "react";

import { contextMenuSourceOf } from "~/contextMenuSource";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { textDirection } from "~/textDirection";
import { useUiStateStore } from "~/uiStateStore";
import { requestCustomSnooze } from "../customSnoozeDialogStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { pickSnoozePreset, resolveSnoozePresets, type SnoozePreset } from "../Sidebar.snooze";
import { Menu, MenuItem, MenuItemDetail, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { resolveStripDotSummary } from "./SidebarProjectStrip.logic";

// Projects with more than 3 visible active threads get a bounded internal scroller so one busy
// project never pushes other projects off-screen in the "All" view.
const ALL_PROJECT_GROUP_SCROLL_THRESHOLD = 3;

const GROUP_DOT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info animate-pulse motion-reduce:animate-none",
};

const GROUP_COUNT_BADGE_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning/15 text-warning-foreground",
  failed: "bg-error/15 text-error-foreground",
  unread: "bg-success/15 text-success-foreground",
  working: "bg-info/15 text-info-foreground",
};

const GROUP_DOT_SR_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

export function sidebarAllProjectRowId(projectKey: string): string {
  return `all-project:${projectKey}`;
}

export function ProjectSnoozeMenuButton(props: {
  readonly projectName: string;
  readonly environmentId: EnvironmentId;
  readonly timestampFormat: TimestampFormat;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSnooze: (preset: Pick<SnoozePreset, "snoozedUntil">) => void;
  readonly buttonClassName?: string | undefined;
  readonly actionForRowId?: string | undefined;
  readonly testId?: string | undefined;
}) {
  const {
    projectName,
    environmentId,
    timestampFormat,
    open,
    onOpenChange,
    onSnooze,
    buttonClassName,
    actionForRowId,
    testId,
  } = props;
  const gt = useGT();
  const messages = useMessages();
  const presets = open
    ? // oxlint-disable-next-line react/purity -- Presets are resolved only while the menu is open, so each opening reads a fresh time.
      resolveSnoozePresets(new Date(), timestampFormat, environmentId, messages)
    : [];

  return (
    <Menu open={open} onOpenChange={onOpenChange}>
      <SharedTooltipTrigger
        render={
          <MenuTrigger
            render={
              <button
                type="button"
                data-testid={testId}
                data-sidebar-action-for={actionForRowId}
                aria-label={gt`Snooze ${{ project: projectName }}`}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                className={cn(
                  "inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground outline-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  buttonClassName,
                )}
              />
            }
          />
        }
        label={
          <T>
            Snooze <Var>{projectName}</Var>
          </T>
        }
      >
        <ClockIcon aria-hidden className="size-3" />
      </SharedTooltipTrigger>
      <MenuPopup side="bottom" align="end">
        {presets.map((preset) => (
          <MenuItem
            key={preset.id}
            onClick={(event) => {
              event.stopPropagation();
              const picked = pickSnoozePreset(
                presets,
                preset.id,
                timestampFormat,
                environmentId,
                messages,
              );
              if (picked) onSnooze(picked);
            }}
          >
            {preset.label}
            <MenuItemDetail>{preset.whenLabel}</MenuItemDetail>
          </MenuItem>
        ))}
        {presets.length > 0 ? <MenuSeparator /> : null}
        <MenuItem
          onClick={(event) => {
            event.stopPropagation();
            void requestCustomSnooze().then((choice) => {
              if (choice) onSnooze(choice);
            });
          }}
        >
          <T>Custom…</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/**
 * Collapsible project section for the sidebar's "All" view.
 * Renders full thread cards grouped under a compact project header, with internal vertical
 * scrolling once a project holds more than a few threads so no single project floods the sidebar.
 */
export const SidebarProjectGroupSection = memo(function SidebarProjectGroupSection(props: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly visibleThreadCount: number;
  readonly collapsed: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly canSettle: boolean;
  readonly canSnooze: boolean;
  readonly onToggleCollapse: (group: SidebarProjectSnapshot) => void;
  readonly onNewThread: (group: SidebarProjectSnapshot) => void;
  readonly onSettleProject: (group: SidebarProjectSnapshot) => void;
  readonly onSnoozeProject: (
    group: SidebarProjectSnapshot,
    preset: Pick<SnoozePreset, "snoozedUntil">,
  ) => void;
  readonly onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const {
    group,
    threads,
    visibleThreadCount,
    collapsed,
    timestampFormat,
    canSettle,
    canSnooze,
    onToggleCollapse,
    onNewThread,
    onSettleProject,
    onSnoozeProject,
    onContextMenu,
    children,
  } = props;
  const [snoozeMenuOpenRaw, setSnoozeMenuOpen] = useState(false);
  if (snoozeMenuOpenRaw && !canSnooze) setSnoozeMenuOpen(false);
  const snoozeMenuOpen = snoozeMenuOpenRaw && canSnooze;

  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const { dot, dotCount } = resolveStripDotSummary(threads, localLastVisitedAtById);
  const rowId = sidebarAllProjectRowId(group.projectKey);
  const isInternallyScrollable =
    !collapsed && visibleThreadCount > ALL_PROJECT_GROUP_SCROLL_THRESHOLD;

  return (
    <li
      data-testid="sidebar-all-project-group"
      data-project-key={group.projectKey}
      className="mt-2.5 list-none first:mt-0"
    >
      <div className="group/all-project-header relative flex items-center">
        <button
          type="button"
          data-sidebar-row={rowId}
          data-testid="sidebar-all-project-header"
          aria-expanded={!collapsed}
          aria-label={dot ? `${group.displayName}${m(GROUP_DOT_SR_LABEL[dot])}` : group.displayName}
          onClick={() => onToggleCollapse(group)}
          onContextMenu={(event) => {
            event.preventDefault();
            onContextMenu(
              group,
              { x: event.clientX, y: event.clientY },
              contextMenuSourceOf(event),
            );
          }}
          className="flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-(--sidebar-row-content-inset) text-left outline-none transition-colors hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
              collapsed && "-rotate-90",
            )}
          />
          <ProjectFavicon
            project={group}
            fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
            className="pointer-events-none size-3.5 shrink-0"
            defer
          />
          <span
            className="min-w-0 flex-1 truncate text-xs font-medium text-sidebar-foreground/85"
            dir={textDirection(group.displayName)}
          >
            {group.displayName}
          </span>
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 transition-opacity group-hover/all-project-header:opacity-0 group-focus-within/all-project-header:opacity-0",
              snoozeMenuOpen && "opacity-0",
            )}
          >
            {dot ? (
              dotCount > 1 ? (
                <span
                  aria-hidden
                  data-testid="sidebar-all-project-dot"
                  data-dot-kind={dot}
                  data-dot-count={dotCount}
                  className={cn(
                    "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-3xs leading-none font-semibold tabular-nums",
                    GROUP_COUNT_BADGE_CLASS_NAME[dot],
                  )}
                >
                  {dotCount > 9 ? "9+" : dotCount}
                </span>
              ) : (
                <span
                  aria-hidden
                  data-testid="sidebar-all-project-dot"
                  data-dot-kind={dot}
                  data-dot-count={dotCount}
                  className={cn("size-1.5 shrink-0 rounded-full", GROUP_DOT_CLASS_NAME[dot])}
                />
              )
            ) : null}
            <span className="text-2xs tabular-nums text-sidebar-muted-foreground">
              {threads.length}
            </span>
          </span>
        </button>

        <span
          className={cn(
            "pointer-events-none absolute inset-y-0 right-1 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/all-project-header:pointer-events-auto group-hover/all-project-header:opacity-100 group-focus-within/all-project-header:pointer-events-auto group-focus-within/all-project-header:opacity-100",
            snoozeMenuOpen && "pointer-events-auto opacity-100",
          )}
        >
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                data-sidebar-action-for={rowId}
                aria-label={gt`New thread in ${{ project: group.displayName }}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onNewThread(group);
                }}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground outline-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
            label={
              <T>
                New thread in <Var>{group.displayName}</Var>
              </T>
            }
          >
            <PlusIcon aria-hidden className="size-3" />
          </SharedTooltipTrigger>
          {canSnooze ? (
            <ProjectSnoozeMenuButton
              projectName={group.displayName}
              environmentId={group.environmentId}
              timestampFormat={timestampFormat}
              open={snoozeMenuOpen}
              onOpenChange={setSnoozeMenuOpen}
              onSnooze={(preset) => onSnoozeProject(group, preset)}
              actionForRowId={rowId}
              testId="sidebar-all-project-snooze"
            />
          ) : null}
          {canSettle ? (
            <SharedTooltipTrigger
              render={
                <button
                  type="button"
                  data-testid="sidebar-all-project-settle"
                  data-sidebar-action-for={rowId}
                  aria-label={gt`Settle ${{ project: group.displayName }}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSettleProject(group);
                  }}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground outline-none transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              }
              label={
                <T>
                  Settle <Var>{group.displayName}</Var>
                </T>
              }
            >
              <CheckIcon aria-hidden className="size-3" />
            </SharedTooltipTrigger>
          ) : null}
        </span>
      </div>

      {visibleThreadCount > 0 ? (
        <div
          data-testid="sidebar-all-project-list"
          data-scrollable={isInternallyScrollable ? "true" : "false"}
          className={cn(
            "mt-0.5",
            isInternallyScrollable &&
              "max-h-64 overflow-y-auto border-b border-sidebar-border/40 pb-1 [scrollbar-width:thin]",
          )}
        >
          <ul role="presentation" className="flex flex-col gap-px">
            {children}
          </ul>
        </div>
      ) : null}
    </li>
  );
});
