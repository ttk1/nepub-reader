# CLAUDE.md

「小説家になろう」「カクヨム」の作品を 1 話ずつ EPUB にして縦書きで読む Flask アプリ。個人で使うもので、リポジトリは公開している。

作業を始める時は、このファイル → `HANDOFF.md`（あれば）→ `TODO.md` の順に読む。**コードを変える前に、`docs/implementation.md` の当てはまる節を読む**（一見むだに見える作りに理由があることが多い）。

## このファイルの運用

- ユーザーの指示・方針のうち今後も守るべきもの、見つけたハマりどころ、設計判断（やらないと決めたことを含む）は、頼まれなくてもこのファイルか下の表の文書に反映する。
- 追記のたびに全体を見直し、重複や古い記述は統合・削除する。1 項目は短く、理由が必要なものだけ理由を書く。
- ここに置くのは、作業の種類に関係なく効く方針だけ。設計の理由は `docs/implementation.md`、特定の作業の時だけ要る手順はスキル（`.claude/skills/`）に置く。手順が今のやり方と合わなくなったら、頼まれなくても直す。
- ユーザーの指示で決まったことには「（ユーザーの指示、日付）」、Claude が決めたことには「（Claude の判断、日付）」と添える。Claude が決めただけのことを、ユーザーの決定のように書かない。
- Stop hook が、セッション中にコード・設定が変わったのに文書が変わっていないと見直しを促す。差分を見て直すものが無ければ、その旨を一言伝えて終えてよい。

## 文書の役割

| 文書 | 役割 | 更新するとき |
| --- | --- | --- |
| `CLAUDE.md` | 方針、守ること、コマンド | 上の「このファイルの運用」 |
| `README.md` | 利用者向け: 始め方、使い方、操作方法 | 操作方法・起動方法・機能が変わった時 |
| `docs/implementation.md` | 設計判断とその理由、ハマりどころ | 設計を決めた・変えた時、ハマった時 |
| `TODO.md` | 残っている作業、やらないと決めたこと（理由・日付） | 候補を見つけた時、済んだ時（消す）、決まった時 |
| `HANDOFF.md` | **管理外**（`.gitignore`）。この PC の今の状態: 未コミットの変更、途中の作業、次にやること | セッションを終える時（積み足さずに置き換える） |
| `.claude/skills/browser-check/` | 画面を Playwright で確かめる手順と、ブラウザの癖 | 手順どおりにやって詰まった時 |
| `.claude/skills/update-dependencies/` | 依存・イメージ・同梱の epub-viewer を見直す・上げる手順 | 同上 |

- 同じ内容を 2 つの文書に書かない。経緯ではなく、今どうなっているかと、なぜそうしたかを書く。確かめていないことは「未確認」と書く。
- Markdown の文は途中で改行しない（日本語では改行が余分な空白として表示されるため）。

## 構成

| パス | 内容 |
| --- | --- |
| `nepub_reader/app.py` | サーバー。ルーティングとセキュリティヘッダーだけを持つ |
| `nepub_reader/episodes.py` | 話の取得と EPUB 生成（nepub）、キャッシュ、元サイトの URL の解釈。Flask には依存しない |
| `nepub_reader/templates/` | トップページ（`index.html`）とリーダー画面（`reader.html`）の HTML。CSS と JS は `static/` に置く |
| `nepub_reader/static/index.js` / `index.css` | トップページ。直前に読んでいた作品（続きを読む）と、読書履歴の一覧・絞り込み・削除・インポート・エクスポート |
| `nepub_reader/static/theme.js` | ページのテーマを、リーダーで選んだテーマに合わせる（描画前に動かすので通常のスクリプト）。トップページの配色と、リーダーの準備ができるまでの背景に使う |
| `nepub_reader/static/reader.js` / `reader.css` | リーダー画面。EPUB の取得、話の前後移動、読書履歴と読書位置の記録 |
| `nepub_reader/static/sites.js` | 元サイトの名前と、作品・話のページの URL（トップページとリーダーで共有） |
| `nepub_reader/static/history.js` | 読書履歴（読書位置を含む）の localStorage 管理（トップページとリーダーで共有） |
| `nepub_reader/static/manifest.json`、`icon.svg`、`icon-*.png`、`apple-touch-icon.png` | アイコン（ブラウザのタブと、ホーム画面に追加したとき）と全画面表示（ウェブアプリのマニフェスト）。PNG は `icon.svg` から書き出したもの |
| `nepub_reader/static/epub-viewer/` | 同梱の epub-viewer（ビルド成果物。直接編集しない） |
| `tests/` | サーバーのテスト（`test_app.py`・`test_episodes.py`。標準ライブラリの `unittest`。元サイトへはアクセスしない）、別々のファイルに書いた同じ値がそろっていることのテスト（`test_static.py`）、サプライチェーン対策などの約束ごとが守られていることのテスト（`test_project.py`）、読書履歴のテスト（`history.test.mjs`。Node.js 標準のテストランナー） |
| `scripts/check-secrets.sh`、`.githooks/` | コミットの前に、秘密情報・個人情報・絶対パス・管理外のファイルが入っていないかを見る検査 |
| `.claude/hooks/doc_reminder.sh` | 文書の更新漏れと、依存の見直しの時期を知らせる hook |
| `epub-cache/` | 生成した EPUB のキャッシュ（git 管理外）。`<版>/<site>/<作品 ID>_<話>.epub` |

