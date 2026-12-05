import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REAL_UNIVERSITIES } from '../src/data/universitiesData';
import { SCHOOL_MAP_PRESENTATION } from '../src/data/schoolMapPresentation';
import { SCHOOL_ID } from '../src/data/schoolIds';
import { ADMINISTRATIVE_REGIONS, childMapRegions, schoolsInAdministrativeRegion } from '../src/data/schoolAdministrativeRegion';
import { NATIONAL_PLACEMENTS, SERVICE_NATIONAL_PLACEMENTS, SERVICE_BROAD_CLUSTERS, SERVICE_MAP_CLUSTERS, MAP_CLUSTERS, JEJU_ISLAND_BOX, projectToViewport, regionViewport, regionMarkerPx, MAP_DESIGN_FRAME_PX } from '../src/data/schoolMapLayout';
import { isMapLand } from '../src/data/mapLandMask';
import { mapPinAnchor, placeWorkspaceMapPins } from '../src/utils/workspaceMapPins';

test('서비스 지도에는 공개 대학 144개 좌표가 있고 기존 목업은 변경하지 않는다', () => {
  assert.equal(Object.keys(SERVICE_NATIONAL_PLACEMENTS).length, REAL_UNIVERSITIES.length);
  assert.equal(REAL_UNIVERSITIES.length, 144);
  for (const school of REAL_UNIVERSITIES) {
    const placement = SERVICE_NATIONAL_PLACEMENTS[school.id];
    assert.ok(placement, school.name);
    assert.ok([placement.point.x, placement.point.y].every(value => Number.isFinite(value) && value >= 0 && value <= 100), school.name);
    assert.deepEqual(placement.point, SCHOOL_MAP_PRESENTATION[school.id]?.point);
    assert.match(SCHOOL_MAP_PRESENTATION[school.id]!.color, /^#[0-9A-F]{6}$/);
  }
  assert.equal(NATIONAL_PLACEMENTS[SCHOOL_ID.kopo], undefined);
  assert.notDeepEqual(SERVICE_NATIONAL_PLACEMENTS[SCHOOL_ID.gachon]?.point, SERVICE_NATIONAL_PLACEMENTS[SCHOOL_ID.chonnam]?.point);
});

test('제주 버블은 지도 프레임과 제주도 안에 위치한다', () => {
  for (const clusters of [SERVICE_BROAD_CLUSTERS, SERVICE_MAP_CLUSTERS, MAP_CLUSTERS]) {
    const jeju = clusters.find(cluster => cluster.region === '제주');
    assert.ok(jeju);
    assert.ok(jeju.x >= JEJU_ISLAND_BOX.minX && jeju.x <= JEJU_ISLAND_BOX.maxX);
    assert.ok(jeju.y >= JEJU_ISLAND_BOX.minY && jeju.y <= JEJU_ISLAND_BOX.maxY && jeju.y > 0 && jeju.y < 100);
  }
});

test('서비스 권역 확대 좌표는 프레임 안에 있다', () => {
  for (const region of ADMINISTRATIVE_REGIONS) {
    const viewport = regionViewport(region, true);
    for (const school of schoolsInAdministrativeRegion(REAL_UNIVERSITIES, region)) {
      const p = regionMarkerPx(school.id, viewport, true);
      assert.ok(p && p.x >= 0 && p.x <= MAP_DESIGN_FRAME_PX.width && p.y >= 0 && p.y <= MAP_DESIGN_FRAME_PX.height, `${region}: ${school.name}`);
    }
  }
});

test('시·도별 마커 배치는 일반 모바일 크기에서 로고가 겹치지 않는다', () => {
  const area = { width: 336, height: 466 };
  for (const region of ADMINISTRATIVE_REGIONS) {
    const viewport = regionViewport(region, true);
    const schools = schoolsInAdministrativeRegion(REAL_UNIVERSITIES, region);
    const pins = schools.map((school, index) => ({ id: school.id, anchor: mapPinAnchor(regionMarkerPx(school.id, viewport, true)!, area),
      logo: { width: index < 3 ? 32 : 28, height: index < 3 ? 32 : 28 }, label: { width: 58, height: 19 },
      rank: index < 3 ? { width: 75, height: 18 } : undefined, ownSchool: index === 3, selected: index === 3 }));
    const placed = placeWorkspaceMapPins(area, pins, [], 48, point => isMapLand(point, area, viewport));
    assert.equal(placed.size, pins.length, region);
    const logos = [...placed.values()].map(pin => pin.logo);
    for (const [i, a] of logos.entries()) {
      assert.ok(isMapLand({ x: a.x + a.width / 2, y: a.y + a.height / 2 }, area, viewport), region);
      assert.ok(a.x >= 4 && a.y >= 4 && a.x + a.width <= area.width - 4 && a.y + a.height <= area.height - 52, region);
      for (const b of logos.slice(i + 1)) assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, region);
    }
  }
});

