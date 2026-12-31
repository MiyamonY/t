# t

米国株の株価を確認するサイト。ティッカーを登録し、5年・1年・3ヶ月・1ヶ月・7日(7 取引日)・1日の推移を見られる。Vite+ / React / Cloudflare Workers で作っている。

株価は Yahoo Finance の非公式 API から取得し、D1 に 5 分間キャッシュする。取得に失敗したときは、期限切れでも最後に取得した値を返す。API キーは不要だが、予告なく使えなくなることがある。

## 構成

- `src/`: フロントエンド(React SPA)
- `worker/`: Worker(`/api/*` を処理)
- `shared/`: 両者で共有する API の型
- `migrations/`: D1 のマイグレーション
- `cloudflare.config.ts`: Cloudflare の設定
- `vite.config.ts`: Vite+ の設定(lint / fmt を含む)

## 開発

```sh
pnpm install
pnpm cf-typegen       # Env などの型を生成
pnpm db:migrate:local # ローカルの D1 に適用
pnpm dev
```

```sh
pnpm format   # 整形(確認だけなら pnpm format:check)
pnpm lint
pnpm typecheck
```

マイグレーションは `pnpm exec cf d1 migrations create <名前>` で作成する。

## デプロイ

`main` に push すると、Workers Builds が検査・ビルド・マイグレーション・デプロイを行う。マイグレーションに失敗した場合はデプロイしない。GitHub Actions は検証だけを行う。

Cloudflare の Worker の Settings > Build で次のように設定する。

- Build command: `pnpm run ci:build`
- Deploy command: `pnpm run ci:deploy`
- API token: D1 の編集権限を持つもの(`v` と共用)
- Build variables: `WORKER_DOMAIN`、`WORKER_D1_DATABASE_ID`

デプロイに必要な値は環境変数で渡し、リポジトリには載せない。手元からデプロイするときは `mise.local.toml` の `[env]` に書く。