ルート: `/read/<site>/<作品 ID>/<話>` がリーダー画面、`/epub/<site>/<作品 ID>/<話>` が 1 話分の EPUB、`/api/kakuyomu/next-episode/...` がカクヨムの最新話の再確認、`/go?url=` が元サイトの URL からリーダー画面への移動。`<話>` はなろうなら話数、カクヨムならエピソード ID。

## コマンド（必ず Docker 経由。ホストの Python / Node は使わない）

```sh
docker build -t nepub-reader .
docker run --rm -p 127.0.0.1:5000:5000 nepub-reader   # http://localhost:5000/
# サーバーのテスト（イメージの Python で、リポジトリのコードを読み取り専用でマウントして実行する）
MSYS_NO_PATHCONV=1 docker run --rm -v "<リポジトリの絶対パス>:/src:ro" -w /src nepub-reader /app/.venv/bin/python -B -m unittest discover -s tests
# 読書履歴（history.js）のテスト（スキル browser-check と同じ Playwright イメージの Node.js を使う）
MSYS_NO_PATHCONV=1 docker run --rm -v "<リポジトリの絶対パス>:/src:ro" -w /src <Playwright イメージ> node --test tests/history.test.mjs
```

Windows の Git Bash から `docker` にコンテナ内パス（`/work` など）を渡すと Windows パスに自動変換されるので、`MSYS_NO_PATHCONV=1` を前に付けて変換を無効にする。

## 毎回のチェックリスト（変更を終える前に必ず確認）

1. **動作確認**: テストを通し、結果を読む。サーバーや読書履歴（`history.js`）の挙動を変えたらテストも足す（テスト用の依存は増やさず、`unittest` と Node.js 標準のテストランナーで書く）。画面は Docker で起動し、ブラウザで実際に操作して確認する（手順はスキル `browser-check`）。見た目の不具合は computed style では見逃すことがあるので、スクリーンショットや画素で確認する。
2. **安全性**: 差分を「外から来たものは信頼できない入力」という目で読み返す（表示だけの変更でも行う。守っている仕組みは `docs/implementation.md` の「セキュリティと配布」）。外から来るものは、元サイトのページ（作品名・話タイトル・本文）、リクエストの URL とパラメーター、localStorage とインポートした読書履歴。
   - それらの文字列を、HTML・URL・ファイルのパスに入れていないか。画面には `textContent` で入れ（`innerHTML` に入れてよいのは、コードに書いた定数だけ）、リンク先は `sites.js` で作り、作品 ID・話は `is_valid_episode` を通す
   - 元サイトへのアクセスを起こすルートを足した・変えたなら、ほかのサイトからのリクエストを断っているか、ロックと `FETCH_INTERVAL` を通っているか（踏み台にされない、元サイトに負荷をかけない）
   - CSP・セキュリティヘッダー・待ち受けるアドレス・コンテナの権限を緩めていないか。緩めるなら理由を書く
