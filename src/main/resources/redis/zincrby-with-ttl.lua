local delta = tonumber(ARGV[1])
local ttl = tonumber(ARGV[3])
if not delta or not ttl or ttl <= 0 then return redis.error_reply('ERR invalid arguments') end
redis.call('ZINCRBY', KEYS[1], delta, ARGV[2])
if redis.call('TTL', KEYS[1]) == -1 then redis.call('EXPIRE', KEYS[1], ttl) end
return 1
