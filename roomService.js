const crypto = require('crypto');

const CODE_LENGTH = 5;
const TTL_SECONDS = 3600; // 1 Hour
const MAX_RETRIES = 10;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// Update a room atomically while preserving its remaining expiry time.
const ADD_PARTICIPANT_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value then
    return false
end

local room = cjson.decode(value)
if type(room.participants) ~= 'table' then
    room.participants = {}
end

for _, participant in ipairs(room.participants) do
    if tostring(participant) == ARGV[1] then
        return cjson.encode(room)
    end
end

table.insert(room.participants, ARGV[1])
local remaining_ttl = redis.call('PTTL', KEYS[1])
redis.call('SET', KEYS[1], cjson.encode(room))
if remaining_ttl >= 0 then
    redis.call('PEXPIRE', KEYS[1], remaining_ttl)
end

return cjson.encode(room)
`;

function generateCode() {
    let code = '';
    const bytes = crypto.randomBytes(CODE_LENGTH);
    for (let i = 0; i < CODE_LENGTH; i++) {
        const randomIndex = bytes[i] % ALPHABET.length;
        code += ALPHABET[randomIndex];
    }
    return code;
}

/**
 * Creates a room with a unique code.
 * Uses Redis SET NX to ensure atomicity.
 * Retries on collision.
 */
async function createRoom(redisClient, hostId, meta = {}) {
    let retries = 0;

    while (retries < MAX_RETRIES) {
        const code = generateCode();
        const key = `room:${code}`;

        const roomData = {
            hostId,
            createdAt: Date.now(),
            meta,
            participants: []
        };

        const result = await redisClient.set(key, JSON.stringify(roomData), {
            NX: true,
            EX: TTL_SECONDS
        });

        if (result === 'OK') {
            return { code, expiresIn: TTL_SECONDS };
        }

        retries++;
    }

    return null;
}

async function getRoom(redisClient, code) {
    const normalizedCode = code.toUpperCase();
    const key = `room:${normalizedCode}`;

    const data = await redisClient.get(key);
    if (!data) return null;

    return JSON.parse(data);
}

/**
 * Adds a participant exactly once, atomically, without extending the room TTL.
 * Returns the updated room, or null when the room does not exist.
 */
async function addParticipant(redisClient, code, userId) {
    const normalizedCode = code.toUpperCase();
    const key = `room:${normalizedCode}`;
    const result = await redisClient.eval(ADD_PARTICIPANT_SCRIPT, {
        keys: [key],
        arguments: [userId]
    });

    return result ? JSON.parse(result) : null;
}

module.exports = {
    createRoom,
    getRoom,
    addParticipant,
    generateCode
};
