import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useApiClient } from './ApiProvider';
import { allianceKeys, MATCH_REFRESH_MS, useRefetchOnReveal, type AllianceApplicationStatus, type AllianceMatch, type AllianceStatus } from './alliances';
import { ApiError, CLIENT_ERROR_CODES } from './errors';

interface AllianceName { id: number; name: string }
export interface AllianceSummary extends AllianceName { status: AllianceStatus; expiredAt: string; memberCount: number }
export interface AllianceSchool extends AllianceName {
  logoUrl: string | null;
  /** Points this school earned for the alliance (alliance_university.total_score). Only /{id}/universities, once the server sends it. */
  score?: number;
}
export interface ApplicationRow {
  id: number; alliance: AllianceName; university: AllianceSchool; status: AllianceApplicationStatus; createdAt: string;
}
export type InvitationApprovalBlock = 'ALREADY_PROCESSED' | 'ALLIANCE_NOT_ACTIVE' | 'ALLIANCE_FULL' | 'UNIVERSITY_ALREADY_JOINED';
export interface InvitationRow extends ApplicationRow {
  approvalBlockReason: InvitationApprovalBlock | null;
}
export interface MatchRow extends Pick<AllianceMatch, 'id' | 'status' | 'durationHours' | 'requestExpiredAt' | 'scheduledStartAt' | 'startedAt' | 'endedAt'> {
  opponent: AllianceName; direction: 'INCOMING' | 'OUTGOING'; myScore: number | null; opponentScore: number | null;
  result: 'WIN' | 'LOSE' | 'DRAW' | null;
}
interface Page<T> { items: T[]; nextCursor: number | null }

function usePages<T extends { id: number }>(userId: number, path: string, filters: Record<string, string | boolean>, liveAndVisible = false, enabled = true) {
  const client = useApiClient();
  const query = useInfiniteQuery({
    queryKey: [...allianceKeys.lists(userId), path, filters],
    enabled,
    initialPageParam: null as number | null,
    queryFn: async ({ signal, pageParam }) => {
      const page = await client.get<Page<T>>(path, { signal, query: { ...filters, cursor: pageParam ?? undefined } });
      const cursor = page?.nextCursor;
      if (!Array.isArray(page?.items) || (cursor !== null && (!Number.isSafeInteger(cursor) || cursor <= 0
          || (pageParam !== null && cursor >= pageParam) || cursor !== page.items.at(-1)?.id))) {
        throw new ApiError({ kind: 'invalid-response', status: null, code: CLIENT_ERROR_CODES.invalidResponse });
      }
      return page;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: liveAndVisible ? MATCH_REFRESH_MS : false,
  });
  useRefetchOnReveal(liveAndVisible && enabled, query.refetch);
  return query;
}

export function useAllianceDirectory(userId: number, mode: 'recruiting' | 'opponents' | 'history') {
  const filters: Record<string, string | boolean> = mode === 'history' ? { scope: 'MEMBERSHIP_HISTORY' }
    // 연합 찾기도 ACTIVE 전체를 받는다: 정원이 찬 연합은 화면에서 '정원 마감'으로 보여 준다 (recruiting=true면 서버가 빼 버린다)
    : { status: 'ACTIVE' };
  return usePages<AllianceSummary>(userId, '/alliances', filters);
}

export function useAllianceSchools(userId: number, allianceId: number) {
  const client = useApiClient();
  const path = `/alliances/${allianceId}/universities`;
  return useQuery({ queryKey: [...allianceKeys.lists(userId), path], queryFn: ({ signal }) => client.get<AllianceSchool[]>(path, { signal }) });
}

/**
 * The member school names of several alliances at once, keyed by alliance id; an alliance not loaded yet is missing.
 * Shares useAllianceSchools' cache, so alliances whose card is already on screen cost no request; `enabled` off asks for none.
 */
export function useAllianceSchoolNames(userId: number, allianceIds: readonly number[], enabled: boolean): ReadonlyMap<number, string[]> {
  const client = useApiClient();
  const ids = [...new Set(allianceIds)];
  return useQueries({
    queries: ids.map((id) => {
      const path = `/alliances/${id}/universities`;
      return { queryKey: [...allianceKeys.lists(userId), path], queryFn: ({ signal }: { signal: AbortSignal }) => client.get<AllianceSchool[]>(path, { signal }), enabled };
    }),
    combine: (results) => new Map(results.flatMap((result, index) => result.data ? [[ids[index], result.data.map((school) => school.name)] as const] : [])),
  });
}

export function useAllianceApplications(userId: number, visible: boolean, allianceId?: number) {
  return usePages<ApplicationRow>(userId, allianceId === undefined ? '/alliances/applications/me' : `/alliances/${allianceId}/applications`, {}, visible);
}

export function useAllianceInvitations(userId: number, visible: boolean, allianceId?: number, enabled = true) {
  return usePages<InvitationRow>(userId, allianceId === undefined ? '/alliances/invitations/me' : `/alliances/${allianceId}/invitations`, {}, visible, enabled);
}

export type MatchFilters = { status?: AllianceMatch['status']; direction?: 'INCOMING' | 'OUTGOING' };

export function useFilteredAllianceMatches(userId: number, allianceId: number | null, filters: MatchFilters, visible: boolean) {
  const params: Record<string, string> = {};
  if (filters.status) params.status = filters.status;
  if (filters.direction) params.direction = filters.direction;
  return usePages<MatchRow>(userId, `/alliances/${allianceId ?? 0}/matches`, params, visible && filters.status !== 'FINISHED' && filters.status !== 'CANCELED', allianceId !== null && visible);
}

export function useAllianceMatches(userId: number, allianceId: number, history: boolean, visible: boolean) {
  return useFilteredAllianceMatches(userId, allianceId, history ? { status: 'FINISHED' } : {}, visible);
}

/** Only the first page of active matches is needed by the campus score band. */
export function useActiveAllianceMatches(userId: number, allianceId: number | null, visible: boolean) {
  return useFilteredAllianceMatches(userId, allianceId, { status: 'IN_PROGRESS' }, visible);
}
