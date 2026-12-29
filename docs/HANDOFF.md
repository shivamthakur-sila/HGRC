# Continue on another computer

Written 2026-12-29 for the owner, and for a Claude Code session that starts without the earlier chat.

## Set up

You need [Node.js](https://nodejs.org) 22 or newer, Git and Chrome.

```bash
git clone <address of the private HGRC repository>   # sign in to GitHub with the account that owns it
cd HGRC
npm install
npm run vendor     # copies three.js and the hand-tracking files into vendor/ (not stored in Git)
npm start          # then open http://localhost:8080
```

The clone opens on the branch `hand-steering-build`, which has all the work. `main` is still the original code. The public repository `07Shivamthakur/HGRC` is not up to date (D-012, D-013).

To check that all is well: `npm test` (97 tests, a few seconds). The browser test, `npm run smoke`, takes 10 to 20 minutes.

## Tell Claude this first

> Read docs/HANDOFF.md, docs/decisions.md and the last entry of docs/JOURNEY.md, then continue.

## Bring the old chat along (optional)

The earlier chats are attached to the **private** repository as a release called `chat-history`, not stored in the code. They hold private details, so keep them out of any public repository.

1. Open Claude Code once in the new HGRC folder, say anything, and close it. That creates this project's folder in `.claude/projects` in your home folder; its name ends in `HGRC`.
2. Download `HGRC-chat-history.tar.gz` from the repository's Releases page and unpack it into that folder: `tar -xzf HGRC-chat-history.tar.gz -C <that folder>`.
3. In the HGRC folder, run `claude --resume` and pick the chat.

This has not been tried on a second computer yet. If the old chat doesn't show up, the message above is enough to continue.

## Where the work stands

- **Finished:** the visual overhaul (D-009), and speed and steering (D-011): race speed, gentler gas and braking, steering sensitivity, and a race that starts by itself when both hands are held level.
- **Online:** https://hgrc-sigma.vercel.app. How to update it: [running-and-testing.md §4f](running-and-testing.md#4f-the-hosted-copy-d-012).
- **Not tried with real hands yet:** how strongly half-closed hands brake, how early the gas eases off in corners, and the hands-free start.

## What comes next

1. **Brainstorm the in-race controls** (nothing is designed or approved yet). The owner wants control over speed while racing, and a booster that refills by drifting or staying on the track and is fired with a pinch.
   - Today a pinch uses the picked-up item, so the booster has to share it or replace it.
   - Today a car always moves exactly where it points: it can't slide. Refilling by drifting means building drifting first.
   - How the big games do it: Asphalt fills nitro by drifting and pickups, and a second, well-timed press makes it stronger. Need for Speed Unbound also rewards driving close behind a rival and near misses. Mario Kart gives a bigger boost the longer the drift. Burnout rewards risky driving.
2. **Graphics and design again.** Left over from last time: the race dimmed behind the results screen, and the minor findings in [the overhaul's rulings](blueprint/2026-12-27-visual-overhaul-rulings.md).

## Working rules

- Keep `docs/` current with every change, and add a dated entry with evidence to [JOURNEY.md](JOURNEY.md).
- Original cars, names and interface: no copy of an existing game. Outside art must be CC0.
- Camera pictures never leave the player's device.
- Nothing new is built before the owner has approved the design.
