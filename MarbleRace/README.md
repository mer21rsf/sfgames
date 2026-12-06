# 🎱 Marble Race

Realistic marble racing for the whole family: glass marbles, rainbow toy tracks, spinning
whirlpools, name tags over every marble, and LAN races where each device follows its own marble.

- **Play vs Computer:** up to 10 marbles. Pick the track, track width (Normal / Wide / Extra Wide)
  and computer level (Easy / Normal / Hard / Champion).
- **LAN Play:** up to 16 marbles (people + computer marbles). Kids join with a 4-letter code or by
  scanning the QR code.
- **Track Builder:** snap pieces together (straights, curves, spirals, drops, peg fields, spinners,
  whirlpools), test them, save them, and share them with everyone on the LAN.
- **4 tracks** (about 2½–3½ minutes per race): Rainbow Whirlpool, Jungle Falls, Ice Mountain Spiral,
  Candy Factory.
- **3 looks** (Settings): ✨ 3D Realistic · 🧱 Blocky Voxel · 🎨 2D Anime (top-down).
- **Cameras:** My marble · Leader · TV view · 🗺️ Top view · Overview. Drag to look around,
  pinch or scroll to zoom, double-tap to reset. Tap a name in the list to watch that marble.
- English / Filipino, left-handed layout, break reminder for parents. No ads, no chat, no tracking.

---

## 1. Put the files on the server

```
/var/www/html/
├── MarbleRace.html          ← the only file in the web root
└── MarbleRace/              ← everything else
```

### Uploading with WinSCP (user `yowie`)
1. Open WinSCP and log in to the server as **yowie**.
2. On the right side, open **/var/www/html**.
3. Drag **MarbleRace.html** and the **MarbleRace** folder from the left side to the right side.

If WinSCP says **"Permission denied"**, run this once in PuTTY:

```bash
sudo usermod -aG www-data yowie
sudo chgrp -R www-data /var/www/html
sudo chmod -R g+rwX /var/www/html
sudo find /var/www/html -type d -exec chmod g+s {} \;
sudo setfacl -R -m u:yowie:rwX -m d:u:yowie:rwX /var/www/html
```
Then **log out and back in** (needed after `usermod`), and upload again.

### Let PHP write the database (once)
```bash
sudo apt install php-sqlite3            # if not installed yet (PHP 8.1+)
sudo chown -R www-data:www-data /var/www/html/MarbleRace/data
sudo chmod 775 /var/www/html/MarbleRace/data
sudo systemctl restart apache2
```
The database (`data/marblerace.sqlite`) and its tables are created automatically the first time.

### Keep the database private
`MarbleRace/data/.htaccess` blocks the folder, but only if Apache reads `.htaccess` files. The surest
way is to tell Apache directly (once):
```bash
echo '<Directory /var/www/html/MarbleRace/data>
    Require all denied
</Directory>' | sudo tee /etc/apache2/conf-available/marblerace.conf
sudo a2enconf marblerace && sudo systemctl reload apache2
```
Check: opening `http://SERVER-IP/MarbleRace/data/marblerace.sqlite` should show **Forbidden**.

---

## 2. ⚠️ Add the 3D engine file (one time)

The 3D looks need **Three.js** saved in `MarbleRace/lib/` (no internet is used while playing).
I couldn't download it while building the game, so please add it once. Your server has internet,
so in PuTTY:

```bash
sudo wget -O /var/www/html/MarbleRace/lib/three.module.js \
  https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js
```
(or download that address on a PC and upload it with WinSCP into `MarbleRace/lib/`).

Use version **0.170.0**. It's a single file. Newer versions also need a second file, `three.core.js`.
Without the file the game still works, but it switches to the 2D Anime look and shows a short notice.

---

## 3. Play

1. Find the server's LAN address in PuTTY: `hostname -I` → for example `192.168.1.25`.
2. On any phone, tablet or PC on the same Wi-Fi, open **http://192.168.1.25/MarbleRace.html**
3. Tap **Tap to Start** (this also turns on the sound on iPhone/iPad).

### Racing together on the LAN
- One player taps **📡 LAN Play → ➕ Create Room**, chooses the track, width, computer marbles and
  max players.
- Everyone else taps **LAN Play** and either taps the room in **"Rooms on this network"**, types the
  **4-letter code**, or **scans the QR code** with the phone camera. Nobody types an IP address.
- Everyone picks a marble color (each color can only be used by one player) and design, then taps Ready.
- The host taps **🏁 Start Race**. Each device follows its **own marble** (gold "⭐ name" tag).
- The room creator's device runs the race and sends it to the others, so **keep the host's screen on**
  (the game asks the device to stay awake while racing).
- If someone's Wi-Fi drops, they rejoin with the **same name** and get their seat back.
  If the host leaves, the next player becomes host.

**Add to Home Screen:** in Safari tap Share → *Add to Home Screen*; in Chrome tap ⋮ → *Install app*.
The game then opens full screen like an app.

### Online (over the internet)
The same room codes work if the server is reachable from the internet (domain or port forward):
open `http://your-domain/MarbleRace.html`. To keep it kid-safe, the room list is **only shown on the
LAN**, so online friends must be given the private code. There is no chat, and room creation and joining
are rate-limited.

---

## 4. Windows laptop with IIS
1. Install IIS (Windows Features → Internet Information Services) and **PHP 8.1+**
   (for example with the PHP Manager for IIS, or the PHP zip + FastCGI handler for `*.php`).
