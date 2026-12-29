# Multiplayer: split screen and online

> Status: describes the **new-app code as of 2026-12-29** on branch `hand-steering-build`, after the visual overhaul (D-009) and the speed and steering changes (D-011). It is pushed to the private repository (D-013), not yet to the public one (D-012). It was first written for the code of 2026-12-23 (parent commit `f8ca25b`). Line references point at the code as of 2026-12-29. Re-check them after any change: `npm run docs:check` catches anchors past the end of a file, not anchors that have shifted. The online code was hardened later on 2026-12-23. The classic app in [../classic/](../classic/architecture.md) is single-player only.
> Tags: `[CODE]` from reading the source (the default in this doc), `[RUNTIME]` observed on 2026-12-23 (Windows 11, headless Chrome 159, Node 24; see [../running-and-testing.md](../running-and-testing.md)), `[INFERRED]` a reasoned conclusion, `[UNKNOWN]` not determined.
> Line links point at the working tree of 2026-12-23. Re-check them after the code changes.

Related docs: [architecture.md](architecture.md) (app structure, fixed-step simulation), [controls.md](controls.md) (every controller), [ai.md](ai.md) (AI drivers), [rendering-and-audio.md](rendering-and-audio.md) (views, HUD, sound), [known-issues.md](known-issues.md), [../player-guide.md](../player-guide.md).

## 1. Overview

| | Split screen | Online |
|---|---|---|
| Menu entry | "Split screen" | "Online with friends" |
| Humans | 2, on one device | Up to 4, one per device (host + 3 guests) |
| AI cars | 0–6 | 0–4 |
| Who runs the race | That one browser | The host's browser only |
| Network | None | Node server for files and signalling; WebRTC data channels for game traffic |
| Pause | Yes | No. The pause button opens an "Online race" menu for quitting; the race goes on. |

Both modes use the same fixed 60 Hz race simulation as solo races ([architecture.md](architecture.md)). `[CODE]`

