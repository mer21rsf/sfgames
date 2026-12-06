# 🎱 Bingo Party — LAN Bingo for kids (ages 5–12)

A cheerful bingo game for phones, tablets and computers on your home network.
Play alone against computer friends, or host a room and let the whole family join from their own devices.

- **Solo vs Computer** — 1–5 computer friends, Easy / Normal / Hard / Champion
- **LAN Multiplayer** — host a room, others join with a 4-letter code, a QR code, or the "Rooms on this network" list
- **Mixed rooms** — humans and computer players together (up to 8)
- **Practice** — a slow mini game with helper hints, plus an animated "How to Play" on first play
- **Cards** — Big 5×5 (1–75, B-I-N-G-O) or Mini 3×3 (1–30, F-U-N) for little ones
- **Ways to win** — a line, 4 corners, or full card. Ball speed: slow / normal / fast
- **3 graphics styles** you can switch any time, even mid-game: 3D Cartoon, Blocky Voxel, 2D Anime
- **Number announcer** (the device's own voice, English or Filipino), music and sounds all made in code
- Works **fully offline** on your LAN: no CDNs, no ads, no chat, no data collection

---

## 1. Put the files on the server

Copy everything into Apache's web root so it looks like this:

```
/var/www/html/
├── Bingo.html        ← the only file in the root
└── Bingo/            ← everything else
    ├── css/  js/  lib/  assets/  api/  data/
    ├── manifest.webmanifest
    └── README.md
```

```bash
sudo cp -r Bingo.html Bingo /var/www/html/
```

### Requirements
- Apache with PHP **8.1 or newer**
- PHP SQLite support: `sudo apt install php-sqlite3` (Debian/Ubuntu), then `sudo systemctl restart apache2`
- Check it: `php -m | grep -i sqlite` should show `pdo_sqlite`

### Permissions (the game saves rooms in `Bingo/data/`)
```bash
sudo chown -R www-data:www-data /var/www/html/Bingo/data
sudo chmod 775 /var/www/html/Bingo/data
```
(On Fedora/CentOS the web user is `apache` instead of `www-data`. With SELinux also run:
`sudo chcon -R -t httpd_sys_rw_content_t /var/www/html/Bingo/data`)

The database (`data/bingo.sqlite`) and its tables are created automatically on first use.
`data/.htaccess` blocks web access to it. If your Apache ignores `.htaccess` files, add this to your site config:
```apache
<Directory /var/www/html/Bingo/data>
    Require all denied
</Directory>
```

### 3D styles (optional): add Three.js
The 3D Cartoon and Blocky Voxel styles need `three.module.js` in `Bingo/lib/` — see `Bingo/lib/PUT-THREE-JS-HERE.txt`.
In short: download a Three.js release (r160 or newer) on any computer, and copy `build/three.module.js`
(plus `build/three.core.js` if your version has it) into `/var/www/html/Bingo/lib/`.
**Without it the game still works** and quietly uses the 2D Anime style.

---

## 2. Find the server's LAN address

On the server:
```bash
hostname -I
```
Use the first address, e.g. `192.168.1.20`. The game is then at:

```
http://192.168.1.20/Bingo.html
```

⚠️ Open it with the **IP address**, not `localhost` — the QR code and join link use whatever address is in the browser bar. (The lobby shows a warning if it sees `localhost`.)

---

## 3. How kids join from phones and tablets

1. The host taps **LAN Play → Host a Room**. A big 4-letter code and a QR code appear.
2. Everyone else connects to the **same Wi-Fi**, then either:
   - scans the **QR code** with the camera app, or
   - opens `http://192.168.1.20/Bingo.html`, taps **LAN Play**, and types the code or taps the room in **Rooms on this network**.
3. Guests tap **I'm ready!** The host can add computer friends, pick the card and rules, then taps **Start game**.

**Add to Home Screen** for a full-screen, app-like icon:
- iPhone/iPad (Safari): Share button → *Add to Home Screen*
- Android (Chrome): ⋮ menu → *Add to Home screen* / *Install app*

**If someone drops off:** reopen the game and join the same room with the **same name**. They get their seat, card and dabs back.
(The menu also shows a **Rejoin** button.) If a player is away for about 40 seconds, a friendly computer plays their card until they come back.

---

## 4. How to play
Numbers are called one at a time. Find the number on your card and **tap it** to dab it.
Make the winning shape (a line, 4 corners, or a full card), then press **BINGO!**
- A wrong BINGO just says *"Not yet! Keep looking"*, with a short 3-second wait. No penalty.
- Numbers that haven't been called wobble instead of getting dabbed.
- **Helper hints** (on by default) make the called number bounce on your card and the BINGO button glow when you've won.
- **Auto-dab** (Settings) dabs for very young players. They only need to press BINGO.

Keyboard: arrow keys / WASD move, Enter or Space dabs, **B** = BINGO, **P** = pause (host), Esc = menu.
Gamepad: D-pad moves, A dabs, Y/B = BINGO, Start = pause.

---

## 5. Settings
Graphics style, quality (Low / Medium / High / Auto), sound and music volume, number announcer, language (English / Filipino),
big-button side (left/right-handed), auto-dab, helper hints. **For grown-ups:** play-time reminder (20–60 min), and the server address
(only needed for a future phone-app build; leave it empty in the browser). Everything is saved on the device.

---

## 6. Housekeeping
Rooms older than 6 hours are removed automatically. You can also run the cleanup from cron:
```bash
0 * * * * php /var/www/html/Bingo/api/cleanup.php >/dev/null 2>&1
```

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| "Can't reach the game server" | Device must be on the same Wi-Fi. Check the IP with `hostname -I`. Some routers have "AP/client isolation" or a guest network that blocks devices from seeing each other; turn it off or use the main network. Check the firewall: `sudo ufw allow 80/tcp`. |
| "The server can't save games yet" | Fix the `data/` permissions (step 1) and make sure `php-sqlite3` is installed. |
| QR code opens `localhost` | Open the game on the host device using the IP address, not `localhost`. |
| No sound on iPhone/iPad | Tap the screen once (iOS only allows sound after a tap). Check the ring/silent switch and the volume. |
| No number announcer voice | Uses the device's built-in voices. Some Android phones need *Settings → Text-to-speech* set up. Filipino falls back to another voice if no Filipino voice is installed. |
| 3D styles switch back to 2D Anime | `Bingo/lib/three.module.js` is missing (and `three.core.js` for r171+). See step 1. |
| Game feels slow on an old phone | Settings → Quality → Low, or use the 2D Anime style. |
| PHP errors | They're never shown to players. Look in Apache's log: `sudo tail -f /var/log/apache2/error.log` (lines start with `[Bingo]`). |

---

## 8. Test checklist
- [ ] **PC browser** (Chrome, Edge, Firefox): solo game with mouse, then keyboard only (arrows + Enter + B)
- [ ] **Android phone** (Chrome): portrait and landscape, tapping the card, BINGO button, settings sliders
- [ ] **iPhone** (Safari): "Tap to Start" turns on sound, no zoom on double-tap, notch area clear, Add to Home Screen works
- [ ] **iPad**: both orientations, card fills the space nicely
- [ ] **2+ devices in one room**: join by code, by QR, and from "Rooms on this network"; ready status; host adds/removes computer friends
- [ ] Turn Wi-Fi off on a guest for ~10 s, then back on: "Reconnecting…" appears and disappears, and the game carries on
- [ ] Close a guest's browser, reopen, and join with the same name: same card and dabs come back
- [ ] **Switch all 3 styles mid-game** (⚙️ in the game bar): game keeps going, nothing lost
- [ ] **Vs computer at every difficulty**: Easy is slow and misses balls, Champion is very quick
- [ ] Wrong BINGO shows a gentle message; winning shows confetti, stars and the winning line
- [ ] Mini 3×3 card, 4 corners, full card, each ball speed
- [ ] Switch to Filipino: menus and announcer change
- [ ] Play-time reminder appears after the chosen minutes

---

## 9. For later: phone app (APK)
The game is plain HTML/JS with no build step, so it can be wrapped with Capacitor:
put `Bingo.html` (renamed `index.html`) and the `Bingo/` folder in the Capacitor `www` directory.
Set **Settings → Server address** to the LAN server (e.g. `192.168.1.20`); the API already allows cross-origin requests.
Solo and Practice modes work without any server.

## Files
| File | What it does |
|---|---|
| `js/main.js` | Boot, menus, screens, game-screen UI |
| `js/game.js` | Bingo rules + the offline solo/practice engine |
| `js/ai.js` | Computer players |
| `js/net.js` | LAN polling, rooms, rejoin |
| `js/input.js` | One reliable tap for every device (Pointer Events, Touch Events fallback for older iOS, ghost-click protection), keyboard, gamepad |
| `js/audio.js` | Sounds, music and announcer, all generated in code |
| `js/renderer3d.js` / `rendererVoxel.js` / `renderer2d.js` | The three graphics styles |
| `js/fx.js`, `js/qr.js`, `js/i18n.js` | Confetti, offline QR codes, English/Filipino text |
| `api/config.php` | Database, rules, clock-based ball calling, computer players |
| `api/room.php`, `api/state.php`, `api/cleanup.php` | Rooms, game actions, cleanup |
