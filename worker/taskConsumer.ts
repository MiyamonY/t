import { refreshEps } from "./eps.ts";
import { sendHoldingReport, sendTotalReport } from "./holdingsReport.ts";
import type { Task } from "./tasks.ts";
import { findTicker, readTickers } from "./tickers.ts";

const processTask = async (env: Env, task: Task) => {
  if (task.type === "report-total") {
    await sendTotalReport(env.DB, await readTickers(env.DB), env.DISCORD_WEBHOOK_URL);
    return;
  }

  const ticker = await findTicker(env.DB, task.tickerId);
  // 積んだ後に削除された銘柄は、何もせずに終える
  if (!ticker) return;
  switch (task.type) {
    case "refresh-eps":
      await refreshEps(env.DB, ticker.symbol, env.SEC_CONTACT);
      break;
    case "report-holding":
      if (ticker.held) await sendHoldingReport(env.DB, ticker, env.DISCORD_WEBHOOK_URL);
      break;
    default:
      throw new Error(`処理できないタスクです: ${JSON.stringify(task satisfies never)}`);
  }
};

/** キューから受け取ったタスクを処理する。失敗したタスクだけをキューに戻す */
export const processTasks = async (env: Env, messages: readonly Message<Task>[]) => {
  for (const message of messages) {
    try {
      await processTask(env, message.body);
      message.ack();
    } catch (error) {
      console.error(
        `タスクに失敗しました(${message.attempts} 回目): ${JSON.stringify(message.body)}`,
        error,
      );
      message.retry();
    }
  }
};
