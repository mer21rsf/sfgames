# 🚢 Battleship — LAN sea battle for kids

The classic two-player guessing game, built for your home server. You can play against the computer
(Easy, Normal, Hard or Champion) or against a friend on another phone, tablet or PC on the same Wi-Fi.

- **3 looks**, switchable at any time in ⚙️ Settings: **3D Cartoon** (Three.js), **Block World** (voxel) and **2D Anime**.
- Missiles fly in an arc and leave smoke trails. A **hit** makes a fireball, sparks, debris and a shockwave, then leaves a burning fire on that square. A **miss** throws up a water column with ripples. When a ship sinks, it tilts and goes down with bubbles.
- Detailed ship models: a carrier with an angled flight deck, jets, a helicopter and a radar island; a battleship with 3 triple-gun turrets and a tall superstructure; a cruiser; a submarine; and a destroyer. Turrets swing around to aim before they fire.
- English and Filipino. No ads, no chat and no outside links. It works fully offline on your LAN.

---

## 1. Files

```
/var/www/html/
├── Battleship.html          ← the only file in the web root
└── Battleship/
    ├── css/style.css
    ├── js/ (main, game, ai, session, net, input, audio, i18n, qr, renderer3d, rendererVoxel, renderer2d)
    ├── lib/three.module.js  ← YOU ADD THIS (step 2)
    ├── lib/get-three.sh
    ├── assets/img/          (app icons)
    ├── api/ (config.php, game_logic.php, room.php, state.php, cleanup.php)
    ├── data/                (SQLite database, created automatically)
    ├── manifest.webmanifest
    └── README.md
```

## 2. Add Three.js (needed for the 3D and Block World looks)

The game never loads anything from the internet while playing, so Three.js has to sit in `Battleship/lib/`.
You need **exactly this file**: `three.module.js` from **three.js version 0.160.0**.

**Easiest way:** your server has internet, so run this once:

```bash
sh /var/www/html/Battleship/lib/get-three.sh
```

**By hand:** download <https://unpkg.com/three@0.160.0/build/three.module.js> on any computer, then
copy it with WinSCP to `/var/www/html/Battleship/lib/three.module.js`.

> Use version 0.160.0. Newer versions split Three.js into two files (`three.module.js` + `three.core.js`).
> If you ever use a newer version, copy **both** files into `lib/`.

If the file is missing, the game still works. It switches to the 2D Anime look and shows a short note on the start screen.

## 3. Install on the server

PHP 8.1+ with SQLite is needed. On Ubuntu/Debian:

```bash
sudo apt install php php-sqlite3 libapache2-mod-php
sudo systemctl restart apache2
```

Copy `Battleship.html` and the `Battleship` folder into `/var/www/html/`. You can use WinSCP as `yowie`.
If WinSCP says **Permission denied**, run the same group/ACL fix you used for the other games, or:

```bash
sudo chown -R yowie:www-data /var/www/html/Battleship /var/www/html/Battleship.html
sudo chmod -R g+rwX /var/www/html/Battleship
```

The game saves rooms in `Battleship/data/`, so Apache must be able to write there:

```bash
sudo chown -R www-data:www-data /var/www/html/Battleship/data
sudo chmod 775 /var/www/html/Battleship/data
```

`data/.htaccess` blocks web access to the database. This only works if Apache allows `.htaccess`
(`AllowOverride All` for `/var/www/html`). The database holds only game rooms, nothing private.

## 4. Play

1. Find the server's LAN address: `hostname -I` (for example `192.168.1.20`).
2. On any device on the same Wi-Fi, open `http://192.168.1.20/Battleship.html`.
3. **Vs computer:** 🤖 Play vs Computer → pick a level → place ships (or 🎲 Mix) → Ready!
4. **With a friend:** 📡 LAN Play → 🏠 Host a Game. The screen shows a 4-letter room code and a QR code.
   The friend picks 📡 LAN Play → 🔑 Join a Game. They can type the code, tap the room in
   "Rooms on this network", or scan the QR code with a phone camera.
5. No friend around? The host can press 🤖 **Add Computer** in the lobby.

**Controls:** On a phone or tablet, tap a square on the enemy sea to aim, then tap it again or press 🚀 FIRE.
On a PC, click to fire. You can also use the arrow keys plus Enter, R to turn a ship while placing,
V to switch the view and Esc for the menu.

**iPhone/iPad:** Safari → Share → *Add to Home Screen* gives a full-screen app icon.

### Good to know
- If a player's tab closes, the computer takes over their ships after about 45 seconds. Opening the game again
  and joining with the **same name** gives them their seat back. The 🔁 Rejoin button on the menu does the same.
- If a player presses Quit, the computer finishes the game for them, so the other kid can keep playing.
- Rooms older than 6 hours are deleted automatically. You can also run `php /var/www/html/Battleship/api/cleanup.php`.
- **For grown-ups (⚙️ Settings):** sound/music volume, an optional break reminder (20–60 min), Fire button left/right side.
- Graphics **Auto** picks a quality for the device, then turns it down if the game runs slowly.

## 5. Troubleshooting

| Problem | Fix |
|---|---|
| "3D files are missing" note | Do step 2 (`three.module.js` in `Battleship/lib/`). |
| "Can't reach the game server" | Is PHP installed and the device on the same Wi-Fi? Open `http://IP/Battleship/api/room.php?action=list` — it should show `{"ok":true,...}`. |
| "The server data folder needs permission" | Run the `chown`/`chmod` commands for `Battleship/data` in step 3. |
| "Is PHP installed?" | `sudo apt install php libapache2-mod-php php-sqlite3` and restart Apache. |
| The QR code shows `127.0.0.1` | You opened the game as `localhost` on the server itself. Open it with the LAN IP instead. |
| No sound on iPhone | Make sure the ring/silent switch is not on silent, then tap ▶️ Tap to Start. |
| Slow on an old tablet | ⚙️ Settings → Graphics → Low, or switch to the 2D Anime look. |

**App/APK later:** the code has no hard-coded server address. In a wrapped app (e.g. Capacitor), set
⚙️ Settings → For grown-ups → *Server address* to the LAN IP of the server.

## 6. Test checklist

- [ ] PC browser (Chrome/Edge/Firefox): vs computer, all 4 levels
- [ ] Android phone: portrait + landscape, placing ships by tap and by drag, aiming + FIRE
- [ ] iPhone/iPad (Safari): sound after Tap to Start, no zooming on double-tap, notch area OK
- [ ] 2 devices in one room (host + join by code, list and QR)
- [ ] Close one tab mid-game → computer takes over → rejoin with the same name
- [ ] Switch 3D Cartoon → Block World → 2D Anime during a game (board stays the same)
- [ ] Practice mode shows the parrot hints; Filipino language
- [ ] Victory and "Great try" screens, Play Again in both modes
