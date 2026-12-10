# シェアハウス図書館

シェアハウスの住人どうしで貸し借りしている本の一覧と、今借りられるかどうかが分かるWebアプリです。
Cloudflare Workers ＋ D1 の無料枠だけで動かしています（クレジットカード登録なし）。

<table>
  <tr>
    <td><img src="docs/screenshot.png" width="480" alt="PCで見た本の一覧画面。貸出できる本と、貸出中の本と借りている人のニックネームが並ぶ"></td>
    <td><img src="docs/screenshot-mobile.png" width="200" alt="スマートフォンで見た本の一覧画面"></td>
  </tr>
</table>

<sub>画面の本・表紙・ニックネームはサンプルデータです。</sub>

## なぜ作ったか

シェアハウスでは住人どうしで本を貸し借りしていますが、「あの本は今だれが持っているか」「借りられるか」が分からず、そのたびに聞く必要がありました。
そこで、本の一覧と貸出状況を一目で確認でき、ボタン1つで「借りる」「返す」を記録できるサイトを作りました。

あわせて、次のことを試すための個人開発でもあります。

- **費用0円で運用する**：Cloudflareの無料枠だけで動かし、どのサービスにもカードを登録しない。無料枠を超えたら止まるだけの構成にしている
- **AIに頼むだけで本番まで反映する**：Claude Codeに「〇〇を追加して」と頼むと、PR作成 → CI（型チェック・テスト・ビルド）→ 自動マージ → 本番デプロイまで人の手を介さずに進む
- **小さく安全に公開する**：ログインはなし。代わりに、検索エンジンに載せない、本名ではなくニックネームで表示する、データはD1のTime Travelで戻せる、という最低限の守りを最初から入れている

## できること

- 本の一覧（貸出できる／貸出中がひと目で分かり、貸出中なら借りている人のニックネームも出る）
- 「借りる」「返す」ボタン（返すときは押し間違い防止の確認あり）
- 本の登録（ISBNを入れるとタイトル・著者・表紙を自動入力）、編集、削除
- PCとスマートフォンの両方で使えるレイアウト

## 構成

| 役割 | 使っているもの |
| --- | --- |
| ホスティング・API | Cloudflare Workers ＋ [Hono](https://hono.dev/) |
| データベース | Cloudflare D1（SQLite）。ORMは使わずSQLを直接書く |
| 画面 | HTML・CSS・素のJavaScript（ビルド不要） |
| テスト | Vitest ＋ `@cloudflare/vitest-plugin`（Workersの実行環境とD1をローカルで再現） |
| CI | GitHub Actions（型チェック・テスト・ビルド） |
| デプロイ | Cloudflare Workers Builds（mainへのマージで本番反映、PRごとにプレビューURL） |

```
public/      画面（HTML・CSS・JavaScript）。静的ファイルとしてそのまま配信
src/         API（Hono）。/api/* だけWorkerが処理する
migrations/  DBのスキーマ（マイグレーションはデプロイ時に自動適用）
test/        APIのテスト
```

## 設計で気をつけたこと

- **同じ本を2人に同時に貸し出さない**：アプリ側のチェックだけに頼らず、`loans` に `returned_at IS NULL` の部分ユニークインデックスを張り、DBの制約で防いでいる
- **記録を消さない**：返却しても貸出記録は残し、本の削除も `deleted_at` を入れるだけ（論理削除）。貸出中の本は削除できない
- **書き込みすぎ対策**：ログインがない代わりに、本の登録は1分20冊・合計1000冊まで、貸出は1分30回までに制限している（超えると429を返す）
- **プレビュー環境の事故防止**：PRのプレビューURLは本番と同じDBを使うため、プレビューでは「本番のデータが変わります」という帯を出す
- **テストで守る**：「借りる→返すで状態が正しく戻る」「返却しても貸出記録が消えない」「削除しても行が残る」「貸出中の本は他の人が借りられない」などをテストにしている

## 開発の流れ

1. Claude Codeに作業を頼むと、`claude/` で始まるブランチで作業してPRを作る
2. GitHub Actionsで型チェック・テスト・ビルドが走る
3. CIが通ると自動マージでmainに取り込まれる（`claude/` ブランチのPRだけ自動マージを予約する）
4. Cloudflare Workers Buildsがmainの変更を検知し、DBのマイグレーションを適用してから本番にデプロイする

mainはブランチ保護でCI必須にしているため、テストが落ちた変更は本番に出ません。

## 手元で動かす

Node.js 24 以上が必要です。

```sh
npm ci
npm run db:migrate:local   # 初回だけ。ローカルDBにテーブルを作る
npm run dev                # http://localhost:8787
npm run typecheck          # 型チェック
npm test                   # テスト
```

<details>
<summary>自分のCloudflareアカウントに公開する手順</summary>

### GitHub

1. このリポジトリを公開（Public）リポジトリとして用意する（無料プランで自動マージとブランチ保護を使うため）
2. **Settings → General → Pull Requests** で「Allow auto-merge」にチェックする
3. **Settings → Branches（または Rules → Rulesets）** で `main` にルールを追加する
   - 「Require a pull request before merging」をオン
   - 「Require status checks to pass」をオンにして、チェック名 `test` を必須にする
4. AIに作業を頼む場合は [Claude GitHub App](https://github.com/apps/claude) をインストールする

### Cloudflare（カード登録なし）

1. Cloudflareのアカウントを作る
2. **ストレージとデータベース → D1** でデータベースを作り、表示された **データベースID** を `wrangler.jsonc` の `database_id` に設定する
3. **Workers & Pages → 作成 → Gitリポジトリをインポート** でこのリポジトリを選ぶ
   - デプロイコマンド：`npm run deploy`
   - 「main以外のブランチのビルド」をオンにすると、PRごとにプレビューURLが発行される
4. デプロイが終わると `https://sharehouse-library.<サブドメイン>.workers.dev` で開ける

</details>
