const mockRedis = {
    connect: jest.fn(),
    set: jest.fn(),
    get: jest.fn(),
    eval: jest.fn(async (_script, { keys, arguments: args }) => {
        const data = await mockRedis.get(keys[0]);
        if (!data) return null;

        const room = JSON.parse(data);
        room.participants = Array.isArray(room.participants) ? room.participants : [];
        if (!room.participants.includes(args[0])) {
            room.participants.push(args[0]);
        }
        return JSON.stringify(room);
    }),
    on: jest.fn()
};

jest.mock('redis', () => ({
    createClient: () => mockRedis
}));

const request = require('supertest');
const { app, server } = require('../server');
const roomService = require('../roomService');

describe('Room Service & API', () => {
    afterAll((done) => {
        if (server.listening) {
            server.close(done);
        } else {
            done();
        }
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('generateCode creates 5-char alphanumeric string', () => {
        const code = roomService.generateCode();
        expect(code).toMatch(/^[A-Z0-9]{5}$/);
    });

    test('POST /create-room success', async () => {
        mockRedis.set.mockResolvedValue('OK');

        const res = await request(app)
            .post('/api/create-room')
            .send({ hostId: 'test-host' });

        expect(res.statusCode).toBe(200);
        expect(res.body).toHaveProperty('code');
        expect(res.body.code.length).toBe(5);
        expect(mockRedis.set).toHaveBeenCalledTimes(1);
    });

    test('POST /create-room handles collision and retries', async () => {
        mockRedis.set
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce('OK');

        const res = await request(app)
            .post('/api/create-room')
            .send({ hostId: 'test-host' });

        expect(res.statusCode).toBe(200);
        expect(mockRedis.set).toHaveBeenCalledTimes(2);
    });

    test('POST /join-room success', async () => {
        const mockRoom = JSON.stringify({ hostId: 'h1', participants: [] });
        mockRedis.get.mockResolvedValue(mockRoom);

        const res = await request(app)
            .post('/api/join-room')
            .send({ code: 'ABC12', userId: 'u1' });

        expect(res.statusCode).toBe(200);
        expect(res.body.room.hostId).toBe('h1');
    });

    test('POST /join-room not found', async () => {
        mockRedis.get.mockResolvedValue(null);

        const res = await request(app)
            .post('/api/join-room')
            .send({ code: 'INVALID', userId: 'u1' });

        expect(res.statusCode).toBe(404);
    });
});
