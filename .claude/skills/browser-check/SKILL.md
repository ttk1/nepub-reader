---
name: browser-check
description: nepub-reader の画面（トップページ・リーダー）を、Docker の Playwright で実際に操作・撮影して確かめる手順と、縦書き・フォント・スワイプ・壊れた保存データの再現のしかた、ブラウザごとの癖。HTML・CSS・JS、同梱の epub-viewer、CSP を変えた時に使う。
---

# ブラウザでの確認

epub-viewer の Playwright イメージ（epub-viewer の `compose.yaml` と同じ digest）を使う。ホストには何も入れない。

## 環境

- アプリのコンテナとテスト用コンテナを同じ Docker ネットワークにつなぎ、コンテナ名でアクセスする。
- Playwright は epub-viewer の `node_modules` ボリュームを読み取り専用でマウントし、`NODE_PATH` を指定して CommonJS のスクリプトから `require('@playwright/test')` する。確認用スクリプトはリポジトリに入れない。
- 元サイトへのアクセスは最小限にする（同じ話はキャッシュが使われる）。最新話や読み込みの失敗は `page.route()` でレスポンスを差し替えて再現する（差し替えた 404 は、Chromium と WebKit ではコンソールのエラーとして記録される）。

## 見た目

- Playwright イメージの既定のフォントでは縦書きの漢字が重なって描画される。スクリーンショットを撮るときは和文フォント（Windows なら `C:/Windows/Fonts/yumin.ttf` など）を読み取り専用で `/usr/share/fonts/` にマウントし、`fc-cache -f` してから撮る。フォントはコミットしない。
- 画面の大きさは、Playwright の `devices`（`iPhone 15`、`iPhone 15 landscape`、`Pixel 7`、`iPad (gen 7)` など）とテレビ相当（1920×1080）でも確かめる。横向きのスマートフォンは幅が 600px を超えるので、幅だけで判定している処理が漏れやすい。
- スマホ幅（390px 程度、タッチあり）でも確認する。はみ出しは `scrollWidth` では見つからないことがあるので、要素の位置かスクリーンショットで確かめる。
- 見た目は、ふだん通らない状態でも確かめる: 長いエラーの知らせ（`page.route()` で `/epub/` に EPUB でないものを返す）、履歴が空のとき、1 件だけのとき、数百件で長いタイトルのとき（いちばん新しい履歴が長いタイトルのときも）。
- 配色を変えたら、文字のコントラストを 3 つのテーマで計算して確かめる（`getComputedStyle` の色と `opacity` を、親までさかのぼって背景に重ねてから比べる）。文字は 4.5:1 以上、アイコンは 3:1 以上。`opacity` で薄くすると、色の指定だけ見ていても気付かない。

## 操作と状態の再現

- スワイプは、Chromium なら CDP の `Input.dispatchTouchEvent`（`touchStart` → `touchMove` を数回 → `touchEnd`）で再現できる。Firefox と WebKit は、本文の iframe の文書に `TouchEvent` を合成して送る（Linux の WebKit は `Touch` を作れないので、`touches` などを持たせた `Event` で代える）。
- 挿絵のある話は、元サイトにアクセスせずに確かめられる: コンテナの中で `episodes._write_episode_epub` に、`images`（PNG のバイト列を持つ）と `<img src="../image/<名前>"/>` の段落を持つ偽のパーサーを渡して EPUB を作り、キャッシュに置いて開く。
- 壊れた保存データ（`nepub_reading_history` に `null` や型の違う値、`nepub-reader:settings` に壊れた JSON）と、localStorage が使えない環境（`addInitScript` で `localStorage` の取得を例外にする）でも、トップページとリーダーが動くか確かめる。

## Playwright とブラウザの癖

- `page.route()` でページ自体（`/read/...`）のレスポンスを差し替えると、Chromium では続く静的ファイルの読み込みが止められることがある。
- Playwright の `click()` は、クリックで始まった画面遷移が終わるまで戻らない。遷移の途中の状態（送信中のボタンなど）は、ページの中で記録しておいて後から読む。
- WebKit は、`try` で捕まえたフレームへのアクセス違反（`Blocked a frame at ...`）もコンソールにエラーとして記録する。`pageerror` に出ても、捕まえ損ねた例外とは限らない（スタックで場所を確かめる）。
