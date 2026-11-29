import { useId, useRef, useState } from 'react';
import { errorMessage } from '../api/errors';
import { usePublicUniversityTop, type UniversityRankingPage } from '../api/rankings';
import { schoolBadge } from '../data/schoolBadge';
import { validImageUrl } from '../utils/sharedImages';

const formatScore = new Intl.NumberFormat('ko-KR');

function UniversityLogo({ universityId, name, logoUrl }: Pick<UniversityRankingPage['items'][number], 'universityId' | 'name' | 'logoUrl'>) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (logoUrl && logoUrl !== failedUrl && validImageUrl(logoUrl)) {
    return <img className="guest-school-logo" src={logoUrl} alt="" width={24} height={24} loading="lazy" onError={() => setFailedUrl(logoUrl)} />;
  }
  const { firstSyllable, badgeColor } = schoolBadge({ id: universityId, name });
  return <span aria-hidden="true" className="guest-school-logo guest-school-badge" style={{ backgroundColor: badgeColor }}>{firstSyllable}</span>;
}

/** Only the public scores; no links to personal, department, or visit views. */
export function PublicUniversityTop() {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const { data, error, isPending, isFetching, isPaused, refetch } = usePublicUniversityTop();
  const failed = !isPaused && !isFetching && error;
  const loading = !isPaused && (isPending || isFetching) && !data;

  return (
    <section className="guest-rankings rpg-box" aria-labelledby={titleId}>
      <h2 ref={title} id={titleId} tabIndex={-1}>전국 대학 TOP 10</h2>
      <p className="guest-rankings-caption">로그인 없이 볼 수 있는 대학별 누적 점수예요.</p>
      <div role="status" className="guest-rankings-status">
        {isPaused && '인터넷 연결을 기다리는 중이에요.'}
        {loading && '대학 순위를 불러오는 중이에요.'}
        {failed && '대학 순위를 불러오지 못했어요.'}
        {!isPaused && !failed && data?.length === 0 && '아직 공개된 대학 순위가 없어요.'}
      </div>
      {failed && (
        <div className="guest-rankings-error">
          <p>{errorMessage(failed)}</p>
          <button type="button" className="game-workspace-action" onClick={() => {
            title.current?.focus({ preventScroll: true });
            void refetch({ cancelRefetch: false });
          }}>순위 다시 불러오기</button>
        </div>
      )}
      {!!data?.length && (
        <table aria-labelledby={titleId}>
          <thead>
            <tr><th scope="col">순위</th><th scope="col">대학</th><th scope="col">점수</th></tr>
          </thead>
          <tbody>
            {data.map(({ universityId, rank, name, logoUrl, totalScore }) => (
              <tr key={universityId}>
                <td>{rank}위</td>
                <th scope="row">
                  <div className="guest-school-name">
                    <UniversityLogo universityId={universityId} name={name} logoUrl={logoUrl} />
                    <span>{name}</span>
                  </div>
                </th>
                <td>{formatScore.format(totalScore)}점</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
