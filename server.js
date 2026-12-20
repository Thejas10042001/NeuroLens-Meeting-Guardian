
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { createClient } = require('redis');
const path = require('path');
const roomService = require('./roomService');
const rateLimit = require('./rateLimit');

// Configuration
const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// Setup App
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
        methods: ["GET", "POST"],
        credentials: true
    },
    transports: ['polling', 'websocket']
});

// Redis Client
const redisClient = createClient({ url: REDIS_URL });
redisClient.on('error', (err) => console.error('Redis Client Error', err));

(async () => {
    if (process.env.NODE_ENV !== 'test') {
        try {
            await redisClient.connect();
        } catch (e) {
            console.warn("Redis connection failed. Ensure Redis is running.");
        }
    }
})();

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- API Endpoints ---

/**
 * POST /create-room
 * Body: { hostId: string, meta: object }
 * Returns: { code: string, expiresIn: number }
 */
app.post('/api/create-room', async (req, res) => {
    try {
        const { hostId, meta } = req.body;
        if (typeof hostId !== 'string' || !hostId.trim()) {
            return res.status(400).json({ error: 'hostId is required' });
        }

        const result = await roomService.createRoom(redisClient, hostId.trim(), meta);

        if (!result) {
            return res.status(503).json({ error: 'Failed to generate unique room code. Please try again.' });
        }

        res.json(result);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

/**
 * POST /join-room
 * Body: { code: string, userId: string }
 * Returns: { room: object } with the participant persisted in Redis.
 * Protected by Rate Limiter.
 */
app.post('/api/join-room', rateLimit.check, async (req, res) => {
    try {
        const { code, userId } = req.body;
        if (typeof code !== 'string' || !code.trim() ||
            typeof userId !== 'string' || !userId.trim()) {
            return res.status(400).json({ error: 'Code and userId are required' });
        }

        const roomData = await roomService.addParticipant(redisClient, code.trim(), userId.trim());

        if (!roomData) {
            return res.status(404).json({ error: 'Room not found or expired' });
        }

        res.json({ room: roomData });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// --- Socket.io Logic ---

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join-room', (code) => {
        if (typeof code !== 'string' || !code.trim()) return;
        socket.join(code.trim().toUpperCase());
        console.log(`Socket ${socket.id} joined room ${code}`);
    });

    socket.on('signal', (data) => {
        if (!data || typeof data !== 'object' || typeof data.room !== 'string' || !data.room.trim()) {
            return;
        }
        const { room, ...msg } = data;
        socket.to(room.trim().toUpperCase()).emit('signal', msg);
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// Start Server
if (process.env.NODE_ENV !== 'test') {
    server.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

module.exports = { app, redisClient, server };
