import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { T, useGT, Var } from "gt-react";
import { BotIcon, CornerDownRightIcon, LayersIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { environmentThreadShells } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useSidebarMobile } from "../ui/sidebar";
import {
  selectRunningSubagents,
  totalRunningSubagentCount,
  type RunningSubagentEntry,
  type RunningSubagentStatus,
} from "./runningSubagents.logic";

const STATUS_DOT_CLASS: Record<RunningSubagentStatus, string> = {
  approval: "bg-warning",
  input: "bg-info",
  running: "bg-success",
};

const STATUS_BADGE_VARIANT: Record<RunningSubagentStatus, "warning" | "info" | "success"> = {
  approval: "warning",
  input: "info",
  running: "success",
};

export function RunningSubagentsWidget({ variant }: { readonly variant: "sidebar" | "header" }) {
  const [open, setOpen] = useState(false);
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const shells = useAtomValue(environmentThreadShells.threadShellsAtom);

  const entries = selectRunningSubagents(shells);
  const totalCount = totalRunningSubagentCount(entries);

  if (variant === "sidebar" && totalCount === 0) {
    return null;
  }

  const hasApproval = entries.some((entry) => entry.status === "approval");
  const hasInput = entries.some((entry) => entry.status === "input");
  const aggregateStatus: RunningSubagentStatus = hasApproval
    ? "approval"
    : hasInput
      ? "input"
      : "running";

  const handleEntryClick = (entry: RunningSubagentEntry) => {
    setOpen(false);
    if (variant === "sidebar" && isMobile) {
      setOpenMobile(false);
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(entry.environmentId, entry.targetThreadId)),
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {variant === "sidebar" ? (
        <PopoverTrigger
          render={
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-sidebar-control-surface px-2.5 py-1.5 text-left text-xs text-sidebar-foreground transition-colors hover:bg-sidebar-row-hover"
            />
          }
        >
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLASS[aggregateStatus])}
          />
          <BotIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium">
            <T>
              <Var>{totalCount}</Var> agents running
            </T>
          </span>
          {hasApproval ? (
            <Badge variant="warning" size="sm">
              <T>Approval</T>
            </Badge>
          ) : hasInput ? (
            <Badge variant="info" size="sm">
              <T>Input</T>
            </Badge>
          ) : null}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger render={<Button variant="outline" size="sm" />}>
          {totalCount > 0 ? (
            <span
              aria-hidden
              className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLASS[aggregateStatus])}
            />
          ) : (
            <BotIcon />
          )}
          <span>
            <T>
              <Var>{totalCount}</Var> running
            </T>
          </span>
        </PopoverTrigger>
      )}

      <PopoverPopup
        width="md"
        padding="compact"
        side={variant === "sidebar" ? "top" : "bottom"}
        align="start"
      >
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-foreground">
            <T>Running agents</T>
          </span>
          <Badge variant={totalCount > 0 ? "success" : "secondary"} size="sm">
            {totalCount}
          </Badge>
        </div>

        {entries.length === 0 ? (
          <p className="px-1 py-3 text-center text-xs text-muted-foreground">
            <T>No agents running right now.</T>
          </p>
        ) : (
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {entries.map((entry) => {
              const statusLabel =
                entry.status === "approval"
                  ? gt`Approval`
                  : entry.status === "input"
                    ? gt`Input`
                    : gt`Running`;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => handleEntryClick(entry)}
                  className="flex w-full flex-col gap-1 rounded-md border border-border/50 bg-background/60 px-2.5 py-2 text-left transition-colors hover:border-border hover:bg-accent/60"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className={cn("size-2 shrink-0 rounded-full", STATUS_DOT_CLASS[entry.status])}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                      {entry.title}
                    </span>
                    {entry.kind === "child" ? (
                      <Badge variant="outline" size="sm">
                        <T>Subagent</T>
                      </Badge>
                    ) : entry.kind === "native" ? (
                      <Badge variant="secondary" size="sm">
                        <T>
                          <Var>{entry.count}</Var> native
                        </T>
                      </Badge>
                    ) : null}
                    <Badge variant={STATUS_BADGE_VARIANT[entry.status]} size="sm">
                      {statusLabel}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 pl-4 text-2xs text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      {entry.parentTitle ? (
                        <span className="inline-flex min-w-0 items-center gap-1 truncate">
                          <CornerDownRightIcon className="size-3 shrink-0" />
                          <span className="truncate">{entry.parentTitle}</span>
                        </span>
                      ) : null}
                      {entry.groupName ? (
                        <span className="inline-flex min-w-0 items-center gap-1 truncate">
                          <LayersIcon className="size-3 shrink-0" />
                          <span className="truncate">{entry.groupName}</span>
                        </span>
                      ) : !entry.parentTitle ? (
                        <span className="truncate">
                          {entry.kind === "thread" ? <T>Thread</T> : <T>Active subagent</T>}
                        </span>
                      ) : null}
                    </span>
                    {entry.model ? <span className="shrink-0 font-mono">{entry.model}</span> : null}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
