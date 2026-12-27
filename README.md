# ❄️ Snow Bowl Clash

![Snow Bowl Clash](covers/cover-landscape-1920x1080.jpg)

[![Live Demo](https://img.shields.io/static/v1?label=Play%20Live&message=snowball.suyashchandra.com&color=0284c7&style=for-the-badge)](https://snowball.suyashchandra.com)
[![React](https://img.shields.io/static/v1?label=React&message=18&color=61DAFB&style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/static/v1?label=Three.js&message=R3F%20%26%20Rapier&color=000000&style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![TypeScript](https://img.shields.io/static/v1?label=TypeScript&message=5.6&color=3178C6&style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/static/v1?label=Multiplayer&message=Node.js%20%26%20WS&color=339933&style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

**Snow Bowl Clash** is a fast-paced 3D arena snowball brawler built with **React Three Fiber**, **Rapier 3D physics**, and an authoritative **Node.js WebSocket** multiplayer server. Battle up to **16 players per room** across 6 stylized winter arenas, dodge shrinking blizzard storms, grab parachute power-ups, and unlock custom outfits, headgear, and snowball trails.

> **Live Server:** [https://snowball.suyashchandra.com](https://snowball.suyashchandra.com) *(self-hosted on a physical Mac mini behind Cloudflare Tunnel)*

---

## ✨ Features

- **Real-Time 16-Player Online Multiplayer**
  - Authoritative Node.js WebSocket server (`30 Hz` physics/match simulation, `20 Hz` state snapshot broadcasts).
  - **Quick Play** (public rooms with up to 2 CPU bots to keep matches lively), **Play with Friends** (private 6-character room codes + shareable `?roomId=` invite links), and **Solo Mode** (offline play vs bots).
  - Automatic reconnection and visibility-aware keep-alives so mobile players don't lose their lobby when switching apps to share invite codes.
- **6 Distinct 3D Arenas**
  - **Snow Bowl** — Classic alpine snow stadium with snow forts
  - **Snowy Street** — City road with parked cars and cover
  - **Ice Rink** — Slippery pro hockey rink with low-friction ice physics
  - **Castle Yard** — Medieval octagonal stone courtyard
  - **Neon Night** — Midnight aurora hexagonal plaza
  - **Frost Port** — Shipping container dock maze
- **Dynamic Arena Combat**
  - **Parachute Gift Drops**: `Health + Speed Boost`, `Triple Shot` (3-way spread), `Mega Snowball` (heavy knockback + 45 dmg), and `Shield`.
  - **Shrinking Blizzard Storm**: Forces late-match showdowns toward the center of the arena.
  - **Ammo & Knockouts**: 5-snowball regenerating ammo pool, knockback impulses, KO streaks, and customizable match durations (`3 min`, `5 min`, or custom `3–15 min`).
- **3D Locker & Persistent Progression**
  - Earn **Snow Coins** and **XP** from KOs, streaks, match completions, daily quests, and daily comeback bonuses.
  - Live **3D Character Preview** with **6 Parka Outfits**, **4 Headgear Styles**, and **5 Snowball Trails**, saved locally in `localStorage`.
- **Desktop & Mobile Ready**
  - Full keyboard + mouse aiming on desktop, plus adaptive floating touch joystick and action buttons on mobile/tablet viewports.

---

## 🎮 Controls

| Action | Desktop | Mobile / Touch |
|---|---|---|
| **Move** | `W A S D` or `Arrow Keys` | Left floating joystick |
| **Aim & Throw** | Move mouse + `Click` / `F` / `E` | Aim & Throw button |
| **Jump** | `Space` | Jump button |
| **Dash** | `Shift` | Dash button |
| **Pause / Menu** | `Esc` | Menu icon |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    Browser["Browser Client<br/>(React 18 + Three.js + Rapier WASM)"]
    Nginx["Reverse Proxy / Static Web<br/>(Nginx — Gzip + Immutable Assets)"]
    WS["Multiplayer Server<br/>(Node.js + ws — 30 Hz Sim / 20 Hz Broadcast)"]

    Browser -->|"HTTP(S) /"| Nginx
    Browser -->|"WS(S) /ws"| Nginx
    Nginx -->|"Proxy /ws & /health"| WS
```

- **Frontend**: React 18, TypeScript, Vite 6, Tailwind CSS v4, `@react-three/fiber`, `@react-three/drei`, `@react-three/rapier`, `@react-three/postprocessing`, `lucide-react`, and seamless Web Audio looping (`BackgroundMusic.tsx`).
- **Backend (`server/index.mjs`)**: Zero-database, standalone ESM Node.js HTTP + WebSocket server using only `http` and `ws`. Room and match state live in memory (`Map`), with automatic empty-room cleanup after 3 minutes.

---

## 📂 Project Structure

```text
snowballgame/
├── index.html                   # SPA entrypoint
├── index.tsx                    # React root & safe pointer-lock bootstrap
├── App.tsx                      # Lobby, HUD, Locker, matchmaking & lifecycle
├── Game.tsx                     # 3D match scene, physics, projectiles & bots
├── SnowBowlEnvironment.tsx      # 6 arena themes, forts, sky dome & lighting
├── TouchControls.tsx            # Mobile virtual joystick & action buttons
├── input.ts                     # Unified keyboard/pointer/touch input state
├── constants.ts                 # Gameplay tuning, physics & theme constants
├── types.ts                     # Shared TypeScript interfaces
├── components/
│   ├── AnimalCharacter.tsx      # Stylized 3D character renderer
│   ├── HumanoidCharacter.tsx    # Playable fighter model with outfits & hats
│   └── CharacterPreview3D.tsx   # Interactive 3D locker preview
├── utils/
│   ├── multiplayerClient.ts     # WebSocket client, reconnects & snapshot queue
│   ├── progression.ts           # Coins, XP, daily quests & cosmetics catalog
│   ├── sceneRealism.ts          # Procedural PBR materials, sky & aurora shaders
│   └── BackgroundMusic.tsx      # Seamless Web Audio loop player
├── server/
│   └── index.mjs                # Authoritative multiplayer WebSocket + /health server
├── public/music/                # Background soundtrack
├── covers/                      # Promo artwork and preview videos
├── compose.yaml                 # Docker Compose stack (web + multiplayer server)
├── Dockerfile.web               # Multi-stage Vite build -> Nginx static + WS proxy
├── Dockerfile.server            # Minimal Node.js Alpine WebSocket server image
├── nginx.conf                   # SPA serving, gzip, caching & /ws reverse proxy
├── vite.config.ts               # Vite build & manual chunk splitting
└── render.yaml                  # Render.com service blueprint for the WS server
```

---

## 🚀 Local Development

### Prerequisites
- **Node.js 20+** (Node 22 recommended) and `npm`

### 1. Clone & Install
```bash
git clone https://github.com/syshcndr/snowballgame.git
cd snowballgame
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```

`.env` variables:
| Variable | Default | Description |
|---|---|---|
| `VITE_WS_URL` | `ws://<hostname>:8080` | WebSocket server URL baked into the frontend at build time (e.g., `ws://localhost:8080`, `wss://your-server.example.com`, or `/ws` when reverse-proxied on the same origin) |
| `PORT` | `8080` | Port for the Node.js multiplayer server (`server/index.mjs`) |

### 3. Run Locally (Two Terminals)
```bash
# Terminal 1 — Start the multiplayer WebSocket server (default :8080)
npm run server

# Terminal 2 — Start the Vite dev server (default :5173)
npm run dev
```

Open `http://localhost:5173` in your browser. Verify the multiplayer backend health endpoint at `http://localhost:8080/health`.

### 4. Production Build
```bash
npm run build
npm run preview
```

---

## 🐳 Self-Hosting & Production Deployment

The repository includes a ready-to-run Docker Compose stack (zero database required):

```bash
git clone https://github.com/syshcndr/snowballgame.git
cd snowballgame
docker compose up -d --build
```

The game will be live on `http://localhost:8085` (override with `APP_PORT=<port>` in `.env`), with both static assets and multiplayer WebSockets (`/ws`) served from the same origin:
1. **`snowball-web` (`nginx:1.27-alpine`)**: Serves the compiled `dist/` bundle with gzip + immutable asset caching, and reverse-proxies `/ws` (WebSocket upgrade) and `/health` to `snowball-server`.
2. **`snowball-server` (`node:22-alpine`)**: Runs `node server/index.mjs` as non-root `node` with only the `ws` production dependency (~20–25 MiB RAM).

Alternatively, the multiplayer backend alone can be deployed to Render using the included [`render.yaml`](render.yaml) blueprint.

### Verified Self-Hosted Performance (Intel Mac mini i5-8500B, Docker)
| Benchmark | Result |
|---|---|
| **Static HTTP Throughput (`GET /`, 100 concurrency)** | **5,000 req/s**, p50 **18.4 ms**, 0% errors |
| **Multiplayer Load — 48 Active Players (3 full rooms)** | **0 drops**, p50 RTT **11.1 ms** (p95 **24.2 ms**), **19.6 Hz** tick rate |
| **Multiplayer Load — 96 Active Players (6 full rooms)** | **0 drops**, **~5,400 WS msg/s**, **19.6 Hz** tick rate |
| **Combined Container Footprint (Peak 96 Players)** | **~31 MiB RAM**, **~2.7% CPU** |

---

## 🔌 Multiplayer Server API

- **Health Check**: `GET /health` → `200 OK`
  ```json
  { "ok": true, "rooms": 1, "uptimeSec": 342 }
  ```
- **WebSocket Messages (JSON)**:
  - **Client → Server**: `ping`, `quick_join`, `create_room`, `join_room`, `leave_room`, `state`, `throw`, `next_round`
  - **Server → Client**: `pong`, `room_joined`, `room_meta`, `snapshot` (20 Hz), `snowball_spawn`, `hit`, `pickup`, `round_over`, `round_started`, `error`

---

## 📄 Notices & Credits

See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for third-party library and asset attributions.