2. In `php.ini` turn on `extension=pdo_sqlite` and `extension=sqlite3`.
3. Copy `MarbleRace.html` and the `MarbleRace` folder into `C:\inetpub\wwwroot\`.
4. Give the IIS user write access to the data folder (Command Prompt as administrator):
   `icacls C:\inetpub\wwwroot\MarbleRace\data /grant "IIS_IUSRS:(OI)(CI)M"`
5. `MarbleRace/web.config` adds the needed file types (.json, .webmanifest, .js) and
   `MarbleRace/data/web.config` blocks the database folder. Nothing is tied to a fixed IP address:
   use whatever address `ipconfig` shows, e.g. `http://192.168.1.40/MarbleRace.html`.
6. If phones can't connect, allow **World Wide Web Services (HTTP)** in Windows Firewall.

---

## 5. Add a new built-in track
1. Copy `MarbleRace/maps/map04.js` to `map05.js` and change `id`, `name`, `theme` and the list of pieces.
   Piece types: `straight, left, right, uleft, uright, zigzag, drop, helixL, helixR, pegs, spinners, whirlpool`.
   Themes: `rainbow, jungle, ice, candy`. The start gate and the finish run-out are added automatically.
2. Add one line to `MarbleRace/maps/index.json`:
   `{ "id": "map05", "name": "My Track", "file": "map05.js", "color": "#ff9f1a", "icon": "🚀" }`

Tip: build it first in the **Track Builder**, test it, and copy the pieces into the file.
About 22–25 pieces with 3 whirlpools makes a race of 2½–3½ minutes.

---

## 6. Make the Android app with the App Builder (DellAI machine)
1. Zip **MarbleRace.html** together with the **MarbleRace** folder. Both go at the top of the zip,
   and the zip must include `lib/three.module.js`.
2. Upload the zip to the App Builder. The app information is in **`MarbleRace/app.json`**
   (display name, store name "Marble Race: Whirlpool Run", package id `com.yowie.marblerace`, version,
   orientation, icons). Icons are in `MarbleRace/assets/icons/` (512 and 1024 px).
3. In the app, LAN play finds your game server automatically. It tries the last server used, then
   scans the Wi-Fi network. If it can't find it, set the address once in
   **Settings → Advanced → Server address**.
4. **Host phone as server (no PC needed):** the game already has the room server built in
   (`js/net.js`, `HostTransport` + `LocalRoomServer`, same rules as the PHP files). The App Builder's
   Android wrapper only has to give the WebView this small bridge:
   ```
   window.AppHostBridge.startServer(port, "mrHostRequest") -> true/false
       // start a tiny HTTP server on the phone (port 8080)
   // for every request call: window.mrHostRequest(reqId, method, path, queryString, body)
   window.AppHostBridge.respond(reqId, status, contentType, body)
   window.AppHostBridge.getLocalIp() -> "192.168.1.57"
   ```
   When the bridge exists, the **📱 Host on this phone** button appears in LAN Play. Other phones in
   the app then find that phone (port 8080) by scanning, and join with the code.
5. Android back button: it pauses during a race and goes back a screen elsewhere.
   Only network permissions are used; no ads and no tracking (fits the Play Store Families policy).

---

## 7. Troubleshooting
| Problem | Fix |
|---|---|
| "3D library not found — using 2D style" | Add `MarbleRace/lib/three.module.js` (section 2). |
| LAN: "Can't reach the game server" | Same Wi-Fi? Open `http://SERVER-IP/MarbleRace/api/ping.php`. It should show `"app":"MarbleRace","ok":true`. |
| ping.php shows `db: check data/ folder permissions` | Run the `chown`/`chmod` commands in section 1 (IIS: the `icacls` command). |
| ping.php shows an error / downloads | PHP isn't running: `sudo apt install libapache2-mod-php php-sqlite3` and restart Apache. |
| No sound on iPhone/iPad | Tap the screen once (Tap to Start), and turn off silent mode. |
| Slow on an older phone | Settings → Quality → Medium or Low (Auto lowers it by itself when it gets slow). |
| Guests see "The host left the race" | The host's screen turned off or the host left. After 20 seconds the room returns to the lobby with a new host. |
| Leaderboard says "Can't reach the game server" | The leaderboard needs the PHP server (it isn't kept on a host phone). |

Files: `js/game.js` race physics · `js/tracks.js` track pieces & builder · `js/renderer3d.js`,
`rendererVoxel.js`, `renderer2d.js` the three looks · `js/net.js` rooms · `js/editor.js` Track Builder
· `api/*.php` server (rooms, state, leaderboard, shared tracks, ping, cleanup).

---

## 8. Test checklist
- [ ] **PC browser** (Chrome/Edge/Firefox): menu, solo race, every camera, ⏩ speed, names on/off, full screen.
- [ ] **Android phone:** Tap to Start, drag to look and pinch to zoom (two fingers) with no page scrolling or zooming.
- [ ] **iPhone:** sound after the first tap, notch area OK, Add to Home Screen opens full screen.
- [ ] **iPad (Safari):** taps, drags, two-finger pinch, portrait and landscape.
- [ ] **2+ devices in one room joined only by the code** (and one by QR scan): each follows its own marble, all see the same order.
- [ ] **Big room:** 16 players (open extra browser tabs with different names); the room fills at the max.
- [ ] **Online room** over the internet: join by code works, and the room list stays empty online.
- [ ] **Leaderboard:** finish a solo race, then check Today / All time for that track and width.
- [ ] **Switch all 3 looks** in Settings (3D Realistic, Blocky Voxel, 2D Anime), then race again in each.
- [ ] **Switch tracks and widths** (Normal / Wide / Extra Wide).
- [ ] **Computer levels:** race at Easy, Normal, Hard and Champion.
- [ ] **Track Builder:** add, move and delete pieces, undo, Save, Test Race, Share, then open it on another device.
- [ ] **Windows IIS laptop:** ping.php OK, a LAN race works from a phone.
- [ ] **APK** from the App Builder: the app finds the server; Host on this phone works once the bridge is added; the back button pauses.
