-- 연합 학교 지원 (SCRUM-187). 대상 학교 점수와 내 기여도만 올리고, 내 학교·학과 점수는 그대로 둔다
-- KEYS[1] rank:univ                     학교 점수 ZSET
-- KEYS[2] rank:univ:{내 학교}:user       개인 기여도 ZSET
-- KEYS[3] dirty:univ   KEYS[4] dirty:user
-- KEYS[5] alliance:{allianceId}:score    연합 점수
-- KEYS[6] match:{matchId}:score       대결 점수
-- KEYS[7] dirty:alliance   KEYS[8] dirty:match
-- KEYS[9] assists:univ:{targetUniversityId}:{nowSec}        이번 초 학교 지원 수
-- KEYS[10] assists:univ:{targetUniversityId}:{nowSec - 1}   직전 초 학교 지원 수
-- KEYS[11] clicks:univ:{targetUniversityId}:{nowSec - 1}    직전 초 학교 클릭 수
-- KEYS[12] attacks:univ:{targetUniversityId}:{nowSec - 1}   직전 초 학교 공격 수
-- ARGV[1] targetUniversityId  ARGV[2] assistScore (정수)  ARGV[3] userId  ARGV[4] contribScore (정수)
-- ARGV[5] allianceId
-- ARGV[6] team(A|B)
-- ARGV[7] matchId
-- ARGV[8] clickCount

local assist = tonumber(ARGV[2])
local contrib = tonumber(ARGV[4])

local univTotal = redis.call('ZINCRBY', KEYS[1], assist, ARGV[1])
local myContrib = redis.call('ZINCRBY', KEYS[2], contrib, ARGV[3])

-- 1분 배치가 바뀐 대상만 DB에 쓰도록 표시
redis.call('SADD', KEYS[3], ARGV[1])
redis.call('SADD', KEYS[4], ARGV[3])

if ARGV[5] ~= '0' then
    redis.call('HINCRBY', KEYS[5], ARGV[1], assist)
    redis.call('SADD', KEYS[7], ARGV[5])
end

if ARGV[6] ~= '' then
    local matchKey = KEYS[6]
    local team = ARGV[6]
    if redis.call('HGET', matchKey, 'trackingVersion') == '1' then
        local clock = redis.call('TIME')
        local now = tonumber(clock[1]) * 1000000 + tonumber(clock[2])
        local ends = tonumber(redis.call('HGET', matchKey, 'endMicros'))
        local field = redis.call('HGET', matchKey, 'member:' .. ARGV[1])
        -- 지원은 대상 학교의 점수에 더해지므로 대상 학교에 기여도를 귀속한다.
        if ends and now < ends and redis.call('HGET', matchKey, 'finalized') == '0'
                and field and string.upper(string.sub(field, 1, 1)) == team
                and redis.call('HEXISTS', matchKey, field) == 1
                and redis.call('HEXISTS', matchKey, team) == 1 then
            local teamScore = tonumber(redis.call('HGET', matchKey, team))
            local memberScore = tonumber(redis.call('HGET', matchKey, field))
            if teamScore and memberScore and teamScore >= 0 and memberScore >= 0
                    and teamScore == math.floor(teamScore) and memberScore == math.floor(memberScore)
                    and assist >= 0 and assist == math.floor(assist)
                    and assist <= 9007199254740991 - teamScore
                    and assist <= 9007199254740991 - memberScore then
                redis.call('HINCRBY', matchKey, team, assist)
                redis.call('HINCRBY', matchKey, field, assist)
                redis.call('SADD', KEYS[8], ARGV[7])
            else
                -- 유효한 원본을 복구하기 전에는 정산을 확정하지 않는다.
                redis.call('HSET', matchKey, 'finalized', 'invalid')
            end
        end
    else
        -- 이전 대결의 점수 표시는 유지하되 불완전한 기여도로 정산하지 않는다.
        redis.call('HINCRBY', matchKey, team, assist)
        redis.call('SADD', KEYS[8], ARGV[7])
    end
end

redis.call('INCRBY', KEYS[9], ARGV[8])
redis.call('EXPIRE', KEYS[9], 5)

local univRank = redis.call('ZREVRANK', KEYS[1], ARGV[1])   -- 0부터 시작
local assistLastSecond = redis.call('GET', KEYS[10]) or '0'
local clickLastSecond = redis.call('GET', KEYS[11]) or '0'
local attackLastSecond = redis.call('GET', KEYS[12]) or '0'

return { univTotal, tostring(univRank + 1), myContrib,
 assistLastSecond, clickLastSecond, attackLastSecond }
