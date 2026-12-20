const mockRedis = {
    connect: jest.fn(),
    set: jest.fn(),
    get: jest.fn(),
    eval: jest.fn(),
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

    test('POST /create-room rejects non-string and blank host IDs', async () => {
        const invalidType = await request(app)
            .post('/api/create-room')
            .send({ hostId: { id: 'test-host' } });
        const blankValue = await request(app)
            .post('/api/create-room')
            .send({ hostId: '   ' });

        expect(invalidType.statusCode).toBe(400);
        expect(blankValue.statusCode).toBe(400);
        expect(mockRedis.set).not.toHaveBeenCalled();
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

    test('POST /join-room persists the participant and returns the updated room', async () => {
        const updatedRoom = { hostId: 'h1', participants: ['u1'] };
        mockRedis.eval.mockResolvedValue(JSON.stringify(updatedRoom));

        const res = await request(app)
            .post('/api/join-room')
            .send({ code: 'abc12', userId: 'u1' });

        expect(res.statusCode).toBe(200);
        expect(res.body.room).toEqual(updatedRoom);
        expect(mockRedis.eval).toHaveBeenCalledWith(
            expect.stringContaining('PTTL'),
            { keys: ['room:ABC12'], arguments: ['u1'] }
        );
    });

    test('POST /join-room returns 404 when the room does not exist', async () => {
        mockRedis.eval.mockResolvedValue(null);

        const res = await request(app)
            .post('/api/join-room')
            .send({ code: 'INVALID', userId: 'u1' });

        expect(res.statusCode).toBe(404);
    });

    test('POST /join-room validates required fields and types', async () => {
        const missingUser = await request(app)
            .post('/api/join-room')
            .send({ code: 'ABC12' });
        const invalidUser = await request(app)
            .post('/api/join-room')
            .send({ code: 'ABC12', userId: { id: 'u1' } });
        const invalidCode = await request(app)
            .post('/api/join-room')
            .send({ code: 12345, userId: 'u1' });

        expect(missingUser.statusCode).toBe(400);
        expect(invalidUser.statusCode).toBe(400);
        expect(invalidCode.statusCode).toBe(400);
        expect(mockRedis.eval).not.toHaveBeenCalled();
    });
});
