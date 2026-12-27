"""サーバー。画面（トップページ・リーダー）と、1 話分の EPUB を返す"""

import logging
import os
import urllib.error
from pathlib import Path

from flask import Flask, jsonify, redirect, render_template, request, send_file

from nepub_reader import episodes

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")

# static/ には画面の JS・CSS と同梱の epub-viewer（static/epub-viewer/）を置く
app = Flask(__name__)

# リーダー画面が使う JS のモジュール（reader.js と、そこから順に読み込まれるもの）。
# HTML で先に知らせて、まとめて読み込ませる。知らせないと、モジュールが次のモジュールを呼ぶたびに
# 通信の往復が増え、通信の遅い環境で最初のページが出るのが遅くなる
READER_MODULES = [
    "reader.js",
    "history.js",
    "sites.js",
    *sorted(f"epub-viewer/{path.name}" for path in Path(app.static_folder, "epub-viewer").glob("*.js")),
]

# epub-viewer は書籍の各ページ・画像・CSS・フォントを blob: URL で表示するので、
# それらの blob: と（書籍内の）data: を許可する。スクリプトは static/ のファイルだけ
CONTENT_SECURITY_POLICY = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' blob:",
        "img-src 'self' blob: data:",
        "font-src 'self' blob: data:",
        "media-src blob: data:",
        "frame-src blob:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        # 'none' にはしない: WebKit は本文の blob: のフレームにもこの CSP を引き継ぎ、本文が表示されなくなる
        "frame-ancestors 'self'",
    ]
)


@app.before_request
def reject_cross_site_requests():
    """ほかのサイトのページから、このサーバーに元サイトへのアクセスをさせない

    EPUB と API は、このアプリの画面から（same-origin）か、アドレスバーなどから直接（none）しか呼ばれない。
    /go は、ほかのサイトからはリンクなどでページとして開く場合だけ通す（画像や fetch としては通さない）。
    Sec-Fetch-Site を送らない古いブラウザは通す。
    """
    if request.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin", "none"):
        return None
    if request.path.startswith(("/epub/", "/api/")) or (
        request.path == "/go" and request.headers.get("Sec-Fetch-Dest") != "document"
    ):
        return "ほかのサイトからは利用できません", 403
    return None


@app.after_request
def set_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
    # 個人で使うためのもので、公開する場所に置かれても検索エンジンには載せない
    response.headers.setdefault("X-Robots-Tag", "noindex, nofollow")
    # 元サイトへのリンクを開くときに、読んでいる作品の URL を渡さない
    response.headers.setdefault("Referrer-Policy", "same-origin")
    return response


@app.route("/")
def index():
    return render_template("index.html")


@app.errorhandler(404)
def not_found(_error):
    """存在しない URL。ページとして開かれたときは、トップページにその旨を出す（Flask の既定は英語のページ）"""
    if "text/html" in request.headers.get("Accept", ""):
        return render_template("index.html", error="ページが見つかりません。"), 404
    return "見つかりません", 404


def url_error(message: str, url: str):
    """トップページに、入力された URL とエラーを表示する"""
    return render_template("index.html", url=url, error=message), 400


@app.route("/go")
def go():
    """入力された元サイトの URL から、リーダー画面へ移動する"""
    url = request.args.get("url", "").strip()
    if not url:
        return redirect("/")
    parsed = episodes.parse_url(url)
    if not parsed:
        if "novel18.syosetu.com" in url.lower():
            return url_error("ノクターンノベルズなど（novel18.syosetu.com）の作品には対応していません。", url)
        return url_error("対応していない URL です。小説家になろうかカクヨムの、作品か話の URL を入力してください。", url)

    site, novel_id, episode = parsed
    if not episode:
        if not episodes.is_valid_novel(site, novel_id):
            return url_error("作品の URL が正しくありません。", url)
        try:
            episode = episodes.first_episode(site, novel_id)
        except urllib.error.HTTPError as e:
            logging.error(f"作品ページ取得エラー: {site}/{novel_id}, status={e.code}")
            episode = None
        except Exception:
            logging.exception(f"作品ページ取得エラー: {site}/{novel_id}")
            episode = None
        if not episode:
            return url_error("作品の最初の話が見つかりませんでした。話の URL を入力してください。", url)
    if not episodes.is_valid_episode(site, novel_id, episode):
        return url_error("作品か話の URL が正しくありません。", url)
    return redirect(f"/read/{site}/{novel_id}/{episode}")