test('서비스 대권역과 세부 지역 버블은 고유한 배경색을 사용하고 세부 지역은 확대 범위 안에 있다', () => {
  assert.equal(new Set(SERVICE_BROAD_CLUSTERS.map(cluster => cluster.bg)).size, 6);
  for (const broad of SERVICE_BROAD_CLUSTERS) {
    const children = SERVICE_MAP_CLUSTERS.filter(cluster => childMapRegions(broad.region).includes(cluster.region));
    assert.equal(new Set(children.map(cluster => cluster.bg)).size, children.length);
    const viewport = regionViewport(broad.region, true);
    const points = children.map(cluster => projectToViewport(cluster, viewport));
    for (const [index, point] of points.entries()) {
      assert.ok(point.x >= 10 && point.x <= 90 && point.y >= 10 && point.y <= 90, children[index].region);
      for (const other of points.slice(index + 1)) {
        const dx = (point.x - other.x) * MAP_DESIGN_FRAME_PX.width / 100;
        const dy = (point.y - other.y) * MAP_DESIGN_FRAME_PX.height / 100;
        assert.equal(children[index].size, 'w-11 h-11');
        assert.ok(Math.hypot(dx, dy) >= 48, children[index].region);
      }
    }
  }
});

// Nearby campus anchors preserve the important north/south and east/west relationships.
test('서울 대표 캠퍼스 위치는 노원과 관악, 강서와 송파의 상대 방향을 유지한다', () => {
  const point = (id: (typeof SCHOOL_ID)[keyof typeof SCHOOL_ID]) => SERVICE_NATIONAL_PLACEMENTS[id]!.point;
  assert.ok(point(SCHOOL_ID.seoultech).y < point(SCHOOL_ID.snu).y);
  assert.ok(point(SCHOOL_ID.knsu).x > point(SCHOOL_ID.gangseo).x);
  assert.ok(point(SCHOOL_ID.kw).y < point(SCHOOL_ID.snue).y);
  assert.notDeepEqual(point(SCHOOL_ID.kw), point(SCHOOL_ID.seoultech));
});

test('게임용 배지 색상은 144개 대학에 정의되고 흰 글자 대비가 4.5 이상이다', () => {
  assert.equal(Object.keys(SCHOOL_MAP_PRESENTATION).length, 144);
  assert.equal(SCHOOL_MAP_PRESENTATION[SCHOOL_ID.ajou]?.color, '#2856A0');
  for (const presentation of Object.values(SCHOOL_MAP_PRESENTATION)) {
    assert.ok(presentation, '학교별 지도 표시 데이터가 필요하다');
    const { color } = presentation;
    const rgb = color.slice(1).match(/../g)!.map(v => parseInt(v, 16) / 255);
    const linear = rgb.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
    assert.ok(1.05 / (luminance + .05) >= 4.5, color);
  }
});

test('지역별 가까운 캠퍼스는 색상을 분산하고 소규모 지역은 색상이 중복되지 않는다', () => {
  for (const region of ADMINISTRATIVE_REGIONS) {
    const schools = schoolsInAdministrativeRegion(REAL_UNIVERSITIES, region);
    const colors = schools.map(school => SCHOOL_MAP_PRESENTATION[school.id]!.color);
    assert.equal(new Set(colors).size, Math.min(schools.length, 12), region);
  }
});

test('육지 우선 배치는 충분한 육지 공간이 있으면 해안 밖 로고를 이동한다', () => {
  const area = { width: 336, height: 466 };
  const pin = { id: 1, anchor: { x: 10, y: 100 }, logo: { width: 28, height: 28 }, label: { width: 58, height: 19 }, ownSchool: false, selected: false };
  const placed = placeWorkspaceMapPins(area, [pin], [], 48, point => point.x >= 100);
  const logo = placed.get(1)!.logo;
  assert.ok(logo.x + logo.width / 2 >= 100);
});
