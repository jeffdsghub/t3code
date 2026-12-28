import {
  delegatedChildIsWorking,
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

export type RunningSubagentStatus = "running" | "approval" | "input";

export interface RunningSubagentEntry {
  readonly key: string;
  readonly kind: "thread" | "child" | "native";
  readonly environmentId: EnvironmentId;
  readonly targetThreadId: ThreadId;
  readonly title: string;
  readonly parentTitle: string | null;
  readonly groupName: string | null;
  readonly model: string | null;
  readonly status: RunningSubagentStatus;
  readonly count: number;
  readonly updatedAt: string;
}

const STATUS_PRIORITY: Record<RunningSubagentStatus, number> = {
  approval: 0,
  input: 1,
  running: 2,
};

function resolveStatus(shell: EnvironmentThreadShell): RunningSubagentStatus {
  if (shell.hasPendingApprovals) return "approval";
  if (shell.hasPendingUserInput) return "input";
  return "running";
}

function isSubagentShell(shell: EnvironmentThreadShell): boolean {
  return shell.lineage?.relationshipToParent === "subagent" || shell.delegatedFrom !== null;
}

export function selectRunningSubagents(
  shells: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<RunningSubagentEntry> {
  const shellsByKey = new Map<string, EnvironmentThreadShell>();
  for (const shell of shells) {
    shellsByKey.set(`${shell.environmentId}:${shell.id}`, shell);
  }

  const childCountByParent = new Map<string, number>();
  const entries: RunningSubagentEntry[] = [];

  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    if (!isSubagentShell(shell)) continue;

    const isActive =
      delegatedChildIsWorking(shell.source) ||
      shell.hasPendingApprovals ||
      shell.hasPendingUserInput;
    if (!isActive) continue;

    let parentKey: string | null = null;
    let fallbackParentTitle: string | null = null;
    if (shell.lineage?.parentThreadId) {
      parentKey = `${shell.environmentId}:${shell.lineage.parentThreadId}`;
    } else if (shell.delegatedFrom) {
      parentKey = `${shell.delegatedFrom.environmentId}:${shell.delegatedFrom.threadId}`;
      fallbackParentTitle = shell.delegatedFrom.title;
    }

    if (parentKey !== null) {
      childCountByParent.set(parentKey, (childCountByParent.get(parentKey) ?? 0) + 1);
    }

    const parentShell = parentKey !== null ? shellsByKey.get(parentKey) : undefined;
    const parentTitle = parentShell?.title ?? fallbackParentTitle;

    entries.push({
      key: `child:${shell.environmentId}:${shell.id}`,
      kind: "child",
      environmentId: shell.environmentId,
      targetThreadId: shell.id,
      title: shell.title,
      parentTitle,
      groupName: shell.group?.name ?? parentShell?.group?.name ?? null,
      model: shell.modelSelection?.model ?? null,
      status: resolveStatus(shell),
      count: 1,
      updatedAt: shell.updatedAt,
    });
  }

  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;

    if (!isSubagentShell(shell)) {
      const isActiveThread =
        (threadRuntimeIsActive(shell.runtime) && shell.blockedOnThreadWait !== true) ||
        shell.remoteWorking === true ||
        shell.hasPendingApprovals ||
        shell.hasPendingUserInput;
      if (isActiveThread) {
        entries.push({
          key: `thread:${shell.environmentId}:${shell.id}`,
          kind: "thread",
          environmentId: shell.environmentId,
          targetThreadId: shell.id,
          title: shell.title,
          parentTitle: null,
          groupName: shell.group?.name ?? null,
          model: shell.modelSelection?.model ?? null,
          status: resolveStatus(shell),
          count: 1,
          updatedAt: shell.updatedAt,
        });
      }
    }

    const totalSubagents = shell.runningSubagentCount ?? 0;
    if (totalSubagents <= 0) continue;

    const selfKey = `${shell.environmentId}:${shell.id}`;
    const extra = totalSubagents - (childCountByParent.get(selfKey) ?? 0);
    if (extra <= 0) continue;

    entries.push({
      key: `native:${selfKey}`,
      kind: "native",
      environmentId: shell.environmentId,
      targetThreadId: shell.id,
      title: shell.title,
      parentTitle: null,
      groupName: shell.group?.name ?? null,
      model: shell.modelSelection?.model ?? null,
      status: resolveStatus(shell),
      count: extra,
      updatedAt: shell.updatedAt,
    });
  }

  entries.sort(
    (a, b) =>
      STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
  return entries;
}

export function totalRunningSubagentCount(entries: ReadonlyArray<RunningSubagentEntry>): number {
  let total = 0;
  for (const entry of entries) {
    total += entry.count;
  }
  return total;
}
