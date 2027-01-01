import type { Task } from "./tasks.ts";

// Queues が 1 回の sendBatch で受け付けるメッセージの数
const MaxBatchSize = 100;

const enqueue = async (queue: Queue<Task>, tasks: Task[]) => {
  for (let i = 0; i < tasks.length; i += MaxBatchSize) {
    await queue.sendBatch(tasks.slice(i, i + MaxBatchSize).map((body) => ({ body })));
  }
};

/** 全銘柄の EPS を更新するタスクを積む */
export const enqueueEpsTasks = async (db: D1Database, queue: Queue<Task>) => {
  const { results } = await db.prepare("SELECT id FROM tickers ORDER BY id").all<{ id: number }>();
  await enqueue(
    queue,
    results.map(({ id }) => ({ type: "refresh-eps", tickerId: id })),
  );
};

/** 保有株の合計と、保有中の各銘柄を通知するタスクを積む */
export const enqueueReportTasks = async (db: D1Database, queue: Queue<Task>) => {
  const { results } = await db
    .prepare("SELECT id FROM tickers WHERE held = 1 ORDER BY id")
    .all<{ id: number }>();
  if (results.length === 0) return;
  await enqueue(queue, [
    { type: "report-total", tickerId: null },
    ...results.map(({ id }): Task => ({ type: "report-holding", tickerId: id })),
  ]);
};
