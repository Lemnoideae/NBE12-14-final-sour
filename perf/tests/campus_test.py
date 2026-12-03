"""Run the campus scenarios only against a loopback HTTP fixture."""

import json
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from collections import defaultdict
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

PERF = Path(__file__).resolve().parents[1]
SCHOOLS = [11, 29, 47, 101, 200]


class FixtureServer(ThreadingHTTPServer):
    request_queue_size = 128
    requests: list[tuple[float, str, str | None]]
    status = 200
    failed = False


class ApiFixture(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        host = payload['email'].split('@')[1]
        school = SCHOOLS[int(host.removeprefix('school').split('.')[0])]
        self.reply(200, {'accessToken': f'fixture-{school}', 'user': {'universityId': school}})

    def do_GET(self):
        server = self.server
        assert isinstance(server, FixtureServer)
        server.requests.append((time.monotonic(), self.path, self.headers.get('Authorization')))
        failed = ['detail'] if server.failed else []
        data = {'failed': failed} if self.path.startswith('/api/v1/campus/me') else {}
        self.reply(server.status, data)

    def reply(self, status, data):
        body = json.dumps({'code': 'SUCCESS', 'data': data}).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        with suppress(BrokenPipeError):
            self.wfile.write(body)


class CampusScenarioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        cls.root = Path(temporary.name) / 'perf'
        shutil.copytree(PERF, cls.root, ignore=shutil.ignore_patterns('data', 'results', 'tests'))
        data = cls.root / 'data'
        data.mkdir()
        (data / 'universities.csv').write_text(''.join(f'school{i}.test\n' for i in range(100)))
        # 7회 반복으로 각 VU가 첫 요청과 정상 5회 주기를 모두 거친다.
        (cls.root / 'short.js').write_text(
            "import run, { options as smoke, setup } from './scenarios/campus/smoke.js';\n"
            "export { setup };\n"
            "const scenario = { executor: 'per-vu-iterations', vus: 5, iterations: 7, maxDuration: '7500ms', gracefulStop: '0s' };\n"
            "export const options = { ...smoke, scenarios: { before: { ...scenario, startTime: '0s' }, after: { ...scenario, startTime: '8s' } } };\n"
            "export default run;\n"
        )
        (cls.root / 'boundary.js').write_text(
            "import run, * as smoke from './scenarios/campus/smoke.js';\n"
            "export const options = { ...smoke.options, scenarios: { after: { executor: 'per-vu-iterations', vus: 1, iterations: 5, gracefulStop: '0s' } } };\n"
            "export function setup() { if (smoke.setup) return smoke.setup(); }\n"
            "export default run;\n"
        )
        (cls.root / 'ramp.js').write_text(
            "import run, { options as load, setup } from './scenarios/campus/load.js';\n"
            "export { setup };\n"
            "const scenario = { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '1s', target: 5 }, { duration: '2s', target: 5 }, { duration: '1s', target: 0 }], gracefulRampDown: '0s', gracefulStop: '0s' };\n"
            "export const options = { ...load, scenarios: { before: { ...scenario, startTime: '0s' }, after: { ...scenario, startTime: '5s' } } };\n"
            "export default run;\n"
        )
        (cls.root / 'quick.js').write_text(
            "import run, { options as smoke, setup } from './scenarios/campus/smoke.js';\n"
            "export { setup };\n"
            "export const options = { ...smoke, scenarios: { after: { executor: 'per-vu-iterations', vus: 5, iterations: 2, gracefulStop: '0s' } } };\n"
            "export default run;\n"
        )
        cls.server = FixtureServer(('127.0.0.1', 0), ApiFixture)
        cls.server.requests = []
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.base_url = f'http://127.0.0.1:{cls.server.server_port}'
        result = cls.k6('run', 'scenarios/clicks/tokens.js', VUS='5', DEV_ACCOUNT_PASSWORD=secrets.token_urlsafe(24))
        if result.returncode != 0 or not (data / 'tokens.json').exists():
            raise AssertionError(result.stdout)
        cls.tokens = json.loads((data / 'tokens.json').read_text())

    @classmethod
    def k6(cls, command, script, **env):
        values = {'BASE_URL': cls.base_url, 'PER_UNIVERSITY': '1', **env}
        flags = [arg for name, value in values.items() for arg in ('-e', f'{name}={value}')]
        extra = ['--no-usage-report', '--no-color', '--quiet', '--summary-export', str(cls.root / 'summary.json')] if command == 'run' else ['--no-color', '--execution-requirements']
        return subprocess.run(['k6', command, *extra, *flags, str(cls.root / script)], cwd=cls.root.parent,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=40, check=False)

    def setUp(self):
        self.server.requests = []
        self.server.status = 200
        self.server.failed = False

    def test_summary_survives_token_age_crossing_boundary(self):
        # 시작 검사는 통과하지만 5초 실행 후 같은 2분 예산으로 다시 검사하면 만료된다.
        tokens = dict(self.tokens)
        tokens['issuedAt'] = int(time.time() * 1000) - 53 * 60_000 + 3000
        path = self.root / 'data' / 'boundary-tokens.json'
        path.write_text(json.dumps(tokens))
        summary = self.root / 'summary.json'
        summary.unlink(missing_ok=True)
        result = self.k6('run', 'boundary.js', TOKENS_FILE=str(path))
        self.assertEqual(0, result.returncode, result.stdout)
        self.assertTrue(summary.is_file(), result.stdout)
        self.assertEqual(5, len(self.server.requests))
        self.assertIn('http_reqs', json.loads(summary.read_text())['metrics'])

    def test_stale_tokens_fail_before_requests(self):
        for script, age in [('boundary.js', 54), ('ramp.js', 25)]:
            with self.subTest(script=script):
                tokens = dict(self.tokens)
                tokens['issuedAt'] = int(time.time() * 1000) - age * 60_000
                path = self.root / 'data' / 'stale-tokens.json'
                path.write_text(json.dumps(tokens))
                result = self.k6('run', script, TOKENS_FILE=str(path), VUS='5')
                self.assertNotEqual(0, result.returncode, result.stdout)
                self.assertIn('토큰 발급 시각', result.stdout)
                self.assertEqual([], self.server.requests)

    def test_schedule_authentication_and_summary(self):
        result = self.k6('run', 'short.js')
        self.assertEqual(0, result.returncode, result.stdout)
        summary = json.loads((self.root / 'summary.json').read_text())['metrics']
        for name in ('activity', 'detail', 'effect', 'campus:activity', 'campus:activity+detail', 'campus:all'):
            for quantile in ('p(95)', 'p(99)'):
                self.assertIn(quantile, summary[f'http_req_duration{{name:{name}}}'])
        by_school = defaultdict(lambda: defaultdict(list))
        for started, path, authorization in self.server.requests:
            self.assertRegex(authorization or '', r'^Bearer fixture-\d+$')
            assert authorization is not None
            school = int(authorization.removeprefix('Bearer fixture-'))
            self.assertIn(school, SCHOOLS)
            url = urlsplit(path)
            if url.path == '/api/v1/campus/me':
                by_school[school]['after'].append((started, parse_qs(url.query)['include'][0]))
            elif url.path == '/api/v1/items/me/active':
                by_school[school]['effect'].append(started)
            else:
                match = re.fullmatch(r'/api/v1/universities/(\d+)(/activity)?', url.path)
                self.assertIsNotNone(match, path)
                assert match is not None
                self.assertEqual(school, int(match.group(1)))
                by_school[school]['activity' if match.group(2) else 'detail'].append(started)
        self.assertEqual(set(SCHOOLS), set(by_school))
        detail_positions = set()
        for vu, school in enumerate(SCHOOLS, 1):
            entries = by_school[school]
            activity = sorted(entries['activity'])
            detail = sorted(entries['detail'])
            after = sorted(entries['after'])
            self.assertEqual(7, len(activity))
            self.assertEqual(1, len(entries['effect']))
            self.assertLess(abs(entries['effect'][0] - activity[0]), 0.8)
            expected = [i for i in range(7) if i == 0 or (i + vu) % 5 == 0]
            actual = [min(range(len(activity)), key=lambda i: abs(activity[i] - t)) for t in detail]
            self.assertEqual(expected, actual)
            detail_positions.update(actual[1:])
            self.assertEqual(7, len(after))
            self.assertEqual('activity,detail,effect', after[0][1])
            for iteration, (_, include) in enumerate(after[1:], 1):
                self.assertEqual('activity,detail' if (iteration + vu) % 5 == 0 else 'activity', include)
            for earlier, later in zip(activity[:-1], activity[1:], strict=True):
                self.assertGreaterEqual(later - earlier, 0.85)
        self.assertGreater(len(detail_positions), 1)

    def test_ramping_reuses_only_available_vu_accounts(self):
        result = self.k6('run', 'ramp.js', VUS='5')
        self.assertEqual(0, result.returncode, result.stdout)
        for _, _, authorization in self.server.requests:
            self.assertIn(authorization, {f'Bearer fixture-{school}' for school in SCHOOLS})
        self.assertTrue(any('/campus/me' in path for _, path, _ in self.server.requests))
        self.assertTrue(any('/universities/' in path for _, path, _ in self.server.requests))

    def test_abort_on_unauthorized(self):
        self.server.status = 401
        start = time.monotonic()
        result = self.k6('run', 'short.js')
        self.assertNotEqual(0, result.returncode)
        self.assertIn('HTTP 401', result.stdout)
        self.assertLess(time.monotonic() - start, 8)

    def test_partial_failure_is_counted_without_abort(self):
        self.server.failed = True
        result = self.k6('run', 'quick.js')
        self.assertEqual(0, result.returncode, result.stdout)
        metric = json.loads((self.root / 'summary.json').read_text())['metrics']['campus_partial_failure']
        self.assertEqual(1, metric['value'])
        self.assertEqual(10, len(self.server.requests))

    def test_inspect_load_and_smoke_options(self):
        tokens = dict(self.tokens)
        tokens['perUniversity'] = 3
        tokens['tokens'] = ['fake'] * 300
        tokens['universityIds'] = [11] * 300
        path = self.root / 'data' / 'inspect-tokens.json'
        path.write_text(json.dumps(tokens))
        for script in ('scenarios/campus/load.js', 'scenarios/campus/smoke.js'):
            for order in ('before-first', 'after-first') if 'load' in script else ('before-first',):
                with self.subTest(script=script, order=order):
                    result = self.k6('inspect', script, TOKENS_FILE=str(path), PER_UNIVERSITY='3', ORDER=order)
                    self.assertEqual(0, result.returncode, result.stdout)
                    inspected = json.loads(result.stdout)
                    scenarios = inspected['scenarios']
                    self.assertEqual(300 if 'load' in script else 5, inspected['maxVUs'])
                    if 'load' in script:
                        self.assertEqual('17m30s' if order == 'after-first' else '0s', scenarios['before']['startTime'])
                        self.assertEqual('0s' if order == 'after-first' else '17m30s', scenarios['after']['startTime'])
                        for scenario in scenarios.values():
                            self.assertEqual([{'duration': '2m0s', 'target': 300}, {'duration': '10m0s', 'target': 300},
                                              {'duration': '30s', 'target': 0}], scenario['stages'])
                    else:
                        self.assertEqual('0s', scenarios['before']['startTime'])
                        self.assertEqual('1m0s', scenarios['after']['startTime'])
                        self.assertEqual(5, scenarios['before']['vus'])
                        self.assertEqual('1m0s', scenarios['after']['duration'])
        for vus in ('0', '1.5', 'NaN'):
            result = self.k6('inspect', 'scenarios/campus/load.js', TOKENS_FILE=str(path), PER_UNIVERSITY='3', VUS=vus)
            self.assertNotEqual(0, result.returncode)
        result = self.k6('inspect', 'scenarios/campus/load.js', BASE_URL='https://api.devcproject.cloud',
                         TOKENS_FILE=str(path), PER_UNIVERSITY='3')
        self.assertNotEqual(0, result.returncode)
        self.assertIn('ALLOW_PROD=1', result.stdout)
        self.assertEqual([], self.server.requests)


if __name__ == '__main__':
    unittest.main()