3. **機械的な点検**（大きく変えたとき。どちらも使い捨てのコンテナで、ホストには何も入れない）: 指摘が 0 件になるようにしてあるので、出たら直す。
   - Python: `ruff check --no-cache .`。Dockerfile の `FROM` と同じ python のイメージを digest 付きで使い（タグだけの `python:3` などは使わない）、リポジトリを読み取り専用でマウントして、その中で `pip install ruff` して実行する。`--no-cache` は、読み取り専用のマウントにキャッシュを書こうとして失敗するのを避けるため。ルールは、ruff の版によって既定が変わるので、`pyproject.toml` の `[tool.ruff]` で固定している。
   - JS: TypeScript の `--allowJs --checkJs`（`--strict false`）で、同梱の epub-viewer の型定義に対して API の使い方を確かめる。Playwright イメージに epub-viewer の `node_modules` ボリュームを `<作業フォルダ>/node_modules` としてマウントし、その `.bin/tsc` を使う（別の場所にマウントすると TypeScript 7 が実行ファイルを見つけられない）。DOM の要素の型は、必要なところに JSDoc で書いている。
4. **冗長さ・可読性**: 差分を読み返し、使われていないコード・重複・分かりにくい名前がないか確認する。コメントは「なぜ」を書く。構造はシンプルに保つ。
5. **ドキュメント**: 上の「文書の役割」に従って、変えたことに当たる文書を直す。
6. **依存を増やさない**: 追加が必要なら「サプライチェーン対策」に従う。

## サプライチェーン対策

イメージの digest、nepub のコミット、依存が `flask` と `nepub` だけであること、Dockerfile が COPY するものが `.dockerignore` を通ることは、`tests/test_project.py` が確かめている。見直し・更新の手順はスキル `update-dependencies`（30 日ごと。時期は hook が知らせる）。

- Python の依存は `flask` と `nepub` のみ。`uv.lock` をコミットし、PyPI のパッケージはハッシュで固定する。nepub は `pyproject.toml` でも git のコミットを指定する（`uv lock --upgrade` で未確認の最新コミットに上がらないように）。ビルドは `uv sync --frozen`。
- Docker イメージ（python・uv）はバージョンと digest（`@sha256:...`）で固定する。
- 公開（イメージは push）から 7 日以内の版は使わない。
- GitHub Actions は使わない（ユーザーの決定。理由は `TODO.md`）。

## 同梱の epub-viewer

- 取り込み元: https://github.com/ttk1/epub-viewer の `v2.0.2`（コミット `283bf69`）。npm には公開されていないので、ビルド成果物を同梱している。更新手順はスキル `update-dependencies`。
- **epub-viewer の不具合は epub-viewer で直す**: 見つけたら、こちらに回避策を入れずに、再現条件と原因をまとめて報告する（ユーザーの方針）。
- API と挙動は epub-viewer の README.md を参照。ページ送り（キー・クリック・スワイプ・ホイール、リモコンのチャタリング対策）、進捗のスライダー、表示設定（テーマ・フォント・行間・表示幅・余白など）は epub-viewer 側の機能なので、こちらで作り直さない。
- `reader.js` が使うのは公開 API だけ（`reader.toolbar` と、作品名・話タイトルの表示に使う `.title` 要素も公開 API）。ツールバーのそれ以外の中身には頼らない。
- `reader.css` の `height` の `vh` と `dvh` の併記、`overscroll-behavior: none` は epub-viewer の README の勧めに従ったもの。

## コミット・push

- コミット・push は、ユーザーの指示があったときだけ行う。テストや検査の結果を読んでから、別のコマンドでコミットする。force push はしない。
- メッセージは日本語で、何をどう変えたかを 1 行目に書く。依存の見直しだけは `deps: …` で始める（hook が時期を数えるため、ほかのコミットでは使わない）。
- コミットの前の検査（`.githooks/` → `scripts/check-secrets.sh`）を `--no-verify` で飛ばさない。クローンごとに 1 回 `git config core.hooksPath .githooks` で有効にする（ホストの設定なので、ユーザーに確認してから）。有効にしていない間は、`sh .githooks/pre-commit` を手で通す。このクローンだけの禁止語は `.git/info/private-terms` に 1 行 1 語で書ける（コミットされない）。
- 検査が拾うのは、形で分かるものだけ。公開しているリポジトリなので、入ったものは取り消せない前提で、差分・新しいファイルの名前・コミットメッセージを目でも見る:
  - ローカル環境の情報: 絶対パス、ホスト名、個人のツール設定、手元だけで使っている道具の名前
  - 個人情報: 氏名、メールアドレス、アカウント名（同梱ライブラリの LICENSE の著作権表示は除く）、読んでいる作品（テストには、実在の作品の ID ではなく架空の値を使う）
  - 会話やプロンプトに含まれる個人的な内容・経緯
  - 秘密情報: トークン、パスワード、非公開の URL
