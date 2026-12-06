#!/usr/bin/env python3
"""부하 측정 구간의 서버 지표를 Grafana에서 읽어 요약한다. 기본 구간은 내 캠퍼스 Before/After 측정이다.

- 쿼리는 `monitoring/grafana/dashboards/app-overview.json`(앱 개요 대시보드)에서 읽는다.
- Grafana의 읽기 전용 쿼리 API(`POST /api/ds/query`)만 쓴다.
- 토큰은 환경 변수 `GRAFANA_TOKEN`으로만 받고, 화면과 결과 파일에 남기지 않는다.

사용 (fish):
    read -s -x -P 'Grafana 토큰: ' GRAFANA_TOKEN
    python3 perf/bin/grafana_campus.py
    # 다른 측정 구간: --window 이름 시작 끝 (여러 번 줄 수 있다), 결과 파일은 --out
    python3 perf/bin/grafana_campus.py --window '700 VU 유지' 2026-12-06T16:54:52+09:00 2026-12-06T17:04:52+09:00 \
        --out perf/results/combat-700vus-grafana.json

결과: `perf/results/campus-grafana.json` (구간 × 지표 × 시계열의 평균·최대·최소)
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DASHBOARD = ROOT / 'monitoring/grafana/dashboards/app-overview.json'
DEFAULT_OUT = ROOT / 'perf/results/campus-grafana.json'

# --window가 없을 때 쓰는 300 VU 10분 유지 구간 (KST). perf/reports/2026-12-03-campus-load.md와 같다.
WINDOWS = [
    ('1회차 Before', '2026-12-03T22:30:51+09:00', '2026-12-03T22:40:51+09:00'),
    ('1회차 After', '2026-12-03T22:48:21+09:00', '2026-12-03T22:58:21+09:00'),
    ('2회차 After', '2026-12-03T23:28:23+09:00', '2026-12-03T23:38:23+09:00'),
    ('2회차 Before', '2026-12-03T23:45:53+09:00', '2026-12-03T23:55:53+09:00'),
]

# 대시보드에서 가져올 패널 제목
PANELS = [
    '초당 요청', 'p95 응답 시간', '5xx 비율', 'WAS CPU · 부하', 'CPU · 스레드', 'Tomcat 스레드',
    '힙 메모리', 'GC 정지 시간 (초당)', 'Hikari 커넥션', 'Hikari 커넥션 획득 시간 (평균)',
    'API별 초당 요청', 'API별 p95 응답 시간',
]

HTTP = 'http_server_requests_seconds{suffix}{{application="{app}",uri!~"/actuator.*"}}'

# 대시보드에 없는 지표 (range: 시계열, window: 구간 전체를 한 번에 계산한 값)
EXTRA = [
    ('Redis 초당 명령', 'range', 'sum(rate(redis_commands_processed_total[1m]))'),
    ('API별 구간 요청 수', 'window',
     'sum by (method, uri) (increase(' + HTTP + '[{window}s]))'),
    ('API별 구간 p95', 'window',
     'histogram_quantile(0.95, sum by (le, method, uri) (increase(' + HTTP + '[{window}s])))'),
    ('전체 구간 요청 수', 'window', 'sum(increase(' + HTTP + '[{window}s]))'),
]


def dashboard_queries(app):
    panels = {p['title']: p for p in json.loads(DASHBOARD.read_text(encoding='utf-8'))['panels']}
    missing = [t for t in PANELS if t not in panels]
    if missing:
        raise SystemExit(f'대시보드에 없는 패널: {missing}')
    queries = []
    for title in PANELS:
        for t in panels[title].get('targets', []):
            name = title if t.get('legendFormat', '').startswith('{{') else f"{title} / {t.get('legendFormat') or t['refId']}"
            queries.append((name, 'range', t['expr'].replace('$application', app)))
    return queries


def build_extra(app, window_seconds):
    out = []
    for name, kind, expr in EXTRA:
        suffix = '_bucket' if 'histogram_quantile' in expr else '_count'
        http = HTTP.format(suffix=suffix, app=app)
        out.append((name, kind, expr.replace(HTTP, http).replace('{window}', str(window_seconds))))
    return out


def ds_query(url, token, ds_uid, expr, kind, start_ms, end_ms):
    query = {
        'refId': 'A',
        'datasource': {'type': 'prometheus', 'uid': ds_uid},
        'expr': expr,
        'range': kind == 'range',
        'instant': kind == 'window',
        'intervalMs': 15000,
        'maxDataPoints': 1000,
    }
    body = json.dumps({'from': str(start_ms), 'to': str(end_ms), 'queries': [query]}).encode()
    req = urllib.request.Request(
        url.rstrip('/') + '/api/ds/query', data=body, method='POST',
        headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            payload = json.loads(res.read())
    except urllib.error.HTTPError as e:
        detail = e.read()[:300].decode('utf-8', 'replace')
        raise SystemExit(f'Grafana 응답 {e.code}: {detail}') from None
    result = payload.get('results', {}).get('A', {})
    if result.get('error'):
        raise SystemExit(f'쿼리 실패: {result["error"]}\n  {expr}')
    series = []
    for frame in result.get('frames', []):
        fields = frame['schema']['fields']
        values = frame['data']['values']
        for field, column in zip(fields[1:], values[1:]):
            points = [v for v in column if isinstance(v, (int, float))]
            if not points:
                continue
            series.append({
                'labels': field.get('labels') or {},
                'points': len(points),
                'mean': sum(points) / len(points),
                'max': max(points),
                'min': min(points),
            })
    return series


def parse_windows(windows):
    """구간을 한 번만 해석해 검증하고, 조회에 쓸 밀리초 시각을 붙여 돌려준다"""
    parsed = []
    for label, start, end in windows:
        try:
            start_at, end_at = datetime.fromisoformat(start), datetime.fromisoformat(end)
        except ValueError as e:
            raise SystemExit(f'구간 "{label}"의 시각 형식이 잘못됐습니다: {e}') from None
        if start_at.tzinfo is None or end_at.tzinfo is None or start_at >= end_at:
            raise SystemExit(f'구간 "{label}"은 시간대가 있는 시작 < 끝이어야 합니다 (예: 2026-12-06T16:54:52+09:00).')
        parsed.append((label, start, end, int(start_at.timestamp() * 1000), int(end_at.timestamp() * 1000)))
    return parsed


def main(argv=None):
    parser = argparse.ArgumentParser(description='부하 측정 구간의 Grafana 서버 지표 요약')
    parser.add_argument('--url', default=os.environ.get('GRAFANA_URL', 'https://grafana.devcproject.cloud'))
    parser.add_argument('--datasource-uid', default=os.environ.get('GRAFANA_DS_UID', 'prometheus'))
    parser.add_argument('--application', default=os.environ.get('APPLICATION', 'NBE12-14-final-sour'))
    parser.add_argument('--out', type=Path, default=DEFAULT_OUT)
    parser.add_argument('--window', nargs=3, action='append', metavar=('LABEL', 'START', 'END'),
                        help='측정 구간 (ISO 8601, 시간대 포함). 여러 번 줄 수 있고, 없으면 내 캠퍼스 측정 4개 구간')
    args = parser.parse_args(argv)
    windows = parse_windows(args.window or WINDOWS)

    token = os.environ.get('GRAFANA_TOKEN', '').strip()
    if not token:
        raise SystemExit('GRAFANA_TOKEN이 없습니다. fish: read -s -x -P "Grafana 토큰: " GRAFANA_TOKEN')

    result = {'source': args.url, 'dashboard': str(DASHBOARD.relative_to(ROOT)),
              'application': args.application, 'windows': []}
    for label, start, end, start_ms, end_ms in windows:
        seconds = (end_ms - start_ms) // 1000
        metrics = []
        for name, kind, expr in dashboard_queries(args.application) + build_extra(args.application, seconds):
            series = ds_query(args.url, token, args.datasource_uid, expr, kind, start_ms, end_ms)
            metrics.append({'name': name, 'kind': kind, 'expr': expr, 'series': series})
        result['windows'].append({'label': label, 'from': start, 'to': end, 'metrics': metrics})
        print(f'[{label}] 지표 {len(metrics)}개 조회', file=sys.stderr)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'저장: {args.out}', file=sys.stderr)


if __name__ == '__main__':
    main()