@app.route("/read/<site>/<novel_id>/<episode>")
def read_episode(site: str, novel_id: str, episode: str):
    """リーダー画面（EPUB の取得と話の移動は static/reader.js が行う）"""
    if site == "narou" and novel_id != novel_id.lower():
        # なろうの作品 ID は小文字にそろえる（大文字の URL で保存された古い履歴やブックマークのため）
        return redirect(f"/read/{site}/{novel_id.lower()}/{episode}")
    if not episodes.is_valid_episode(site, novel_id, episode):
        return render_template("index.html", error="この URL の話は開けません。作品か話の URL を入力し直してください。"), 404
    return render_template("reader.html", modules=READER_MODULES)


@app.route("/epub/<site>/<novel_id>/<episode>", methods=["GET", "POST"])
def episode_epub(site: str, novel_id: str, episode: str):
    """1 話分の EPUB を返す（なければ取得・生成してキャッシュする）

    POST なら、キャッシュがあっても元サイトから取得し直す。
    カクヨムは前後の話の ID をヘッダーで返す。なろうは話数 ±1 なので返さないが、
    短編のときだけ、前後の話がないことを（空の）ヘッダーで返す。
    """
    if not episodes.is_valid_episode(site, novel_id, episode):
        return "無効な URL です", 404
    target = f"{site}/{novel_id}/{episode}"
    try:
        path, adjacent = episodes.get_epub(site, novel_id, episode, refresh=request.method == "POST")
        # ここで開く（キャッシュの整理と重なって、直前に消されていることがある）
        response = send_file(path, mimetype="application/epub+zip")
    # HTTPError は OSError のサブクラスなので先に捕まえる
    except urllib.error.HTTPError as e:
        logging.error(f"話の取得エラー: {target}, status={e.code}")
        if e.code == 404:
            return "話が見つかりませんでした", 404
        return "話の取得に失敗しました", 502
    except OSError as e:
        logging.error(f"話の取得エラー: {target}, error={e}")
        return "話の取得に失敗しました", 502
    except episodes.IllustrationError as e:
        logging.error(f"挿絵の取得エラー: {target}, error={e}")
        return "挿絵を取得できなかったので、前に取得した内容のままにしました", 502
    except Exception:
        logging.exception(f"EPUB 生成エラー: {target}")
        return "EPUB の生成に失敗しました", 500

    if adjacent:
        response.headers["X-Prev-Episode"] = adjacent["prev"] or ""
        response.headers["X-Next-Episode"] = adjacent["next"] or ""
    return response


@app.route("/api/kakuyomu/next-episode/<work_id>/<episode_id>")
def check_kakuyomu_next_episode(work_id: str, episode_id: str):
    """カクヨムの最新話の再確認: 話のページを取得し直して、次の話が公開されていないか調べる"""
    if not episodes.is_valid_episode("kakuyomu", work_id, episode_id):
        return jsonify({"error": "無効な URL です"}), 404
    try:
        adjacent = episodes.refresh_kakuyomu_adjacent(work_id, episode_id)
    except urllib.error.HTTPError as e:
        logging.error(f"最新話チェックエラー: kakuyomu/{work_id}/{episode_id}, status={e.code}")
        if e.code == 404:
            return jsonify({"error": "この話が元サイトで見つかりません（削除された可能性があります）"}), 404
        return jsonify({"error": "最新話の確認に失敗しました"}), 502
    except Exception:
        logging.exception(f"最新話チェックエラー: kakuyomu/{work_id}/{episode_id}")
        return jsonify({"error": "最新話の確認に失敗しました"}), 502
    return jsonify({"next_episode_id": adjacent["next"]})


def main():
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "").lower() in ("1", "true", "yes")
    # 既定では、この PC からしか使えないようにする。ほかの端末から使うときは HOST=0.0.0.0 を指定する
    # （Docker のイメージは指定済み。デバッグモードでは Werkzeug のデバッガで任意のコードを実行できるので、指定しないこと）
    host = os.environ.get("HOST", "127.0.0.1")
    episodes.remove_old_caches()
    print(f"nepub-reader を起動中... http://localhost:{port}/ でアクセスできます")
    app.run(host=host, port=port, debug=debug)


if __name__ == "__main__":
    main()
