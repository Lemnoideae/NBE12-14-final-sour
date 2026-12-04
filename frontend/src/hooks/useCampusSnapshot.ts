import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import { getCampusSnapshot } from '../api/campus';
import type { ActiveItemEffect } from '../api/items';
import { universityKeys, type UniversityDetail } from '../api/universities';
import { userKeys, useMyInfo, type MyInfo } from '../api/users';
import { createCampusPoller } from '../utils/campusPoller';
import type { UniversityActivitySource } from './useUniversityActivity';

/** App owns the single poller; views only register their presence. */
export function useCampusSnapshot(source: UniversityActivitySource | null, seedEffect?: (effect: ActiveItemEffect | null, receivedAt: number) => void) {
  const client = useApiClient();
  const session = useAuthSession();
  const { data: me } = useMyInfo();
  const queryClient = useQueryClient();
  const [views, setViews] = useState(0);
  const [detailPrimed, setDetailPrimed] = useState(false);
  const viewCount = useRef(0);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  useEffect(() => client.session.subscribe(() => {
    if (client.session.getState().status === 'signed-out') setSessionEpoch((value) => value + 1);
  }), [client]);
  const registerCampus = useCallback(() => {
    viewCount.current += 1;
    setViews(viewCount.current);
    return () => {
      viewCount.current -= 1;
      setViews(viewCount.current);
      if (viewCount.current === 0) setDetailPrimed(false);
    };
  }, []);
  const universityId = session.status === 'signed-in' && me && source?.myUniversityId === me.university.id ? me.university.id : null;
  const userId = universityId !== null ? me?.id ?? null : null;
  const identity = userId !== null && universityId !== null ? `${userId}:${universityId}` : null;
  const [settledIdentity, setSettledIdentity] = useState<string | null>(null);
  useEffect(() => { setSettledIdentity(identity); }, [identity]);
  const ready = identity === null || identity === settledIdentity;
  const active = views > 0 && universityId !== null && userId !== null && !!source;
  const hub = source?.hub;
  useEffect(() => {
    if (!active || !hub || universityId === null || userId === null) return;
    const key = universityKeys.detail(universityId, userId);
    setDetailPrimed(false);
    let before: UniversityDetail | undefined;
    const poller = createCampusPoller({
      now: Date.now,
      isHidden: () => document.visibilityState === 'hidden',
      isFresh: () => hub.isFresh(universityId),
      interval: (callback, ms) => { const id = setInterval(callback, ms); return () => clearInterval(id); },
      request: (parts, signal) => {
        before = queryClient.getQueryData<UniversityDetail>(key);
        return getCampusSnapshot(client, parts, signal);
      },
      receive: (snapshot, parts) => {
        const current = queryClient.getQueryData<MyInfo>(userKeys.me);
        if (client.session.getState().status !== 'signed-in' || current?.id !== userId || current.university.id !== universityId) return;
        if (parts.includes('activity') && !snapshot.failed.includes('activity') && snapshot.activity) hub.report(universityId, snapshot.activity);
        if (parts.includes('detail') && !snapshot.failed.includes('detail') && snapshot.detail) {
          const state = queryClient.getQueryState(key);
          if (!state?.isInvalidated && state?.fetchStatus !== 'fetching') {
            queryClient.setQueryData<UniversityDetail>(key, (current) => current === before ? snapshot.detail! : current);
          }
          setDetailPrimed(true);
        }
        if (parts.includes('effect') && !snapshot.failed.includes('effect')) seedEffect?.(snapshot.effect, performance.now());
      },
    });
    const unsubscribe = client.session.subscribe(() => {
      if (client.session.getState().status === 'signed-out') poller.stop();
    });
    poller.start();
    return () => { unsubscribe(); poller.stop(); };
  }, [active, client, hub, queryClient, seedEffect, sessionEpoch, universityId, userId]);
  const campusSource = useMemo(() => source && universityId !== null ? { ...source, registerCampus } : source,
    [source, universityId, registerCampus]);
  return { source: campusSource, active, ready, detailPrimed };
}
