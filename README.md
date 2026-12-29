# HGRC: hand-steered racing

A browser racing game you steer with your bare hands in front of a webcam: hold them up like a steering wheel and turn. Race AI drivers, a friend on the same screen, friends on your local network, or your own best lap. Keyboard, gamepad and phone controls work too.

> **Status (2026-12-23):** built and checked with automated tests in headless Chrome using a **test camera image**. **Not yet tried with real hands or by a real player.** See [docs/current/known-issues.md](docs/current/known-issues.md).

## Quick start

Needs [Node.js](https://nodejs.org/) 22 or newer and a recent Chrome.

```bash
npm install
npm run vendor    # copies three.js and MediaPipe into vendor/, downloads the hand-tracking model and the CC0 art once
npm start         # then open http://localhost:8080/
```

Allow the camera when the browser asks. To play with other devices on your network, see [docs/running-and-testing.md](docs/running-and-testing.md#2-other-devices-and-https).

## What's in it

| | |
|---|---|
| **Play modes** | Race against AI (Easy, Medium, Hard), split screen for 2, online for up to 4 on a local network (room codes), time trial against your ghost |
| **Controls** | Hands: a two-hand wheel or one hand, with fist = brake and pinch = item. Also keyboard, gamepad, and phone tilt or touch. |
| **Maps** | 6 bundled tracks (3 circuits, plus 2 city sprints and a city circuit from OpenStreetMap data), and a map editor with OpenStreetMap import |
| **Graphics** | three.js 3D view (low, medium or high quality), a 2D view, and "mirror AR" that races over your camera image |
| **Privacy** | Camera images are analysed in the browser and never stored or sent. Online play sends only inputs and car positions. Everything is served from your own machine; the page blocks other connections. |

Play it online: https://hgrc-sigma.vercel.app (online rooms work only when you run the game's own server).

How to play: [docs/player-guide.md](docs/player-guide.md).

## Development

```bash
npm test               # unit tests (node:test), about 3 s
npm run smoke          # end-to-end test in headless Chrome, about 15-20 min
npm run docs:check     # checks the links in the docs
npm run maps           # rebuilds maps/*.json (only after changing scripts/build-maps.mjs)
```

No build step: the game is plain ES modules served by [server/server.mjs](server/server.mjs), which also passes the connection messages for online play.

Documentation lives in [docs/](docs/README.md): architecture, controls, AI, maps, rendering, multiplayer, known issues, decisions, provenance and a dated development journey.

## The classic version

The original HGRC pages (blue-marker webcam steering, phone tilt, a neural-network AI trainer and the world editor) are kept unchanged in [classic/](classic/) and served at http://localhost:8080/classic/. They are documented in [docs/classic/](docs/classic/architecture.md).

## Licence and credits

- **No licence has been chosen yet**, so the project isn't ready for public release. Open points are in [docs/provenance.md](docs/provenance.md).
- Parts of the code derive from Radu Mariescu-Istodor's self-driving-car and "Virtual World" courses `[INFERRED]`, both in the classic files and in their ports under `src/`.
- Bundled libraries: three.js (MIT) and MediaPipe Tasks Vision (Apache-2.0).
- City maps: © OpenStreetMap contributors (ODbL).