### Provisional choices
These were made while building, **without owner confirmation**. They are provisional; see [../decisions.md](../decisions.md).
- Online play is **host-authoritative over WebRTC**, with **room codes** (the blueprint's proposal P-006).
- **4 players at most** per room.
- **No STUN or TURN server by default**, so online play is LAN-only unless a player enters one.
- **No accounts and no chat.**

## 2. Split screen (local multiplayer)

### Set-up `[CODE]`
- "Split screen" opens set-up with exactly two player rows ([app.js:255](../../src/game/app.js#L255), [app.js:282-298](../../src/game/app.js#L282-L298)). Each row picks a controller from the same list as solo play ([app.js:23-33](../../src/game/app.js#L23-L33)): keyboard, hand options, gamepad 1 or 2, phone tilt, touch buttons. See [controls.md](controls.md).
- **Sharing one keyboard:** player 1 gets the WASD layout, player 2 the arrow-key layout ([app.js:370](../../src/game/app.js#L370)). The set-up hints read "WASD + Space" and "arrows + Enter" ([app.js:295](../../src/game/app.js#L295)).
- **Two camera players:** if both pick a hand option, they are switched to `hand-left` and `hand-right`. They share one camera and one hand tracker; each steers with one hand on their half of the image ([app.js:332-334](../../src/game/app.js#L332-L334), [app.js:361-366](../../src/game/app.js#L361-L366)).
- **Cars:** the players are entrants `P1` and `P2`, named from Settings, with their own colours. AI cars (0–6) fill the front of the grid; the humans start at the back ([app.js:535-544](../../src/game/app.js#L535-L544)).
- **One session:** a single `GameSession` with role `local` polls both inputs each frame and feeds them into the same race step ([session.js:132-140](../../src/game/session.js#L132-L140), [session.js:222-244](../../src/game/session.js#L222-L244)).

### Viewports `[CODE]`
- `splitRects(n, w, h)` ([session.js:21-25](../../src/game/session.js#L21-L25)) divides the game area:
  - if it is at least 1.2 times as wide as it is high: two views side by side;
  - otherwise: one view above the other;
  - a gap of about 2 px separates them.
- One canvas holds both views. The 2D view draws each in turn ([view2d.js:41-48](../../src/render/view2d.js#L41-L48)); the 3D view sets a WebGL viewport and scissor per view ([view3d.js:370-386](../../src/render/view3d.js#L370-L386); with the effects, [effects.js:17-49](../../src/render/effects.js#L17-L49)).
- Each player has a HUD panel placed over their view ([hud.js:75-88](../../src/ui/hud.js#L75-L88)). One minimap, at the top right of player 1's view, shows both players' cars ([session.js:198](../../src/game/session.js#L198)).
- The layout is recomputed when the window is resized ([session.js:118-123](../../src/game/session.js#L118-L123)).
- Each human car has its own engine sound, at 0.6 volume when there are two players ([session.js:203-207](../../src/game/session.js#L203-L207)).

### Limits `[CODE]`
- **Two players at most.** Set-up creates two rows, and `splitRects` only makes one or two rectangles.
- **Mirror AR** is hidden in split screen ([app.js:279](../../src/game/app.js#L279)) and needs a single player ([app.js:553](../../src/game/app.js#L553)).
- **Auto-pause when hands are lost** applies only with one player ([session.js:148-160](../../src/game/session.js#L148-L160)). Manual pause works.
- Nothing stops both players choosing the same device, for example both "Gamepad 1". Both cars would then follow the same input. `[INFERRED]`
- **Split screen and online cannot be combined.** Online, each browser has exactly one local player ([app.js:846](../../src/game/app.js#L846), [app.js:891](../../src/game/app.js#L891)).

`[RUNTIME]` The 2026-12-23 browser smoke test ran a split-screen race with two keyboards in the 3D view ([smoke.mjs:853-874](../../scripts/smoke.mjs#L853-L874)). It rendered ([screenshot](../screenshots/2026-12-23_split-screen.png)), and both cars moved: progress 365 and 257 after 3 s with both throttle keys held in the [final run](../evidence/2026-12-23-smoke.json) (408 and 268 in the [first recorded run](../evidence/2026-12-23-smoke-first-run.json)). The test records no frame rate. `[UNKNOWN]`

## 3. Online topology `[CODE]`

- **Host-authoritative.** The host's browser runs the only real simulation. Guests send their inputs and receive the race state ([online.js:1-3](../../src/net/online.js#L1-L3)).
- **Star of WebRTC links.** Each guest has one peer-to-peer connection to the host. Guests never connect to each other.
- **The Node server** ([server.mjs](../../server/server.mjs)) serves the game files and relays connection set-up messages ("signalling") between the host and each guest. Game traffic never passes through it. It uses Node built-ins only.
- **The server is local-only by default.** It listens on `127.0.0.1`, so only the computer it runs on can connect. Play with other devices needs `--host 0.0.0.0` ([server.mjs:330](../../server/server.mjs#L330), section 9).
- **Rooms** have a 4-character code and hold up to 4 players, the host included.
- **No ICE servers by default.** Browsers can then connect only when they reach each other directly, in practice on the same local network. `[INFERRED]`

```mermaid
flowchart LR
  S["Node server: game files and signalling"]
  H["Host browser: the only simulation"]
  G1["Guest 1"]
  G2["Guest 2"]
  G3["Guest 3"]
  H -.->|HTTP, set-up only| S
  G1 -.->|HTTP| S
  G2 -.-> S
  G3 -.-> S
  G1 <-->|WebRTC: inputs up, state down| H
  G2 <--> H
  G3 <--> H
```

### From "Create a room" to the race
There are no separate ICE candidate messages. Each side waits for ICE gathering (at most 2.5 s) and then sends one SDP that already lists its candidates: no trickle ICE ([peer.js:115-145](../../src/net/peer.js#L115-L145)).

```mermaid
sequenceDiagram
  autonumber
  participant H as Host browser
  participant S as Node server
  participant G as Guest browser
  H->>S: POST /api/rooms (name)
  S-->>H: 201 code, token, peerId h
  H->>S: GET poll (long poll, up to 20 s, repeated)
  Note over H,G: The host tells the guest the code, outside the game
  G->>S: POST /api/rooms/CODE/join (name)
  S-->>G: 200 peerId p2, token, hostId h
  G->>S: GET poll (long poll, repeated)
  S-->>H: poll returns join from p2
  Note over H: New peer connection, channels ctl and state, offer, wait for ICE gathering
  H->>S: POST send to p2: SDP offer with candidates
  S-->>G: poll returns signal from h
  Note over G: Apply offer, create answer, wait for ICE gathering
  G->>S: POST send to h: SDP answer with candidates
  S-->>H: poll returns signal from p2
  H-->G: ICE checks and DTLS, directly between the browsers
  Note over H,G: Both data channels open
  H->>G: ctl: welcome, then lobby (lobby goes to every guest)
  Note over H: Host presses Start race
  H->>G: ctl: start (config with the whole map, chunked)
  G->>H: ctl: ready
  Note over H: Waits for every ready, at most 15 s, then the countdown starts
  loop Every guest step (60 Hz)
    G->>H: state: in (sequence number and last 3 inputs)
  end
  loop Every 3rd host step (20 Hz)
    H->>G: state: snap (race state and input acks)
  end
  H->>G: ctl: ev (race events, on steps that have any)
```

Code: [app.js:800-821](../../src/game/app.js#L800-L821) (create), [app.js:854-877](../../src/game/app.js#L854-L877) (join), [online.js:45-74](../../src/net/online.js#L45-L74) (host signalling), [online.js:199-219](../../src/net/online.js#L199-L219) (guest signalling), [app.js:824-852](../../src/game/app.js#L824-L852) (start).

**Late joiners.** A `join` that reaches the host after "Start race" is not connected. The host answers through the server with the signal data `{ busy: true }` ([online.js:47-51](../../src/net/online.js#L47-L51)). The guest turns that into "That race has already started. Join again when the host is back in the lobby." and leaves the room, which frees the slot ([online.js:207](../../src/net/online.js#L207), [app.js:909-916](../../src/game/app.js#L909-L916)).

## 4. Signalling server

### Starting it `[CODE]`
`npm start` runs `node server/server.mjs` ([server.mjs:329-373](../../server/server.mjs#L329-L373)). Step-by-step instructions: [../running-and-testing.md](../running-and-testing.md).

| Option | Default | Meaning |
|---|---|---|
| `--port N` | `PORT` environment variable, else 8080 | Port to listen on |
| `--host ADDR` | `127.0.0.1` (this computer only) | Address to listen on. `0.0.0.0` lets other devices on the network connect. |
| `--cert FILE --key FILE` | none | Both given: serve HTTPS instead of HTTP |
| `--help`, `-h` | | Print usage and exit |

On start it prints the `localhost` address. With `--host 0.0.0.0` it also prints every non-internal IPv4 address and, over plain HTTP, that other devices need HTTPS for the camera. With `127.0.0.1` or `localhost` it prints how to allow other devices: `npm start -- --host 0.0.0.0` ([server.mjs:361-372](../../server/server.mjs#L361-L372)).

### HTTP API `[CODE]`
Routes are in [server.mjs:259-290](../../server/server.mjs#L259-L290); room logic is the `Rooms` class ([server.mjs:75-193](../../server/server.mjs#L75-L193)).

| Method and path | Request | Success | Errors |
|---|---|---|---|
| `GET /api/health` | none | 200 `{ ok: true, rooms }` (number of rooms) | none |
| `POST /api/rooms` | `{ name }` | 201 `{ code, peerId: "h", token }` | 503 when the server has 200 rooms, or no free code after 50 tries |
| `POST /api/rooms/{code}/join` | `{ name }` | 200 `{ code, peerId, token, hostId: "h" }`. Queues `join` for the host. | 404 no such room; 409 room full (4 players); 410 host has left (see note) |
| `POST /api/rooms/{code}/send` | `{ token, to, data }` | 200 `{ ok: true }`. Queues `signal` for player `to`. `data` is any JSON; the server does not inspect it. | 404 no such room or no such player; 403 token not in this room; 403 a guest sending to anyone but the host |
| `GET /api/rooms/{code}/poll?token=…` | none | 200 `{ messages: [...] }`: at once if messages are queued, otherwise when one arrives or after 20 s (then empty) | 404 no such room; 403 token not in this room |
| `POST /api/rooms/{code}/leave` | `{ token }` | 200 `{ ok: true }`, even for an unknown room or token. Removes the player; the others get `left`. | none |

Rules for every request:
- A request target that cannot be parsed as a URL gets 400 "Bad request" before anything else ([server.mjs:250-257](../../server/server.mjs#L250-L257)).
- Every `POST` under `/api/` must have `Content-Type: application/json`, or it gets 415 ([server.mjs:262](../../server/server.mjs#L262)).
- `{code}` must be 4 letters or digits in either case; it is upper-cased before lookup ([server.mjs:264](../../server/server.mjs#L264), [server.mjs:168-172](../../server/server.mjs#L168-L172)).
- An empty body counts as `{}`. Invalid JSON gives 400. A body over 64 KiB gives 413: the server stops reading, sends the reply, then closes the connection ([server.mjs:206-229](../../server/server.mjs#L206-L229), [server.mjs:319](../../server/server.mjs#L319)).
- An unknown `/api/` path gives 404; a known path with the wrong method gives 405; anything unexpected gives 500.
- Responses are JSON with `Cache-Control: no-store` and the security headers below. Errors look like `{ "error": "message" }`.
- Only the host may `send` to anyone. A guest may `send` only to the host, because every link runs between the host and one guest ([server.mjs:110-117](../../server/server.mjs#L110-L117)).
- 410 looks unreachable: removing the host deletes the room, so later joins get 404. `[INFERRED]`

### Messages returned by `poll` `[CODE]`
| `type` | Fields | Sent to | When |
|---|---|---|---|
| `join` | `from` (new peer id), `name` (cleaned) | Host | A guest joined |
| `signal` | `from`, `data` | The `to` of a `send` | Another member called `send`. In this game `data` is `{ sdp }` or, from the host to a late joiner, `{ busy: true }`. |
| `left` | `from` | All remaining members | A member called `leave` or timed out |

The browser client ([signaling.js](../../src/net/signaling.js)) adds one more, `{ type: 'error', error }`, when it stops polling: after HTTP 403 or 404, or after more than 5 failures in a row. Between failures it waits 1 s × the failure count ([signaling.js:43-64](../../src/net/signaling.js#L43-L64)). Its `close()` sends `leave` with `fetch(..., { keepalive: true })` and the JSON content type, so the request can still go out while the page is closing ([signaling.js:66-73](../../src/net/signaling.js#L66-L73)).

### Limits and timeouts `[CODE]`
| Item | Value | Code |
|---|---|---|
| Room code | 4 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (32 symbols; no I, O, 0 or 1), so 1,048,576 codes. Drawn from `crypto.randomBytes`; 256 is a multiple of 32, so there is no modulo bias. | [server.mjs:66](../../server/server.mjs#L66), [server.mjs:80-88](../../server/server.mjs#L80-L88) |
| Players per room | 4, host included | [server.mjs:68](../../server/server.mjs#L68), [server.mjs:102](../../server/server.mjs#L102) |
| Rooms per server | 200 | [server.mjs:67](../../server/server.mjs#L67), [server.mjs:92](../../server/server.mjs#L92) |
| Request body | 64 KiB | [server.mjs:72](../../server/server.mjs#L72) |
| Long-poll wait | 20 s; a new poll from the same player ends the previous one | [server.mjs:119-141](../../server/server.mjs#L119-L141) |
| Queue per player | 300 messages; the oldest is dropped | [server.mjs:186-192](../../server/server.mjs#L186-L192) |
| Player timeout | Removed when they have not polled for over 45 s and have no poll waiting | [server.mjs:150-157](../../server/server.mjs#L150-L157) |
| Room expiry | Deleted when empty, when the host is removed, or after 15 min without any poll | [server.mjs:155](../../server/server.mjs#L155), [server.mjs:165](../../server/server.mjs#L165) |
| Clean-up sweep | Every 10 s, and on each room creation | [server.mjs:247-248](../../server/server.mjs#L247-L248), [server.mjs:91](../../server/server.mjs#L91) |
| Token | 16 random bytes as hex; required for `send` and `poll`. `poll` takes it in the query string. | [server.mjs:181](../../server/server.mjs#L181) |
| Player name | Only letters, digits, space, `_`, `.` and `-` are kept; trimmed; at most 20 characters; empty becomes "Player" | [server.mjs:195-198](../../server/server.mjs#L195-L198) |
| Peer ids | Host `h`; guests `p2`, `p3`, … in join order, never reused within a room | [server.mjs:94](../../server/server.mjs#L94), [server.mjs:104](../../server/server.mjs#L104) |

Because players keep polling during a race, an active room never times out, so the 15-minute expiry practically never fires. Players now send `leave` when the page closes (section 6). If that request is lost, the player is removed roughly 45–55 s after their last poll. `[INFERRED]`

### Static files `[CODE]`
`resolveStatic` ([server.mjs:46-63](../../server/server.mjs#L46-L63)) maps a URL to a file:
1. Drop the query string and percent-decode. Bad encoding: 404.
2. Refuse NUL bytes. `/` and any path ending in `/` mean `index.html` in that folder.
3. Normalise the path. The first segment must be on the **whitelist**: `index.html`, `editor.html`, `favicon.ico`, `src`, `vendor`, `maps`, `classic`, `docs`, `styles` ([server.mjs:43-44](../../server/server.mjs#L43-L44)). So `package.json`, `server/`, `scripts/`, `tests/`, `node_modules/`, `.git` and certificate files are never served.
4. Refuse any segment that starts with `.` (dotfiles).
5. Resolve against the repository root and refuse anything that ends up outside it (traversal).

Then ([server.mjs:291-314](../../server/server.mjs#L291-L314)):
- Only `GET` and `HEAD` are allowed (405 otherwise). Folders and missing files give 404; there are no folder listings.
- `Content-Type` comes from the extension table ([server.mjs:24-41](../../server/server.mjs#L24-L41)); `.world` and `.car` are served as JavaScript for the classic pages. Unknown extensions get `application/octet-stream`.
- **Caching:** `Cache-Control: no-cache` (always revalidate), a weak `ETag` built from the file's size and modification time, and `Last-Modified`. A request whose `If-None-Match` equals the current ETag gets an empty 304. `If-Modified-Since` is not checked.
- **Streaming:** the file is sent with `pipeline`, which closes the file if the client goes away. Read errors are logged and end the reply; they do not stop the server.
- If an error happens after the headers were sent, the response is destroyed instead of getting a second set of headers ([server.mjs:318](../../server/server.mjs#L318)).
- `docs/` is on the whitelist, so these docs are readable by anyone who can reach the server: only this computer by default, the whole LAN with `--host 0.0.0.0`.

### Security headers `[CODE]`
Sent on every response: files, API and errors ([server.mjs:231-238](../../server/server.mjs#L231-L238)).

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(self), microphone=(), geolocation=()` |
| `X-Frame-Options` | `DENY` |
| `Content-Security-Policy` | `frame-ancestors 'none'` (a `<meta>` CSP cannot set this) |

The pages also carry their own CSP in a `<meta>` tag, for example [index.html:8](../../index.html#L8). Not set by the server: `Strict-Transport-Security` and CORS headers.

**Other websites cannot use the API.** A cross-site form or `text/plain` POST gets 415. A cross-site JSON POST makes the browser send a CORS preflight (`OPTIONS`), which this server answers with 405, so the browser never sends the POST. `[CODE]` for the server side, `[INFERRED]` for the browser side.

## 5. WebRTC links

### Data channels `[CODE]`
`PeerLink` ([peer.js](../../src/net/peer.js)) wraps one `RTCPeerConnection` with two data channels. The host creates both; the guest receives them through `ondatachannel` ([peer.js:42-47](../../src/net/peer.js#L42-L47)).

| Label | Settings | Carries |
|---|---|---|
| `ctl` | `ordered: true`, reliable (default) | Lobby, start, ready, race events, back to lobby, room closed |
| `state` | `ordered: false, maxRetransmits: 0` (unreliable) | Inputs (guest to host) and snapshots (host to guest) |

- The link reports "open" once **both** channels are open ([peer.js:71-76](../../src/net/peer.js#L71-L76)).
- Every message is JSON text. A message that fails to parse is dropped silently.
- `send` and `sendState` return `false` and drop the message if the channel is not open.
- `sendState` also drops the message when more than 64 KiB is already waiting in the channel's buffer: old state is not worth queueing ([peer.js:161-167](../../src/net/peer.js#L161-L167)).
- **Closing:** the link reports "close" when the connection state becomes `failed` or `closed`, or when either channel closes. A `disconnected` state, which often recovers by itself, gets **5 s** first; the link closes only if it is still `disconnected` then. The close handlers run only once per link ([peer.js:48-61](../../src/net/peer.js#L48-L61), [peer.js:112](../../src/net/peer.js#L112)).

### Chunking of large control messages `[CODE]`
- A `ctl` message whose JSON is longer than 12,000 characters is split into pieces `{ t: 'chunk', id, i, n, d }`: a random id, the piece index, the piece count and the text slice ([peer.js:147-159](../../src/net/peer.js#L147-L159)). The code comment gives the reason: it stays well under the common 16 KiB message limit ([peer.js:6](../../src/net/peer.js#L6)).
- The receiver checks every piece ([peer.js:88-109](../../src/net/peer.js#L88-L109)):
  - `n` must be a whole number from 1 to 512 (`MAX_CHUNKS`, so about 6 MB per message at most);
  - `i` must be a whole number from 0 to `n − 1`, and `d` a string;
  - `n` must match the other pieces with the same id.
  Pieces that fail are dropped. Repeated pieces are ignored.
- At most 4 messages are reassembled at once (`MAX_PARTIAL`); a fifth drops the oldest unfinished one ([peer.js:7-8](../../src/net/peer.js#L7-L8)).
- The joined text is parsed once all `n` pieces are in. In practice this is the `start` message, which carries the whole map.
- The `state` channel never chunks.

### ICE configuration `[CODE]`
- Each `RTCPeerConnection` gets the player's ICE server list ([peer.js:36](../../src/net/peer.js#L36)). By default the list is empty: the stored setting is `iceServers: ''` ([storage.js:25](../../src/game/storage.js#L25)).
- Settings → Online has a free-text field "STUN/TURN servers" ([index.html:145-148](../../index.html#L145-L148)).
- `parseIceServers(text)` ([peer.js:10-30](../../src/net/peer.js#L10-L30)) splits the text on whitespace and commas, then for each entry:
  - `turn:USER:PASSWORD@host:port` (or `turns:`): a TURN server with a login. The user name and password are URL-decoded, so `@` in a password is written `%40`. It becomes `{ urls: 'turn:host:port', username, credential }`.
  - any other entry starting with `stun:`, `turn:` or `turns:` (any case): a URL without a login.
  - anything else is dropped.
  - The result is `[{ urls: [all URLs without a login] }, ...one entry per TURN login]`, or `[]`.
- The setting is read when a player creates or joins a room. Each side uses its own setting ([app.js:806](../../src/game/app.js#L806), [app.js:866](../../src/game/app.js#L866)).
- The TURN password is stored with the other settings in the browser's `localStorage`, in plain text, and shown in the settings field.
- No trickle ICE: offers and answers wait for gathering to finish or for 2.5 s, whichever comes first. Candidates found after that are never sent ([peer.js:115-127](../../src/net/peer.js#L115-L127)). A slow STUN or TURN server could therefore be missed. `[INFERRED]`

## 6. Game protocol

### Messages `[CODE]`
| Channel | `t` | Direction | Fields | Sent when | Code |
|---|---|---|---|---|---|
| ctl | `welcome` | host → guest | `v` (protocol, 1), `you` (peer id) | Both channels open | [online.js:56-61](../../src/net/online.js#L56-L61). Guests ignore it; the version is never checked. |
| ctl | `lobby` | host → guest | `players: [{ peerId, name, connected }]`, `code` | A guest joins, connects or leaves; back to lobby | [online.js:89-93](../../src/net/online.js#L89-L93) |
| ctl | `start` | host → guest | `config: { mapData, laps, items, seed, speed, entrants }`, `you` | Host presses "Start race" | [online.js:124-143](../../src/net/online.js#L124-L143) |
| ctl | `ready` | guest → host | none | Guest has built the race | [online.js:221-223](../../src/net/online.js#L221-L223) |
| ctl | `ev` | host → guest | `e`: list of race events | Every host step that produced events | [session.js:255](../../src/game/session.js#L255) |
| ctl | `lobby-return` | host → guest | none | Host presses "Back to the lobby" | [online.js:170-175](../../src/net/online.js#L170-L175) |
| ctl | `closed` | host → guest | none | Host leaves the room | [online.js:177-182](../../src/net/online.js#L177-L182) |
| ctl | `chunk` | either | `id, i, n, d` | Any `ctl` message over 12,000 characters | [peer.js:147-159](../../src/net/peer.js#L147-L159) |
| state | `in` | guest → host | `s` (sequence number), `i` (up to 3 encoded inputs) | Every guest step, 60 times a second | [online.js:225-233](../../src/net/online.js#L225-L233) |
| state | `snap` | host → guest | `s` (snapshot), `a` (`{ carId: last applied sequence number }`) | Every 3rd host step, and at once on `go` and `end` | [online.js:159-164](../../src/net/online.js#L159-L164), [session.js:254](../../src/game/session.js#L254) |

- The host acts only on `ready` (on `ctl`) and `in` (on `state`) from a guest. An `in` message only ever drives that guest's own car: the car is looked up from the link the message came on, not from the message ([online.js:95-118](../../src/net/online.js#L95-L118)).
- The guest ignores every `signal` that does not come from the host ([online.js:206](../../src/net/online.js#L206)).
- The guest's code also raises `closed` itself, with a reason ([online.js:207-217](../../src/net/online.js#L207-L217)): `busy` (late join), `host-left` (the server reported the host gone) or `lost` (the link closed). See "Leaving and disconnects" below.
- Entrants in `config`: `{ id, name, kind: 'ai' | 'human', color, level? (AI only), peer? (humans: 'h' or the peer id) }` ([app.js:835-839](../../src/game/app.js#L835-L839)).
- Race events: `count`, `go`, `hit`, `bump`, `lap`, `finish`, `pickup`, `boost`, `shield`, `flash`, `blocked`, `respawn`, `end` ([race.js](../../src/sim/race.js)). Guests use them only for sounds and HUD messages; all state comes from snapshots ([session.js:260-282](../../src/game/session.js#L260-L282)).

### Input encoding `[CODE]`
`encodeInput` turns an input into a 7-number array; `decodeInput` turns it back and clamps it ([online.js:11-21](../../src/net/online.js#L11-L21)).

| Index | Field | Encoded as | Decoded |
|---|---|---|---|
| 0 | `steer` | rounded to 0.001 | clamped to −1…1 |
| 1 | `throttle` | rounded to 0.01 | clamped to 0…1 |
| 2 | `brake` | rounded to 0.01 | clamped to 0…1 |
| 3 | `action` (use item) | 1 or 0 | true only if exactly 1 |
| 4 | `respawn` | 1 or 0 | true only if exactly 1 |
| 5 | `allowReverse` | 0 if `false`, else 1 | false only if exactly 0 |
| 6 | flags | bit value 1 = `autoItem`, 2 = `autoRespawn` | not a whole number: 0 |

- Non-numbers decode to 0. Anything that is not an array decodes to `null` and is skipped.
- `allowReverse` says whether holding brake at a standstill may reverse the car ([car.js:108](../../src/sim/car.js#L108)). Hand steering uses it.
- `autoItem`: an input without an item gesture (hand steering with pinch throttle) uses an item as soon as it gets one ([race.js:119-120](../../src/sim/race.js#L119-L120)).
- `autoRespawn`: a player without a reset button (hands, touch) is put back on track after 4 s stuck or going the wrong way ([race.js:199-209](../../src/sim/race.js#L199-L209)).
- Both flags are applied on the host, which runs the race rules; without the 7th element a remote hand player would lose them.

### Inputs: sequence numbers, resending and host queues `[CODE]`
Guest ([online.js:225-239](../../src/net/online.js#L225-L239)):
- Every step, the guest numbers its input (1, 2, 3, …), stores it and sends `in` with the newest number and the **last 3 inputs**. One lost packet therefore loses no input.
- It keeps the last 180 inputs (3 s) for replay after snapshots.
- It sends inputs during the countdown too; the host's race ignores them until GO.

Host ([online.js:102-118](../../src/net/online.js#L102-L118), [online.js:145-157](../../src/net/online.js#L145-L157)):
- Each remote car has a queue. Inputs numbered at or below the last one accepted are ignored; newer ones are queued.
- If the queue grows past 6, only the newest 2 are kept, so a car catches up after a stall.
- Each host step takes **one** input per remote car. If the queue is empty, the last input is repeated.
- **Stale-input rule:** if nothing has arrived from that guest for 500 ms, or nothing yet, the car gets "no throttle, full brake, no reverse" instead ([online.js:9](../../src/net/online.js#L9), [online.js:154-155](../../src/net/online.js#L154-L155)). A guest whose tab is hidden or whose link stalls therefore stops instead of driving on with the last input.
- The **ack** for a car is the number of the last input taken from its queue. Every snapshot carries the acks of all remote cars.

### Snapshots `[CODE]`
`SNAPSHOT_EVERY = 3` host steps, so 60 / 3 = **20 snapshots a second** ([online.js:7](../../src/net/online.js#L7)). Extra snapshots go out at once on the `go` and `end` events ([session.js:254](../../src/game/session.js#L254)). Snapshots are sent during the countdown too.

`Race.snapshot()` ([race.js:310-340](../../src/sim/race.js#L310-L340)):

| Key | Content |
|---|---|
| `k` | Step number |
| `t` | Race time in seconds, to 0.001 (negative during the countdown) |
| `ph` | Phase: `countdown`, `racing` or `finished` |
| `p` | Pickups as a string of `1` (available) and `0` |
| `c` | One array per car, below |

Per car, in order: `id`, `x`, `y` (0.1), `angle` (0.001 rad), `speed` (0.1), `steer` (0.001), `lap`, `s` (distance along the track, 0.1), `idx` (track sample index), `lapsDone`, finish time or −1, item code or −1 (`boost`, `shield`, `flash`), boost, shield, flash and respawn-ghost timers, best lap, lap start time, wrong-way timer (0.1).

`Race.applySnapshot()` ([race.js:342-380](../../src/sim/race.js#L342-L380)) copies all of this into the guest's race. It marks a car finished once and never un-finishes it, appends a lap time when `lapsDone` goes up, recomputes progress and places. The size of a snapshot in bytes was not measured. `[UNKNOWN]`

### Guest: prediction and reconciliation `[CODE]`
Each 1/60 s step on a guest ([session.js:285-300](../../src/game/session.js#L285-L300)):
1. Send this step's input.
2. If the race is in the `racing` phase and the own car has not finished, move **only the own car** with the same car physics and wall collisions as the host.
3. Advance the race clock; the next snapshot overwrites it.

The guest never runs the race rules: countdown, laps, finish, pickups, items, respawns and car-to-car contacts all come from the host. The race leaves the countdown on a guest only when a snapshot says so.

When a snapshot arrives ([session.js:303-333](../../src/game/session.js#L303-L333)):
1. Store the other cars' positions with the arrival time for interpolation (the last 3 snapshots are kept).
2. Remember where the own car was predicted to be.
3. Apply the snapshot. This also moves the own car to where the host has it.
4. Read the ack for the own car and replay every stored input after it.
5. If the result is less than 60 world units from the prediction, move only 30 % of the way towards it, to hide the correction. Otherwise jump to it.
6. Reset the car's "previous position" so the renderer does not smooth it further.

### Other cars: interpolation `[CODE]`
Every frame, for every car except the own one ([session.js:335-355](../../src/game/session.js#L335-L355)):
- take the last two snapshots, a and b;
- k = (now − arrival of b) / (gap between the arrivals of a and b, at least 16 ms), capped at 1.25;
- position = a + (b − a) × k; the angle turns the short way round.

So other cars are drawn about one snapshot gap (about 50 ms) behind the newest snapshot. When a snapshot is late they are extrapolated by at most a quarter of a gap. `[INFERRED]`

### Starting a race `[CODE]`
Host ([app.js:824-852](../../src/game/app.js#L824-L852), [online.js:124-143](../../src/net/online.js#L124-L143)):
1. The host picks map, laps, pickups, AI count (0–4) and difficulty, its own controller and view, then presses "Start race".
2. The host's controller is prepared first ([app.js:833](../../src/game/app.js#L833)). For hand steering this opens the camera, which can take seconds.
3. Only then are the entrants listed: AI cars first (at most 7 minus the number of guests; the classic neural-network AI is off online), then the host (`id 'h'`), then every **connected** guest (`id` = peer id). Guests still connecting are left out. From here to sending `start` there is no `await`, so no guest can connect in between.
4. `startRace` marks the room as started (later joins get `busy`), creates an input queue for each guest car, sends `start` to every link and waits until every connected guest has sent `ready`, or 15 s.
5. The host builds its race and starts its session with role `host`. The 3-second countdown runs on the host.

Guest ([app.js:884-895](../../src/game/app.js#L884-L895)):
1. Builds the same race from the map data, seed, laps, race speed, pickups and entrants. The **host's** race speed counts; the guest's own choice is not used (D-011, checked in the two-tab smoke case). Its own car is the entrant whose `peer` equals `you`. AI cars get no driver on the guest; snapshots move them.
2. Sends `ready`, then starts a session with role `client`.

The guest's controller was prepared when it joined the room ([app.js:863](../../src/game/app.js#L863)). For hand steering, the camera therefore opens at join time.

**Hand players online** skip the hand-check screen. On both sides, hand inputs start calibrating when the session starts, and a notice says "Hold your hands up, open and level: calibrating during the countdown." ([app.js:590-596](../../src/game/app.js#L590-L596), [app.js:847](../../src/game/app.js#L847), [app.js:892](../../src/game/app.js#L892)).

### Finish, results and back to the lobby `[CODE]`
- The host's race ends when every racer has finished, every human has finished, or 40 s after the winner ([race.js:275-285](../../src/sim/race.js#L275-L285)).
- Each browser shows results 2.2 s after its race reaches `finished` ([session.js:208-211](../../src/game/session.js#L208-L211)). A guest builds its table from its snapshot-fed copy of the race.
- The host's results screen offers "Back to the lobby". Guests see "Waiting for the host to start the next race." and no button ([app.js:642-646](../../src/game/app.js#L642-L646)).
- "Back to the lobby" clears the started flag, removes players who left, sends `lobby-return` and then a fresh `lobby` ([online.js:170-175](../../src/net/online.js#L170-L175)). Guests go back to the online set-up screen ([app.js:900-908](../../src/game/app.js#L900-L908)). The next race gets a new random seed.

### Leaving and disconnects `[CODE]`
**Ways to leave:** "Back" in the lobby, "Menu" on the results screen, or, during a race, the pause button (or Esc or P), which opens the **"Online race" menu**. That menu does not stop the race; it says "The race goes on while this menu is open." and then, for a guest, "If you quit, the computer drives your car", or for the host, "You are the host: if you quit, the race ends for everyone." It hides "Restart". Its "Quit to menu" leaves the room ([app.js:714-738](../../src/game/app.js#L714-L738), [app.js:750-757](../../src/game/app.js#L750-L757)). Closing or reloading the tab also leaves the room: a `pagehide` listener calls the same leave code ([app.js:758-759](../../src/game/app.js#L758-L759)).

| What happens | Host side | Guest side |
|---|---|---|
| Guest leaves by any of the ways above | The link closes and the server sends `left`. In the lobby the guest is removed. During a race a medium AI drives their car to the end ([online.js:76-87](../../src/net/online.js#L76-L87), [session.js:358-361](../../src/game/session.js#L358-L361), [app.js:810](../../src/game/app.js#L810)). | Leaves the room: closes the link and sends `leave` ([app.js:792-798](../../src/game/app.js#L792-L798)) |
| Guest crashes or loses the connection | Same as above, triggered by the link closing | |
| Host leaves by any of the ways above | Sends `closed`, closes the links and leaves the server room, which deletes it. **The race ends for everyone**; no AI takes over the host's car. | Session stops; back to online set-up with "The host closed the room." |
| Host crashes or loses the connection | | The link closes: "The connection to the host was lost." If the server reports the host gone first: "The host closed the room." |
| Late join (race already running) | Replies `busy` | "That race has already started. Join again when the host is back in the lobby." |
| Connection fails while joining | Lobby says "*name* left." | "The connection to the host was lost." |
| Signalling polling stops (403, 404 or 6 failures) | Status "Signalling stopped: …". Open WebRTC links keep working. | Same |

Guest messages: [app.js:909-916](../../src/game/app.js#L909-L916).

- **No reconnect.** A link that stays `disconnected` for 5 s, or fails, is gone for good ([peer.js:48-54](../../src/net/peer.js#L48-L54)).
- A car taken over by the AI still counts as a human for the "every human has finished" rule, because its kind stays `remote` ([race.js:277](../../src/sim/race.js#L277)).

## 7. Hidden tabs: the background ticker `[CODE]`
- The race loop runs on `requestAnimationFrame`, which browsers do not run in hidden tabs. If the host's tab were hidden, the race would stop for everyone.
- So the host also starts `createBackgroundTicker` ([ticker.js](../../src/game/ticker.js), [session.js:110-115](../../src/game/session.js#L110-L115)). It starts a tiny Worker from a Blob URL that posts a message every 16 ms; per the code comment, worker timers keep running in a hidden tab.
- While `document.hidden` is true, each tick runs the host's fixed simulation steps, sends snapshots and events, and nothing else: no drawing, HUD or sound. When the tab is visible again, `requestAnimationFrame` takes over and the ticker does nothing.
- If Worker is unavailable, the ticker silently does nothing ([ticker.js:5-14](../../src/game/ticker.js#L5-L14)).
- Guests have no ticker. A hidden guest stops sending inputs, and after 500 ms the host's stale-input rule brakes that car.
- The host shows its results screen only once its tab is visible again, because that check is in the drawing loop ([session.js:208](../../src/game/session.js#L208)). Guests still get the `finished` phase by snapshot.

History `[RUNTIME]`: both bugs below were found and fixed during the 2026-12-23 smoke test, where host and guest were two windows of one headless Chrome.
- The background window got no `requestAnimationFrame`, so the host's race stayed in the countdown. Fixed by the Worker ticker and the stale-input braking.
- Guest inputs were ignored because `startRace` checked the entrant's `kind` instead of `e.peer`. Fixed ([online.js:129-134](../../src/net/online.js#L129-L134)).

## 8. Privacy and safety

### What players send each other `[CODE]`
- Inputs (the 7 numbers above), snapshots, race events, the race set-up (map data, entrant names and colours) and the lobby (names, connection flags, room code).
- **Never camera images or hand landmarks.** Hand tracking runs in the browser, and only its steering result reaches `encodeInput`, which keeps just the 7 fields ([online.js:11-14](../../src/net/online.js#L11-L14)). The hand-tracking model and WebAssembly files are served from this server's `vendor/` folder ([handTracker.js:33-38](../../src/input/hands/handTracker.js#L33-L38)).
- The app's own requests go only to its own server; the page's CSP allows `connect-src 'self'` only ([index.html:8](../../index.html#L8)). Online, browsers also connect to each other and to any STUN or TURN server the player entered. CSP does not govern WebRTC connections. `[INFERRED]`
- No accounts and no chat (provisional, see [../decisions.md](../decisions.md)). A player name is free text from Settings.

### What the server sees and keeps `[CODE]`
- Everything is **in memory only** (a `Map` of rooms). Nothing is written to disk, and there is no request log; only unexpected 500 errors and file read errors are printed to the console. Everything is gone when the process stops.
- Per room: the code and the time of the last poll. Per player: peer id, token, cleaned name, time of the last poll, and queued messages.
- Queued messages include the SDP offers and answers. These carry ICE candidates, which contain IP addresses and ports (or mDNS host names). `[INFERRED]`
- Like any web server it sees each device's IP address on each request; it does not store it.
- Plain HTTP is the default, so on a LAN the signalling (names and SDP) is unencrypted. WebRTC data channels are always encrypted (DTLS). `[INFERRED]`
- With a STUN server set, that third party learns the player's public IP address. The settings screen says so ([index.html:148](../../index.html#L148)). A TURN server relays the game traffic, still encrypted. `[INFERRED]`

### Trust `[CODE]`
- Guests trust the host completely. A modified host could send any race state.
- The map in `start` goes through the same validating loader as any map: JSON data, never executed ([raceSetup.js:25-26](../../src/game/raceSetup.js#L25-L26)).
- Names are shown with `textContent`, not as HTML ([hud.js:22-25](../../src/ui/hud.js#L22-L25), [app.js:787](../../src/game/app.js#L787)).
- `decodeInput` clamps every value a guest sends.
- Guests cannot signal each other: the server refuses it (403) and the guest ignores signals not from the host.
- Anyone who can reach the server and has the room code can join while the host is in the lobby. The host has no approve or kick control. The server does not rate-limit joins or room creation.

## 9. Playing across devices

| Set-up | Status |
|---|---|
| Two windows on one computer, over `localhost` or `127.0.0.1` (the default) | An online race worked over `127.0.0.1` `[RUNTIME]` (smoke test, see section 10). Browsers treat `localhost` as a secure context, so the camera is allowed there `[INFERRED]`. |
| Other devices on the same LAN over plain HTTP | Needs `npm start -- --host 0.0.0.0`. Keyboard, gamepad and touch are expected to work `[INFERRED]`; not tested. Hand steering does not: browsers allow the camera only on `https://` or `localhost`, and the game says so ([handTracker.js:65](../../src/input/hands/handTracker.js#L65)). |
| Same LAN over HTTPS (`--host 0.0.0.0 --cert … --key …`) | Expected to work, camera included `[INFERRED]`; not tested. Each device must accept the certificate `[INFERRED]`. How to make one: [../running-and-testing.md](../running-and-testing.md). |
| Different networks or the internet | **Not set up.** Needs a server everyone can reach (hosting needs owner approval, per the blueprint), a STUN server for NAT traversal and, on strict networks, a TURN relay. TURN logins can now be entered (section 5); none is provided. |

- Every player must open the **same server address**: signalling uses relative URLs, so it goes to the server the page came from ([signaling.js:3](../../src/net/signaling.js#L3)). The online screen says so ([app.js:763](../../src/game/app.js#L763)).
- With `--host 0.0.0.0` the server is reachable from every network the computer is connected to, for example a public Wi-Fi network, including the API and `docs/` ([server.mjs:8-9](../../server/server.mjs#L8-L9)).

## 10. What has been verified

`[RUNTIME]` on 2026-12-23 (Windows 11, headless Chrome 159, Node 24):
- `npm test`: **42 of 42** tests pass. They include [tests/server.test.mjs](../../tests/server.test.mjs), which asserts:
  - `/` is served as `text/html` with `nosniff`; a `.wasm` file gets `application/wasm`; a classic `.car` save is served as JavaScript;
  - `/package.json`, `/server/server.mjs`, `/node_modules/three/package.json`, `/.git/config`, `/src/../package.json`, `/%2e%2e/package.json` and `/maps/..%2f..%2fpackage.json` all give 404; `resolveStatic` refuses a NUL byte;
  - create, join, poll (the host gets `join`), send (the guest gets the `signal`), and leave (the host gets `left`) work; codes match `^[A-Z2-9]{4}$`;
  - a wrong token gives 403; an unknown room gives 404; a 70 KiB body gives 413 (the test also accepts a failed request);
  - a fifth player gets 409;
  - `encodeInput` and `decodeInput` round-trip and clamp hostile values, and the `autoItem` and `autoRespawn` flags survive the round trip;
  - `parseIceServers` keeps only `stun:`/`turn:` URLs and parses a TURN login, URL-decoding the password;
  - hardening: the request target `//%zz` gets 400 and the server still answers afterwards; a `text/plain` POST gets 415; a guest sending to another guest gets 403 and to the host 200; pages carry `X-Frame-Options: DENY` and `frame-ancestors 'none'`; a repeat request with the ETag gets 304.
- Browser smoke test, online ([smoke.mjs:1148-1201](../../scripts/smoke.mjs#L1148-L1201)): host and guest in **two windows of one headless Chrome on one machine**, over 127.0.0.1, with keyboard controls and no STUN or TURN. After 3 s of throttle, the guest's car had a progress of 435 units as seen on the host in the final run ([2026-12-23-smoke.json](../evidence/2026-12-23-smoke.json), 11 of 11 smoke tests passed). Earlier runs that day gave about 540–645 ([first recorded run](../evidence/2026-12-23-smoke-first-run.json): 645). So guest inputs reached the host. Screenshots: [host](../screenshots/2026-12-23_online-host.png), [guest](../screenshots/2026-12-23_online-guest.png).
- Before measuring, the script waits for the guest's race to reach the racing phase, which on a guest happens only through a snapshot; so snapshots reached the guest. `[INFERRED]`
- In the final run the guest's pause button opened the "Online race" menu while the race stayed in the racing phase. The test then closes the guest window and blanks the host, so quitting from that menu is not exercised.
- Browser smoke test, split screen: see section 2.

Two of the traversal paths in the server test are probably resolved by the test's own URL parser before they are sent (`fetch` treats `%2e%2e` and `..` as dot segments). Only `/maps/..%2f..%2fpackage.json` reaches the server as a traversal attempt. `[INFERRED]`

**Not verified:** two separate devices; a LAN over HTTPS; STUN or TURN; internet play; latency or packet loss; 3 or 4 online players; the host or a guest quitting mid-race, and the AI takeover; late joiners getting `busy`; recovery from a short `disconnected` state; long sessions; bandwidth; frame rates.

## 11. Compared with the blueprint
Plan: [Phase 4a](../blueprint/blueprint.md#phase-4a-friends-on-the-same-screen-proposed) and [Phase 4b](../blueprint/blueprint.md#phase-4b-friends-online-proposed) of the blueprint.

| Blueprint | Built | Verdict |
|---|---|---|
| 2-player split screen: two keyboards, keyboard plus hands, two people sharing one camera | Yes | Follows |
| M4a: 60 fps split screen; works with the network off | Split screen needs no network `[CODE]`; fps not measured | Not verified |
| Up to 4 players joined by room code | Yes | Follows (provisional) |
| One player's game is host and in charge; direct WebRTC data channels (P-006) | Yes | Follows (provisional) |
| Inputs to the host; state back about 20 times a second | 20 snapshots a second | Follows |
| Remote cars move smoothly; own car responds instantly and is corrected | Interpolation; prediction and reconciliation | Follows |
| A small matchmaking service | A signalling relay inside the local file server; nothing hosted | Partly |
| Relay servers for networks that block direct connections | None provided; a player can enter STUN and TURN servers, with TURN logins | Partly |
| Reconnect support | None; only a 5 s grace for a `disconnected` link | Differs |
| No chat at first | No chat | Follows |
| Teams later | Not built | Not started |
| M4b exit criteria: join in 10 s or less; 150 ms lag and 2 % loss; host leaving ends the race cleanly; 30-minute sync | None measured. The host-leaving path exists in code. | Not verified |
| Hosting needs owner approval | Nothing is hosted | Follows |

## 12. Limitations and risks
A summary of what is still open. Numbered issues with status are in [known-issues.md](known-issues.md).
1. **LAN only by default** (provisional), and no STUN or TURN server is provided (section 5). `[CODE]`
2. **No reconnect.** A link that stays `disconnected` for 5 s ends; the player cannot rejoin the running race. `[CODE]`
3. **No join control or rate limits.** About a million room codes can be guessed with no limit; the host cannot approve or kick; the 200-room limit is global, so one client could fill the server. Exposed to the LAN only with `--host 0.0.0.0`. `[CODE]`
4. **`docs/` is served** to anyone who can reach the server (only this computer by default). `[CODE]`
5. **The poll token travels in the query string** ([signaling.js:49](../../src/net/signaling.js#L49)), where proxies or logs could record it. `[CODE]`
6. **Protocol version not checked.** `welcome` carries `v: 1`, but guests ignore it. `[CODE]`
7. **No trickle ICE** and a 2.5 s gathering cap; slow STUN or TURN candidates can be lost. `[CODE]`
8. **An AI-driven car still counts as human** for the finish rule after its player leaves. `[CODE]`
9. **The TURN password is kept in plain text** in `localStorage` and shown in Settings. `[CODE]`
10. **Split screen can pick the same device twice** (section 2). `[INFERRED]`
11. **Dead server paths:** the 410 reply and the 15-minute room expiry practically never apply (section 4). `[INFERRED]`
12. **Online lacks some solo features:** no real pause, no classic neural-network AI, one local player per browser. `[CODE]`

## 13. Source files
| File | Lines | Role |
|---|---|---|
| [src/net/signaling.js](../../src/net/signaling.js) | 74 | Browser client for the signalling API: create, join, send, long poll, leave |
| [src/net/peer.js](../../src/net/peer.js) | 170 | `PeerLink`: one WebRTC connection, two data channels, chunking; `parseIceServers` |
| [src/net/online.js](../../src/net/online.js) | 245 | `OnlineHost` and `OnlineClient`: lobby, start, input queues, snapshots; input encoding |
| [server/server.mjs](../../server/server.mjs) | 373 | Static file server, signalling rooms, command line |
| [src/game/ticker.js](../../src/game/ticker.js) | 24 | Worker-based ticker for hidden host tabs |
| [src/game/session.js](../../src/game/session.js) | 329 | `splitRects`; host stepping; guest prediction, reconciliation and interpolation |
| [src/game/app.js](../../src/game/app.js) | 809 | Set-up screens, split-screen inputs, host start, guest messages, online race menu |
| [src/sim/race.js](../../src/sim/race.js) | 378 | `snapshot()` and `applySnapshot()`; `autoItem` and `autoRespawn` rules |
| [tests/server.test.mjs](../../tests/server.test.mjs) | 116 | Server, hardening, input encoding and ICE parsing tests |
| [scripts/smoke.mjs](../../scripts/smoke.mjs) | 510 | Browser smoke test, including split screen and online |
