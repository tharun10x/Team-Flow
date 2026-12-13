import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { taskApi, TASKS_CHANGED } from "../api/task";

/**
 * Number of tasks in the workspace that aren't completed.
 * Refetched on navigation (to pick up other people's changes) and after your own edits.
 */
export function useOpenTaskCount(workspaceId?: number) {
  const { pathname } = useLocation();
  const [result, setResult] = useState<{ workspaceId: number; count: number }>();

  useEffect(() => {
    if (!workspaceId) return;
    let latest = 0;

    const load = async () => {
      const request = ++latest;
      try {
        // size=1: only the totals are needed
        const [all, completed] = await Promise.all([
          taskApi.getWorkspaceTasks(workspaceId, { size: 1 }),
          taskApi.getWorkspaceTasks(workspaceId, { size: 1, status: "COMPLETED" }),
        ]);
        // A newer request (or another workspace) makes this answer stale
        if (request === latest) {
          setResult({ workspaceId, count: all.totalElements - completed.totalElements });
        }
      } catch (error) {
        console.error("Failed to count tasks", error);
      }
    };

    load();
    window.addEventListener(TASKS_CHANGED, load);
    return () => {
      latest++;
      window.removeEventListener(TASKS_CHANGED, load);
    };
  }, [workspaceId, pathname]);

  // Never show the previous workspace's number while the new one loads
  return result && result.workspaceId === workspaceId ? result.count : undefined;
}
