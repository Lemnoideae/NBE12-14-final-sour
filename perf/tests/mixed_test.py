"""Exercise k6 against a loopback-only HTTP fixture, not the deployed game."""

import json
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PERF = Path(__file__).resolve().parents[1]
SCHOOLS = [11, 29, 47, 101, 200, 313]


class FixtureServer(ThreadingHTTPServer):
    requests: list[tuple[float, int, str, dict]]
    damage: int


class ApiFixture(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        action = self.path.rsplit('/', 1)[-1]
        if action == 'login':
            host = payload['email'].split('@')[1]
            school = SCHOOLS[int(host.removeprefix('school').split('.')[0])]
            self.reply({'accessToken': f'fixture-{school}', 'user': {'universityId': school}})
            return

        school = int(self.headers['Authorization'].removeprefix('Bearer fixture-'))
        server = self.server
        assert isinstance(server, FixtureServer)
        server.requests.append((time.monotonic(), school, action, payload))
        data = {'acceptedClicks': payload['clickCount']}
        if action == 'attacks':
            target = SCHOOLS[(SCHOOLS.index(school) + 1) % len(SCHOOLS)]
            data.update(targetUniversity={'id': target}, damage=server.damage)
        else:
            data.update(university={'id': school}, earnedScore=120)
        self.reply(data)

    def reply(self, data):
        body = json.dumps({'code': 'SUCCESS', 'data': data}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class MixedScenarioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        cls.root = Path(temporary.name) / 'perf'
        shutil.copytree(PERF, cls.root, ignore=shutil.ignore_patterns('data', 'results', 'tests'))
        data = cls.root / 'data'
        data.mkdir()
        (data / 'universities.csv').write_text(''.join(f'school{i}.test\n' for i in range(100)))
        cls.targets = data / 'attack-targets.csv'
        cls.targets.write_text(''.join(f'{school},{SCHOOLS[(i + 1) % len(SCHOOLS)]}\n' for i, school in enumerate(SCHOOLS)))

        # Run exactly one pair per VU so hitting the duration boundary cannot skew the fixture's ratio.
        (cls.root / 'short-smoke.js').write_text(
            "import run, { options as smoke } from './scenarios/mixed/smoke.js';\n"
            "const { vus } = smoke.scenarios.mixed;\n"
            "export const options = { ...smoke, scenarios: { mixed: { executor: 'per-vu-iterations', vus, iterations: 2 } } };\n"
            "export default run;\n"
        )
        cls.server = FixtureServer(('127.0.0.1', 0), ApiFixture)
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.base_url = f'http://127.0.0.1:{cls.server.server_port}'
        result = cls.k6('scenarios/clicks/tokens.js', VUS='6', DEV_ACCOUNT_PASSWORD=secrets.token_urlsafe(24))
        if result.returncode != 0 or not (data / 'tokens.json').exists():
            raise AssertionError(result.stdout)

    @classmethod
    def k6(cls, script, **env):
        values = {'BASE_URL': cls.base_url, 'PER_UNIVERSITY': '1', 'MIXED_TEST_ENV': '1', **env}
        flags = [argument for name, value in values.items() for argument in ('-e', f'{name}={value}')]
        return subprocess.run(
            ['k6', 'run', '--no-usage-report', '--no-color', '--quiet',
             '--summary-export', str(cls.root / 'summary.json'), *flags, str(cls.root / script)],
            cwd=cls.root.parent, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=20, check=False,
        )

    def setUp(self):
        self.server.requests = []
        self.server.damage = 36

    def test_click_and_attack_alternate_with_equal_share_and_one_account_per_vu(self):
        result = self.k6('short-smoke.js')
        self.assertEqual(0, result.returncode, result.stdout)
        summary = json.loads((self.root / 'summary.json').read_text())['metrics']
        for action in ('clicks', 'attacks'):
            self.assertIn('p(99)', summary[f'http_req_duration{{name:{action}}}'])
        requests = defaultdict(list)
        submissions = set()
        for started, school, action, payload in self.server.requests:
            requests[school].append((started, action))
            submissions.add(payload['submissionId'])
            self.assertEqual(12, payload['clickCount'])
            if action == 'attacks':
                self.assertEqual(SCHOOLS[(SCHOOLS.index(school) + 1) % len(SCHOOLS)], payload['targetUniversityId'])
            else:
                self.assertEqual('clicks', action)
                self.assertNotIn('targetUniversityId', payload)
        self.assertEqual(set(SCHOOLS), set(requests))
        self.assertEqual(len(self.server.requests), len(submissions))
        for i, school in enumerate(SCHOOLS):
            events = requests[school]
            self.assertGreaterEqual(len(events), 2)
            self.assertEqual('clicks' if i % 2 == 0 else 'attacks', events[0][1])
            for (before, previous), (after, current) in zip(events[:-1], events[1:], strict=True):
                self.assertNotEqual(previous, current)
                self.assertGreaterEqual(after - before, 0.9)
        share = sum(action == 'attacks' for _, _, action, _ in self.server.requests) / len(self.server.requests)
        self.assertTrue(0.48 <= share <= 0.52, share)

    def test_zero_damage_fails_even_with_http_200(self):
        self.server.damage = 0
        result = self.k6('short-smoke.js')
        self.assertNotEqual(0, result.returncode)
        self.assertIn('thresholds on metrics', result.stdout)
        self.assertIn('mixed_attack_zero_damage', result.stdout)

    def test_guard_rejects_non_isolated_and_production_runs(self):
        for env, message in [
            ({'MIXED_TEST_ENV': '0'}, '격리된 환경'),
            ({'BASE_URL': 'https://api.devcproject.cloud.', 'ALLOW_PROD': '1'}, '운영에서 실행할 수 없습니다'),
        ]:
            with self.subTest(env=env):
                result = self.k6('short-smoke.js', **env)
                self.assertNotEqual(0, result.returncode)
                self.assertIn(message, result.stdout)
        self.assertEqual([], self.server.requests)

    def test_wrong_target_and_odd_peak_fail_before_any_requests(self):
        wrong = self.targets.with_name('wrong.csv')
        wrong.write_text('11,11\n')
        for script, env, message in [
            ('short-smoke.js', {'TARGETS_FILE': str(wrong)}, '서로 다른 실제 학교 ID'),
            ('scenarios/mixed/load.js', {'VUS': '5'}, '2 이상의 짝수'),
        ]:
            with self.subTest(script=script):
                result = self.k6(script, **env)
                self.assertNotEqual(0, result.returncode)
                self.assertIn(message, result.stdout)
        self.assertEqual([], self.server.requests)


if __name__ == '__main__':
    unittest.main()
