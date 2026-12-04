import type { UniversityActivity } from './activity';
import type { ApiClient } from './client';
import type { ActiveItemEffect } from './items';
import type { UniversityDetail } from './universities';

export type CampusSnapshotPart = 'activity' | 'detail' | 'effect';
export interface CampusSnapshot {
  activity: UniversityActivity | null;
  detail: UniversityDetail | null;
  effect: ActiveItemEffect | null;
  failed: string[];
}

export function getCampusSnapshot(client: ApiClient, include: readonly CampusSnapshotPart[], signal?: AbortSignal): Promise<CampusSnapshot> {
  return client.get('/campus/me', { query: { include: include.join(',') }, signal });
}
