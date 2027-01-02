import { prisma } from "./prisma";

export const TASK_ASSIGNEE_USER_SELECT = {
  id: true,
  fullName: true,
  pseudo: true,
  avatarColor: true,
  avatarUrl: true,
} as const;

export interface TaskAssigneeUser {
  id: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  avatarUrl: string | null;
}

let taskAssigneeSchemaReady = false;

export async function ensureTaskAssigneeSchema(): Promise<void> {
  if (taskAssigneeSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "TaskAssignee" (
        "taskId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "TaskAssignee_pkey" PRIMARY KEY ("taskId", "userId"),
        CONSTRAINT "TaskAssignee_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "TaskAssignee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "TaskAssignee_userId_idx" ON "TaskAssignee"("userId")
    `);
  } else {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "TaskAssignee" (
        "taskId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY ("taskId", "userId"),
        CONSTRAINT "TaskAssignee_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "TaskAssignee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "TaskAssignee_userId_idx" ON "TaskAssignee"("userId")
    `);
  }
  taskAssigneeSchemaReady = true;
}

export function resolveRequestedAssigneeIds(input: {
  assigneeId?: string | null;
  assigneeIds?: string[];
}): string[] | undefined {
  if (Array.isArray(input.assigneeIds)) {
    return Array.from(
      new Set(input.assigneeIds.map((id) => id.trim()).filter(Boolean))
    );
  }
  if (input.assigneeId !== undefined) {
    const clean = input.assigneeId?.trim() || "";
    return clean ? [clean] : [];
  }
  return undefined;
}

export function normalizeTaskAssignees<
  T extends {
    assignee?: TaskAssigneeUser | null;
    assignees?: { user: TaskAssigneeUser }[];
  },
>(task: T): Omit<T, "assignees"> & {
  assignee: TaskAssigneeUser | null;
  assignees: TaskAssigneeUser[];
} {
  const seen = new Set<string>();
  const list: TaskAssigneeUser[] = [];
  for (const row of task.assignees || []) {
    if (row?.user && !seen.has(row.user.id)) {
      seen.add(row.user.id);
      list.push(row.user);
    }
  }
  if (task.assignee && !seen.has(task.assignee.id)) {
    seen.add(task.assignee.id);
    list.unshift(task.assignee);
  }
  return {
    ...task,
    assignee: list[0] ?? null,
    assignees: list,
  };
}
