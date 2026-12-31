# t

Vite+ / React / Cloudflare Workers のプロジェクト。

## 構成

- `src/`: フロントエンド(React SPA)
- `worker/`: Worker(`/api/*` を処理)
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
- API token: 自動で作られるトークンと同じ権限に、D1 の編集を加えたもの
