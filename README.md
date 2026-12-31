# t

Vite+ / React / Cloudflare Workers のプロジェクト。

- `src/`: フロントエンド(React SPA)
- `worker/`: Worker(`/api/*` を処理)
- `cloudflare.config.ts`: Cloudflare の設定
- `vite.config.ts`: Vite+ の設定(lint / fmt を含む)

## コマンド

| コマンド           | 内容                                |
| ------------------ | ----------------------------------- |
| `pnpm dev`         | 開発サーバー                        |
| `pnpm run check`   | フォーマット・lint・型チェック      |
| `pnpm run build`   | 型生成・型チェック・ビルド          |
| `pnpm run preview` | ビルド結果を Workers runtime で確認 |
| `pnpm run deploy`  | Cloudflare へデプロイ               |
| `pnpm run types`   | `Env` などの型を再生成              |

## デプロイ

`main` に push すると、Cloudflare の Workers Builds が https://example.com/ にデプロイする。GitHub Actions は検証だけを行う。
