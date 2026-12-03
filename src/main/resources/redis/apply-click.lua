-- KEYS[1] rank:univ                     학교 점수 ZSET
-- KEYS[2] rank:univ:{u}:dept            학과 점수 ZSET
-- KEYS[3] rank:univ:{u}:user            개인 기여도 ZSET
-- KEYS[4] dirty:univ   KEYS[5] dirty:dept   KEYS[6] dirty:user
-- KEYS[7] clicks:univ:{u}:{nowSec}      이번 초 학교 클릭 수
-- KEYS[8] clicks:univ:{u}:{nowSec-1}    직전 1초 학교 클릭 수
-- KEYS[9] alliance:{a}:score            연합 점수 HASH universityId
-- KEYS[10] match:{m}:score               대결 점수 HASH A, B
-- KEYS[11] dirty:alliance  KEYS[12] dirty:match
-- KEYS[13] attacks:univ:{u}:{nowSec-1}     직전 1초 학교 공격 수
-- KEYS[14] assists:univ:{u}:{nowSec-1}     직전 1초 학교 지원 수
-- ARGV[1] universityId  ARGV[2] departmentId  ARGV[3] userId
-- ARGV[4] earnedScore (정수)  ARGV[5] clickCount
-- ARGV[6] allianceId    ARGV[7] team(A|B)
-- ARGV[8] matchId

local earned = tonumber(ARGV[4])

local univTotal = redis.call('ZINCRBY', KEYS[1], earned, ARGV[1])
local deptTotal = redis.call('ZINCRBY', KEYS[2], earned, ARGV[2])
local myContrib = redis.call('ZINCRBY', KEYS[3], earned, ARGV[3])

if ARGV[6] ~= '0' then
    redis.call('HINCRBY', KEYS[9], ARGV[1], earned)
    redis.call('SADD', KEYS[11], ARGV[6])
end

if ARGV[7] ~= '' then
    local matchKey = KEYS[10]
    local team = ARGV[7]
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
                    and earned >= 0 and earned == math.floor(earned)
                    and earned <= 9007199254740991 - teamScore
                    and earned <= 9007199254740991 - memberScore then
                redis.call('HINCRBY', matchKey, team, earned)
                redis.call('HINCRBY', matchKey, field, earned)
                redis.call('SADD', KEYS[12], ARGV[8])
            else
                -- 유효한 원본을 복구하기 전에는 정산을 확정하지 않는다.
                redis.call('HSET', matchKey, 'finalized', 'invalid')
            end
        end
    else
        -- 이전 대결의 점수 표시는 유지하되 불완전한 기여도로 정산하지 않는다.
        redis.call('HINCRBY', matchKey, team, earned)
        redis.call('SADD', KEYS[12], ARGV[8])
    end
end

-- 1분 배치가 바뀐 대상만 DB에 쓰도록 표시
redis.call('SADD', KEYS[4], ARGV[1])
redis.call('SADD', KEYS[5], ARGV[2])
redis.call('SADD', KEYS[6], ARGV[3])

-- 초 단위 학교 클릭 수 (연출용이라 몇 초 뒤 사라져도 됨)
redis.call('INCRBY', KEYS[7], ARGV[5])
redis.call('EXPIRE', KEYS[7], 5)

local univRank = redis.call('ZREVRANK', KEYS[1], ARGV[1])   -- 0부터 시작
local clickLastSecond = redis.call('GET', KEYS[8]) or '0'
local attackLastSecond = redis.call('GET', KEYS[13]) or '0'
local assistLastSecond = redis.call('GET', KEYS[14]) or '0'

return { univTotal, deptTotal, myContrib, tostring(univRank + 1), clickLastSecond, attackLastSecond, assistLastSecond }