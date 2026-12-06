"""perf/bin/grafana_campus.py 계약 테스트: 로컬 모형 Grafana로 요청 모양과 요약 계산을 확인한다."""

import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'perf/bin/grafana_campus.py'
TOKEN = 'test-token-should-not-leak'


class FakeGrafana(BaseHTTPRequestHandler):
    requests = []
    status = 200

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        FakeGrafana.requests.append({'path': self.path, 'auth': self.headers.get('Authorization'), 'body': body})
        if FakeGrafana.status != 200:
            self.send_response(FakeGrafana.status)
            self.end_headers()
            self.wfile.write(b'{"message":"invalid API key"}')
            return
        frame = {
            'schema': {'fields': [{'name': 'Time'}, {'name': 'Value', 'labels': {'uri': '/api/v1/campus/me'}}]},
            'data': {'values': [[1, 2, 3], [1.0, 2.0, None]]},
        }
        payload = json.dumps({'results': {'A': {'frames': [frame]}}}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format, *args):
        pass


class GrafanaCampusTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), FakeGrafana)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        FakeGrafana.requests = []
        FakeGrafana.status = 200
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / 'out.json'

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, token: str | None = TOKEN, extra: list[str] | None = None):
        env = {k: v for k, v in os.environ.items() if not k.startswith('GRAFANA_')}
        if token is not None:
            env['GRAFANA_TOKEN'] = token
        return subprocess.run(
            [sys.executable, str(SCRIPT), '--url', self.url, '--out', str(self.out), *(extra or [])],
            env=env, capture_output=True, text=True, timeout=60)

    def test_queries_every_window_and_summarizes_series(self):
        result = self.run_script()
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertNotIn(TOKEN, result.stdout + result.stderr)
        text = self.out.read_text(encoding='utf-8')
        self.assertNotIn(TOKEN, text)

        data = json.loads(text)
        self.assertEqual(['1회차 Before', '1회차 After', '2회차 After', '2회차 Before'],
                         [w['label'] for w in data['windows']])
        per_window = len(data['windows'][0]['metrics'])
        self.assertEqual(per_window * 4, len(FakeGrafana.requests))

        first = FakeGrafana.requests[0]
        self.assertEqual('/api/ds/query', first['path'])
        self.assertEqual(f'Bearer {TOKEN}', first['auth'])
        # 1회차 Before = 2026-12-03 22:30:51~22:40:51 KST
        self.assertEqual(('1796304651000', '1796305251000'), (first['body']['from'], first['body']['to']))
        for req in FakeGrafana.requests:
            expr = req['body']['queries'][0]['expr']
            self.assertNotIn('$application', expr)
            self.assertNotIn('{window}', expr)
            self.assertEqual('prometheus', req['body']['queries'][0]['datasource']['uid'])

        metrics = {m['name']: m for m in data['windows'][0]['metrics']}
        self.assertIn('Redis 초당 명령', metrics)
        window = metrics['API별 구간 p95']
        self.assertEqual('window', window['kind'])
        self.assertIn('_bucket', window['expr'])
        self.assertIn('[600s]', window['expr'])
        self.assertIn('_count', metrics['API별 구간 요청 수']['expr'])
        instant = [r for r in FakeGrafana.requests if r['body']['queries'][0]['instant']]
        self.assertEqual(3 * 4, len(instant))

        self.assertIn('초당 요청 / req/s', metrics)
        series = metrics['API별 초당 요청']['series'][0]
        self.assertEqual({'uri': '/api/v1/campus/me'}, series['labels'])
        self.assertEqual((2, 1.5, 2.0, 1.0), (series['points'], series['mean'], series['max'], series['min']))

    def test_window_option_replaces_default_windows(self):
        result = self.run_script(extra=['--window', '700 VU 유지', '2026-12-06T16:54:52+09:00', '2026-12-06T17:04:52+09:00'])
        self.assertEqual(0, result.returncode, result.stderr)

        data = json.loads(self.out.read_text(encoding='utf-8'))
        self.assertEqual(['700 VU 유지'], [w['label'] for w in data['windows']])
        self.assertEqual(len(data['windows'][0]['metrics']), len(FakeGrafana.requests))
        # 2026-12-06 16:54:52~17:04:52 KST
        self.assertEqual(('1796543692000', '1796544292000'),
                         (FakeGrafana.requests[0]['body']['from'], FakeGrafana.requests[0]['body']['to']))

    def test_invalid_window_fails_without_request(self):
        for start, end in [('2026-12-06T16:54:52', '2026-12-06T17:04:52'),
                           ('2026-12-06T17:04:52+09:00', '2026-12-06T16:54:52+09:00'),
                           ('어제', '2026-12-06T17:04:52+09:00')]:
            with self.subTest(start=start, end=end):
                result = self.run_script(extra=['--window', 'x', start, end])
                self.assertNotEqual(0, result.returncode)
                self.assertIn('구간 "x"', result.stderr)
                self.assertEqual([], FakeGrafana.requests)
                self.assertFalse(self.out.exists())

    def test_missing_token_fails_without_request(self):
        result = self.run_script(token=None)
        self.assertNotEqual(0, result.returncode)
        self.assertIn('GRAFANA_TOKEN', result.stderr)
        self.assertEqual([], FakeGrafana.requests)
        self.assertFalse(self.out.exists())

    def test_http_error_stops_without_leaking_token(self):
        FakeGrafana.status = 401
        result = self.run_script()
        self.assertNotEqual(0, result.returncode)
        self.assertIn('Grafana 응답 401', result.stderr)
        self.assertNotIn(TOKEN, result.stdout + result.stderr)
        self.assertEqual(1, len(FakeGrafana.requests))
        self.assertFalse(self.out.exists())


if __name__ == '__main__':
    unittest.main()
