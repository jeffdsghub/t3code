import * as DateTime from "effect/DateTime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";

import { selectRunningSubagents, totalRunningSubagentCount } from "./runningSubagents.logic";

interface MakeShellOptions {
  readonly id: string;
  readonly environmentId?: string;
  readonly title?: string;
  readonly model?: string;
  readonly parentThreadId?: string;
  readonly relationshipToParent?: "subagent" | "fork" | "side_chat";
  readonly delegatedFrom?: {
    readonly environmentId: string;
    readonly threadId: string;
    readonly title: string;
  } | null;
  readonly group?: { readonly id: string; readonly name: string } | null;
  readonly status?: "running" | "idle" | "completed" | "failed";
  readonly blockedOnThreadWait?: boolean;
  readonly hasPendingApprovals?: boolean;
  readonly hasPendingUserInput?: boolean;
  readonly runningSubagentCount?: number;
  readonly archivedAt?: string | null;
  readonly deletedAt?: string | null;
  readonly updatedAt?: string;
}

function makeShell(options: MakeShellOptions): EnvironmentThreadShell {
  const environmentId = (options.environmentId ?? "env-1") as EnvironmentId;
  const id = options.id as ThreadId;
  const status = options.status ?? "idle";
  const updatedAtIso = options.updatedAt ?? "2026-12-28T12:00:00.000Z";
  const lineage = options.parentThreadId
    ? {
        parentThreadId: options.parentThreadId as ThreadId,
        relationshipToParent: options.relationshipToParent ?? "subagent",
      }
    : null;
  const source = {
    id,
    status,
    latestRunId: status === "running" ? "run-1" : null,
    activeRunId: status === "running" ? "run-1" : null,
    activityRunStatus: status === "running" ? "running" : null,
    pendingBackgroundTasks: [],
    blockedOnThreadWait: options.blockedOnThreadWait ?? false,
    updatedAt: DateTime.makeUnsafe(updatedAtIso),
  } as unknown as OrchestrationV2ThreadShell;

  return {
    environmentId,
    id,
    title: options.title ?? `Thread ${options.id}`,
    modelSelection: options.model ? { instanceId: "inst-1", model: options.model } : null,
    lineage,
    delegatedFrom: options.delegatedFrom
      ? {
          environmentId: options.delegatedFrom.environmentId as EnvironmentId,
          threadId: options.delegatedFrom.threadId as ThreadId,
          title: options.delegatedFrom.title,
        }
      : null,
    group: options.group ?? null,
    runtime:
      status === "running"
        ? {
            status: "running",
            activeRunId: "run-1",
            providerInstanceId: "inst-1",
            providerName: null,
            lastError: null,
            lastErrorClass: null,
            lastErrorCode: null,
            usageLimitResetAt: null,
            updatedAt: updatedAtIso,
          }
        : null,
    blockedOnThreadWait: options.blockedOnThreadWait ?? false,
    hasPendingApprovals: options.hasPendingApprovals ?? false,
    hasPendingUserInput: options.hasPendingUserInput ?? false,
    runningSubagentCount: options.runningSubagentCount,
    archivedAt: options.archivedAt ?? null,
    deletedAt: options.deletedAt ?? null,
    updatedAt: updatedAtIso,
    source,
  } as unknown as EnvironmentThreadShell;
}

describe("selectRunningSubagents", () => {
  it("returns active delegated child subagents with resolved parent title", () => {
    const parent = makeShell({ id: "parent-1", title: "Lead Agent" });
    const child = makeShell({
      id: "child-1",
      title: "Implement UI",
      model: "claude-sonnet",
      parentThreadId: "parent-1",
      status: "running",
    });

    const result = selectRunningSubagents([parent, child]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: "child",
      targetThreadId: "child-1",
      title: "Implement UI",
      parentTitle: "Lead Agent",
      model: "claude-sonnet",
      status: "running",
      count: 1,
    });
    expect(totalRunningSubagentCount(result)).toBe(1);
  });

  it("excludes idle and archived child subagents", () => {
    const parent = makeShell({ id: "parent-1", title: "Lead" });
    const idleChild = makeShell({
      id: "child-idle",
      parentThreadId: "parent-1",
      status: "idle",
    });
    const archivedChild = makeShell({
      id: "child-arch",
      parentThreadId: "parent-1",
      status: "running",
      archivedAt: "2026-12-28T11:00:00.000Z",
    });

    const result = selectRunningSubagents([parent, idleChild, archivedChild]);
    expect(result).toEqual([]);
    expect(totalRunningSubagentCount(result)).toBe(0);
  });

  it("orders approval before input before running", () => {
    const parent = makeShell({ id: "parent-1", title: "Lead" });
    const running = makeShell({
      id: "c-run",
      parentThreadId: "parent-1",
      status: "running",
      updatedAt: "2026-12-28T12:03:00.000Z",
    });
    const input = makeShell({
      id: "c-input",
      parentThreadId: "parent-1",
      hasPendingUserInput: true,
      updatedAt: "2026-12-28T12:02:00.000Z",
    });
    const approval = makeShell({
      id: "c-approval",
      parentThreadId: "parent-1",
      hasPendingApprovals: true,
      updatedAt: "2026-12-28T12:01:00.000Z",
    });

    const result = selectRunningSubagents([parent, running, input, approval]);
    expect(result.map((entry) => entry.targetThreadId)).toEqual(["c-approval", "c-input", "c-run"]);
  });

  it("combines active child subagents and remaining native runningSubagentCount without double-counting", () => {
    const parent = makeShell({
      id: "parent-1",
      title: "Lead Thread",
      runningSubagentCount: 3,
      model: "claude-opus",
    });
    const child = makeShell({
      id: "child-1",
      title: "API Worker",
      parentThreadId: "parent-1",
      status: "running",
    });

    const result = selectRunningSubagents([parent, child]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ kind: "child", targetThreadId: "child-1", count: 1 });
    expect(result[1]).toMatchObject({ kind: "native", targetThreadId: "parent-1", count: 2 });
    expect(totalRunningSubagentCount(result)).toBe(3);
  });

  it("includes active top-level threads in a Thread group and excludes idle or blocked-on-wait threads", () => {
    const activeGrouped = makeShell({
      id: "t-active",
      title: "Backend Feature",
      model: "codex-5",
      status: "running",
      group: { id: "grp-1", name: "Release v2" },
    });
    const idleThread = makeShell({
      id: "t-idle",
      title: "Old Thread",
      status: "idle",
      group: { id: "grp-1", name: "Release v2" },
    });
    const waitingThread = makeShell({
      id: "t-wait",
      title: "Waiting Lead",
      status: "running",
      blockedOnThreadWait: true,
    });

    const result = selectRunningSubagents([activeGrouped, idleThread, waitingThread]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: "thread",
      targetThreadId: "t-active",
      title: "Backend Feature",
      groupName: "Release v2",
      status: "running",
      count: 1,
    });
  });

  it("inherits groupName on a running subagent from its parent thread", () => {
    const parent = makeShell({
      id: "parent-1",
      title: "Lead Agent",
      group: { id: "grp-2", name: "Auth Migration" },
    });
    const child = makeShell({
      id: "child-1",
      title: "Schema Update",
      parentThreadId: "parent-1",
      status: "running",
    });

    const result = selectRunningSubagents([parent, child]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: "child",
      parentTitle: "Lead Agent",
      groupName: "Auth Migration",
    });
  });
});
