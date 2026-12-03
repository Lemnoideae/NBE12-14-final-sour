-- KEYS[1] match:{id}:score, KEYS[2] match:{id}:settlement:snapshot
-- ARGV: 종료 epoch microseconds, A1/A2/B1/B2 학교 ID
if redis.call('HGET', KEYS[2], 'finalized') == '1' then return 1 end
if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
local score = KEYS[1]
if redis.call('HGET', score, 'trackingVersion') ~= '1'
        or redis.call('HGET', score, 'finalized') ~= '0'
        or redis.call('HGET', score, 'endMicros') ~= ARGV[1] then return 0 end
local clock = redis.call('TIME')
if tonumber(clock[1]) * 1000000 + tonumber(clock[2]) < tonumber(ARGV[1]) then return 0 end
local fields = {'aUniversity1Contribution', 'aUniversity2Contribution',
                'bUniversity1Contribution', 'bUniversity2Contribution'}
local seen = {}
for i = 1, 4 do
    local id = ARGV[i + 1]
    if seen[id] or redis.call('HGET', score, 'member:' .. id) ~= fields[i] then return 0 end
    seen[id] = true
end
local function exactNonnegative(field)
    local raw = redis.call('HGET', score, field)
    if not raw or not string.match(raw, '^%d+$') then return nil end
    local n = tonumber(raw)
    if not n or n > 9007199254740991 then return nil end
    return n, raw
end
local a, ar = exactNonnegative('A')
local b, br = exactNonnegative('B')
local c1, r1 = exactNonnegative(fields[1])
local c2, r2 = exactNonnegative(fields[2])
local c3, r3 = exactNonnegative(fields[3])
local c4, r4 = exactNonnegative(fields[4])
if not a or not b or not c1 or not c2 or not c3 or not c4
        or a ~= c1 + c2 or b ~= c3 + c4 then return 0 end
redis.call('HSET', KEYS[2], 'finalized', '1', 'aScore', ar, 'bScore', br,
        'aUniversity1Id', ARGV[2], 'aUniversity2Id', ARGV[3],
        'bUniversity1Id', ARGV[4], 'bUniversity2Id', ARGV[5],
        fields[1], r1, fields[2], r2, fields[3], r3, fields[4], r4)
redis.call('HSET', score, 'finalized', '1')
return 1
