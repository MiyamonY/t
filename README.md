# t

米国株の株価を確認するサイト。ティッカーを登録し、5年・1年・3ヶ月・1ヶ月・7日(7 取引日)・1日の推移を見られる。保有中の銘柄は上にまとめて表示する。楽天証券の保有商品一覧(米国株式)の CSV を取り込むと、保有数量・評価損益と、チャート上の取得単価の線を表示する。Vite+ / React / Cloudflare Workers で作っている。

株価は Yahoo Finance の非公式 API から取得し、D1 に 5 分間キャッシュする。取得に失敗したときは、期限切れでも最後に取得した値を返す。API キーは不要だが、予告なく使えなくなることがある。

チャートの最高値は、全期間の取引時間中の高値(株式分割を反映済み)。1 日キャッシュし、その後の更新は今の株価で補う。

EPS は SEC の開示(希薄化後)から直近 12 ヶ月分を計算し、D1 に保存する。更新の有無は Cron Triggers で毎日 1 回、日本時間の 20 時台に確認する(5 分おきに 5 銘柄ずつ、最大 60 銘柄)。失敗した銘柄は前の値を残し、次の起動で再試行する。PER は株価を EPS で割った値。ETF、ADR、株式の種類ごとに EPS を開示する会社(BRK-B や V など)は表示できない。SEC の API には連絡先のメールアドレスが必要で、`WORKER_SEC_CONTACT` で渡す(ローカルで EPS を表示するときも必要)。

保有中の銘柄の損益と 3 ヶ月のグラフを、毎朝 7 時(日本時間)に Discord へ通知する。Webhook の URL は、Cloudflare の Worker の Settings > Variables and Secrets に、`DISCORD_WEBHOOK_URL` という名前の Secret で設定する。損益の円は、取得時ではなく今の為替レートで換算した値。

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
- Build variables: `WORKER_DOMAIN`、`WORKER_D1_DATABASE_ID`、`WORKER_SEC_CONTACT`

デプロイに必要な値は環境変数で渡し、リポジトリには載せない。手元からデプロイするときは `mise.local.toml` の `[env]` に書く。
