# 개발용 로컬 서버: 정적 파일 제공 + POST /log 본문(JSON 배열)을 logs/에 JSON Lines로 저장한다.
# 127.0.0.1에만 열린다. 실행: python3 tools/serve.py
import json
import pathlib
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOG = ROOT / "logs" / time.strftime("%Y%m%d-%H%M%S.jsonl")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path != "/log":
            self.send_error(404)
            return
        rows = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        LOG.parent.mkdir(exist_ok=True)
        with LOG.open("a") as f:
            f.writelines(json.dumps(r) + "\n" for r in rows)
        self.send_response(204)
        self.end_headers()

    def end_headers(self):
        # 개발 중에는 브라우저가 옛 모듈을 캐시에서 쓰지 않게 한다
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"http://localhost:8001  log → {LOG.relative_to(ROOT)}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8001), Handler).serve_forever()
