# HGRC player guide

How to play HGRC: a racing game you can steer with your bare hands in front of a webcam, or with a keyboard, gamepad or phone.

> **Status (2026-12-23):** this guide describes the game as built on 2026-12-23. It was checked against the game in an automated browser, using a test camera image instead of real hands. **No person has played it yet**, so how hand steering feels with real hands, and the tips below about it, are still to be confirmed. Developer details are in [README.md](README.md).

## 1. What you need

- A computer with a **webcam** for hand steering, or a keyboard or gamepad.
- **Google Chrome** (the browser the game was tested in). Other browsers may work but haven't been tried.
- Someone to start the game server once (see [running-and-testing.md](running-and-testing.md#1-running-the-new-app)). Then open the address it prints, normally **http://localhost:8080**.

The first time you use hand steering, the browser asks to use your camera. Choose **Allow**.

## 2. Ways to play

Pick one from the main menu. In the 3D view, a computer-driven race plays behind the menu. It stops as soon as you open another screen, follows your Graphics choices, and is a still picture if your device is set to reduce motion. To turn it off, choose "2D top-down" under Graphics.

| Mode | What it is |
|---|---|
| **Race against AI** | You against up to 7 computer drivers. Choose their level: Easy, Medium, Hard or Mixed. |
| **Split screen (2 players)** | Two people on one computer, each with half of the screen. |
| **Online with friends** | Up to 4 people, each on their own computer, on the **same network** (for example the same home Wi-Fi). See section 7. |
| **Time trial (ghost)** | Race alone against your own best time. Your best run comes back as a see-through "ghost" car to chase. |
| **Map editor** | Draw your own track or import real streets (section 8). |
| **Classic version** | The original HGRC pages, kept as they were. |

## 3. Starting a race

1. Choose a mode.
2. **Map:** pick one of the tracks, or load a map file someone sent you.
3. **Race:** choose the **race speed**: Slow (90 km/h), Medium (120 km/h, the default) or Fast (150 km/h). It applies to every car. Start with Slow if you keep hitting the walls. Online, the host's choice counts for everyone, and time-trial records are kept per speed. Then set the number of laps, the opponents and their level. "Pickups" turns the items on or off (section 6).
4. **Players:** choose each player's controls.
5. **Graphics** (open the fold at the bottom of the options): "3D" looks better; "2D top-down" is lighter for older computers. Lower the **Quality** if the game stutters. **High** adds skid marks when you slide through a corner and sparks when you hit a wall. **Auto** is the default: it starts at Medium (Low on a phone or tablet) and, if the game can't keep up while you race, lowers the graphics one step at a time with a short notice; the level it reaches is kept for your next races. To let Auto start over, pick another level and then Auto again. The time hand tracking takes doesn't count, so with hand steering Auto keeps the realistic look unless the graphics themselves are too slow. **Sky** picks a day sky or a sunset, with a low sun, lit windows and brighter headlights (above Low; the menu always shows the day sky). **Speed effects** blurs the edges of the picture and adds light streaks when you drive near top speed or boost (above Low, one player only). It is off by default if your device is set to reduce motion. Above Low, bright lights also glow slightly.
6. Press **Start**. If you chose hand steering, the hand check comes next (section 4).

The race starts after a 3-2-1 countdown. Finish all the laps, or reach the end of a sprint, before the others.

**During the race:** your place, lap and time are at the top left (your best lap appears under the time once you have one), the track map is at the top right, your speed is at the bottom right and your item at the bottom left.

**After the race:** the results show the top three on a podium next to the full table. **Race again** uses the same map and settings, **Change map** goes back to the race set-up, **Menu** returns to the main menu. (Online races have no Change map: the host picks the next map in the lobby.)

**Pause:** press **Esc** or **P**, or the **II** button at the top. From the pause screen you can resume, restart or quit. Online races can't be paused: there the **II** button opens a menu for leaving while the race goes on.

**Back on the road:** if you're stuck or going the wrong way, press **R** (keyboard) or **Y** (gamepad) to be put back on the track. The game also does this by itself if you leave the track for more than about a second. Hands and touch have no reset button, so for them the game also resets a car that has been stuck, or going the wrong way, for 4 seconds.

## 4. Steering with your hands

### Two-hand wheel (the default)
- Hold both hands up in front of the camera, **open**, as if resting them on a steering wheel. Don't grip: a fist means brake.
- **Turn them together** to steer: raise one hand and lower the other.
- The car **accelerates by itself**, and eases off when you steer hard at speed.
- **Half-close both hands** to slow down gently; the more you close them, the harder it brakes.
- **Make two fists** to brake fully. Keep them closed to reverse when you've stopped.
- **Pinch** your thumb and index finger together to use an item.

### One hand
Choose "Hand: one hand" in the player's controls.
- Hold one hand up, **open**, with your palm or the back of your hand to the camera, and **tilt it** to steer.
- The gestures are the same as with two hands: a **half-closed hand** slows gently, a **fist** brakes (keep it closed to reverse), a **pinch** uses an item.

For split screen with two people using hands, the game gives each player half of the camera picture: player 1 on the left, player 2 on the right.

### The hand check before the race
The check screen shows the camera picture with your tracked hands drawn on it, a bar that shows your steering, and a list that ticks itself.
1. Hold your hands up, open and level, the way you'll hold them at the start. "Both hands seen" and "Hands level" tick.
2. **Keep holding them steady: after a second the race starts by itself**, no click needed. It first takes a second to set "straight ahead" to your natural hand position. If your hands drop out of the picture, it waits for them again. (**Calibrate and race** does the same with a click.)
3. No camera, or tracking won't work? Press **Use keyboard instead**.

### If the game loses your hands
- For a moment the car carries on straight.
- After about **2 seconds** without your hands, the car brakes. In a solo race the game **pauses** and shows "Hands lost". Show your hands again to carry on.

### Tips (to be confirmed with real players)
- Rest your elbows on the desk so your arms don't tire.
- A plain background behind your hands helps tracking.
- Light your hands from the front, not from behind.
- Keep both hands in the picture; the left and right edges of the camera are easy to drift out of.

### Hand settings (Settings screen, right column)
| Setting | What it does |
|---|---|
| Steering sensitivity | From 1 (Low) to 10 (High), default 6. Higher turns the car more for the same movement of your hands. |
| Dead zone | Small wheel angles that count as "straight" (0–10°, default 3°). |
| Throttle | **Automatic** (default; fists brake), **Push hands forward to go**, or **Pinch to accelerate**. |
| Invert steering | Swaps left and right. |
| Show the camera preview while racing | A small picture of your hands in the corner. |
| Pause a solo race when hands are lost | On by default. |

## 5. Other controls

| Control | Steer | Go | Brake / reverse | Use item | Back on track |
|---|---|---|---|---|---|
| Keyboard (one player) | ← → or A D | ↑ or W | ↓ or S | Space or Shift | R |
| Keyboard, split screen, player 1 | A D | W | S | Space | R |
| Keyboard, split screen, player 2 | ← → | ↑ | ↓ | Enter | Backspace |
| Gamepad | Left stick | RT | LT | A | Y |
| Phone (tilt) | Tilt the phone | Automatic | Hold **BRAKE** | **ITEM** | — |

Gamepads and phones haven't been tested on real devices yet.

## 6. Pickups

When pickups are on, drive through a **blue box** on the track to get an item. Use it with a pinch, Space, Enter, gamepad A or the ITEM button. With the **Pinch to accelerate** throttle setting, the pinch is busy, so items are used as soon as you pick them up.

| Item | Effect |
|---|---|
| **Boost** | A short burst of extra speed. |
| **Shield** | For 5 seconds, protects you from the next flash. |
| **Flash** | Dazzles the cars just ahead of you for 2 seconds: they steer and accelerate less. |

Drivers further back tend to get the more useful items. Time trials have no pickups.

## 7. Online with friends

Everyone must be on the **same network** and reach the computer that runs the game server.

1. One player (the **host**) picks **Online with friends**, chooses the map and settings, and presses **Create a room**. A 4-letter **room code** appears.
2. The others pick **Online with friends**, type the code and press **Join**.
3. When everyone shows up in the lobby, the host presses **Start**. Empty places can be filled with AI cars.

Things to know:
- Hand steering on another computer needs a **secure (https) address** for its camera. The person who runs the server has to set that up ([running-and-testing.md](running-and-testing.md#2-other-devices-and-https)). Keyboard and gamepad work without it.
- Keep the game's tab open until the race ends. A guest who leaves (II → Quit, or closing the tab) is replaced by a computer driver. If the **host** leaves, the race ends for everyone.
- Playing between different networks needs extra servers (STUN/TURN) entered under **Settings → Online**. That hasn't been tested.

## 8. Making your own maps

Open **Map editor** from the menu.

1. **New**, then use the **Roads** tool: click to add points; each new point joins the selected one. Drag to move. Right-click to delete.
2. Use the **Route** tool: click the points in driving order. The first one is the start line. For a **circuit**, end back near the start.
3. Choose **Circuit** (laps) or **Sprint** (A to B) and the road width. The **Check** list tells you when the track is ready.
4. **Regenerate buildings and trees** to decorate it.
5. **Save to my maps** to see it in the game's map list, or **Export file** to send it to someone. **Test drive** starts a race on it at once.

Keys: **G** roads, **T** route, **M** markings. Pan with the right mouse button or by holding Space; zoom with the wheel. Over a road, **O** makes it one-way and **R** reverses it.

**Real streets:** **Import OpenStreetMap…** explains how to copy street data for a small area from the overpass-turbo.eu website and paste it in. Maps made this way must keep the credit "© OpenStreetMap contributors"; the editor adds it for you.

Saved maps, best times and settings stay in this browser on this computer. **Settings → Delete saved settings, ghosts and custom maps** clears them all.

## 9. Privacy

- The camera picture is analysed **on your computer only**. It is never stored and never sent anywhere, not even in online races, which send only steering and car positions.
- The hand-tracking files are served by the game server itself. The page blocks connections to other websites.
- No account, no sign-in and no chat.

## 10. Problems and fixes

| Problem | Try this |
|---|---|
| "Camera not allowed" or no picture | Allow the camera in the browser's address bar, then press Back and Start again. Close other apps that use the camera. |
| Hands are not found | More light on your hands; a plainer background; move back so both hands fit in the picture. |
| Steering feels jumpy or slow | Lower the graphics quality, or switch to the 2D view. The check screen shows how many frames per second the tracking manages. |
| Car pulls to one side | Do the hand check again with your hands level. |
| No sound | Click or press a key once; browsers keep sound off until you do. |
| "WebGL is not available" | The game switches to the 2D view by itself. |
| A friend can't join | Same network? Code typed correctly? Is the host still in the lobby? Joining a race already under way doesn't work. |
