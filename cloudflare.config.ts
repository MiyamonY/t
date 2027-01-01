import { bindings, defineConfig, triggers } from "cf/config";
import { z } from "zod/mini";
import type { Task } from "./worker/tasks.ts";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

// Node.js で評価されるが、Worker 側の型に Node.js の型を混ぜないよう、使う分だけ宣言する
declare const process: { env: Record<string, string | undefined> };

// ローカルの D1 を識別するための値。package.json の db:migrate:local と揃える
const LocalD1DatabaseId = "00000000-0000-4000-8000-000000000000";

// EPS の更新と通知のタスクを積むキュー。なければデプロイのときに作られる
const TaskQueueName = "t-tasks";

const EnvSchema = z.object({
  // Access で保護したドメイン以外で公開しないよう、必須にする
  WORKER_DOMAIN: z.hostname(),
  WORKER_D1_DATABASE_ID: z.uuid(),
  // SEC へのリクエストに載せる連絡先
  WORKER_SEC_CONTACT: z.email(),
});

const loadEnv = () => {
  const values = Object.fromEntries(
    Object.keys(EnvSchema.shape).map((key) => [key, process.env[key] || undefined]),
  );
  const result = EnvSchema.safeParse(values);
  if (!result.success) {
    throw new Error(`環境変数が正しくありません\n${z.prettifyError(result.error)}`);
  }
  return result.data;
};

export default defineConfig(({ mode }) => {
  // デプロイ用の値はビルドのときだけ必要。開発サーバーや型の生成では使わない
  const env = mode === "production" ? loadEnv() : undefined;

  return {
    worker: {
      name: "t",
      entrypoint,
      compatibilityDate: "2026-12-31",
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      observability: { enabled: true },
      env: {
        DB: bindings.d1({ name: "t", id: env?.WORKER_D1_DATABASE_ID ?? LocalD1DatabaseId }),
        TASKS: bindings.queue<Task>({ name: TaskQueueName }),
        // 保有株を通知する Discord の Webhook。値は Cloudflare の Variables and Secrets に設定する
        DISCORD_WEBHOOK_URL: bindings.secret(),
        SEC_CONTACT: bindings.text(env?.WORKER_SEC_CONTACT ?? process.env.WORKER_SEC_CONTACT ?? ""),
      },
      // UTC で書く。変えるときは worker/index.ts の scheduled と揃える
      triggers: [
        // EPS の確認。日本時間の 20 時
        triggers.scheduled({ schedule: "0 11 * * *" }),
        // 保有株の通知。日本時間の 7 時(米国市場が閉まった後)
        triggers.scheduled({ schedule: "0 22 * * *" }),
        triggers.queue({
          name: TaskQueueName,
          // 無料プランの CPU 時間(10ms)と外部へのリクエスト数(50 回)は起動ごとに数えるため、1 件ずつ処理する
          maxBatchSize: 1,
          // SEC・Yahoo Finance・Discord に同時にリクエストしないようにする
          maxConcurrency: 1,
          maxRetries: 5,
          retryDelay: 60,
        }),
      ],
      domains: env ? [env.WORKER_DOMAIN] : [],
      // Cloudflare Access を迂回されないよう、workers.dev の URL は無効にする
      workersDev: false,
      previewUrls: false,
    },
  };
});
