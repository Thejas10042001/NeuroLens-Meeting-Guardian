# NeuroLens AI — Meeting Guardian

NeuroLens AI is a browser-based meeting experience with a React/TypeScript interface and a Node.js meeting-room service. The interface includes a dashboard and a meeting view; the server provides room-code APIs and Socket.IO signaling for real-time clients.

> **Prototype status:** Treat this repository as a development prototype, not a validated cognitive-assessment or production meeting platform. The cognitive model in `components/cognitiveModel.ts` uses simulated inputs and heuristic calculations. Its attention, stress, and curiosity values are not medical, psychological, or objectively validated measurements.

## Repository layout

- `App.tsx`, `index.tsx`, `components/` — React/TypeScript user interface.
- `components/cognitiveModel.ts` — heuristic cognitive-metric model.
- `server.js`, `roomService.js` — Express API, Redis-backed room creation/retrieval, and Socket.IO signaling.
- `rateLimit.js` — in-process rate limiter for the join-room endpoint.
- `tests/room.test.js` — Jest tests for room-code generation and room API behavior.
- `vite.config.ts` — Vite development-server proxy for `/api` and `/socket.io`.

## Backend setup

### Requirements

- Node.js (use a currently supported LTS release).
- Redis, reachable at `redis://localhost:6379` by default.

### Install and run

The root `package.json` defines the backend dependencies and scripts:

```bash
npm install
npm start
```

Set `REDIS_URL` if Redis is not running at the default address, and `PORT` to override the default server port (3000). The server attempts to connect to Redis before accepting room operations; make sure Redis is available before testing the API.

### Backend tests

```bash
npm test
```

The Jest tests mock the Redis client. They do not verify behavior against a live Redis instance, browser media devices, or end-to-end WebRTC sessions.

## Frontend setup

The root `package.json` declares the React, React DOM, Recharts, Socket.IO client, TypeScript, and Vite toolchain.

Install dependencies and start the Vite development server:

```bash
npm install
npm run dev
```

Create a production frontend bundle and serve it locally for preview:

```bash
npm run build
npm run preview
```

The production bundle is written to `dist/`. The Vite development server proxies `/api` and `/socket.io` to the backend at `http://127.0.0.1:3000`. Start the backend separately with `npm start` and ensure Redis is available.

The `typecheck` script runs TypeScript's compiler without emitting files:

```bash
npm run typecheck
```

The frontend build and typecheck scripts are now declared, but should be run in CI before treating the build as verified. Tailwind utility styles are currently loaded from the Tailwind CDN in `index.html`; a production hardening pass should replace this with a pinned local Tailwind build.

## HTTP API

### Create a room

`POST /api/create-room`

Example request:

```json
{
  "hostId": "example-host"
}
```

A successful response contains a five-character room code and an expiry duration. Room creation uses Redis `SET` with `NX` and an expiry to avoid overwriting an existing code.

### Join / look up a room

`POST /api/join-room`

Example request:

```json
{
  "code": "ABCDE",
  "userId": "example-user"
}
```

The endpoint returns the stored room when it exists, or a not-found response when it does not. The current implementation looks up the room; it does not yet add the supplied user to the participant list.

## Socket.IO events

The server currently supports:

- Client `join-room` with a room code to join a Socket.IO room.
- Client `signal` with a `room` property and signaling payload; the server relays the payload to the other sockets in that room.
- Standard connection and disconnect events.

The signaling relay is a prototype transport layer. Do not expose it to untrusted networks without adding authentication, room-membership authorization, payload validation, and appropriate origin controls.

## Important limitations before production

- The cognitive metrics are heuristic and depend on simulated inputs; do not present them as reliable assessments of a person's mental state.
- The room lookup endpoint currently does not persist a joining participant.
- Socket.IO room joining and signaling are not authenticated or authorized by the server.
- The rate limiter uses process-local memory, so limits are not shared across multiple server instances.
- Multi-instance Socket.IO deployments need a shared adapter (for example, the Socket.IO Redis adapter) and a distributed rate limiter.
- The frontend dependency manifest and verified frontend scripts are incomplete, as described above.
- Browser camera/microphone access requires explicit user permission and a secure context (HTTPS or localhost). Explain clearly what is captured, why it is needed, and whether any media or derived data leaves the device.

## Privacy and responsible use

Request camera or microphone access only when the user starts a feature that needs it. Provide a clear stop control, avoid collecting more data than necessary, and do not infer health, emotion, performance, or employment decisions from the prototype's heuristic scores. Do not commit credentials, tokens, personal data, or real user recordings to the repository.
