# Tawid! — hop across the road

A blocky 3D road-crossing game for the family LAN server. Hop your chick across roads full of
jeepneys and tricycles, ride logs over rivers, dodge trains, collect coins and unlock new characters.
Scores go on a shared board on the server (Today and All time).

## Files
```
/var/www/html/
├── Tawid.html            ← the only file in the web root
└── Tawid/
    ├── css/style.css
    ├── js/   main.js (menus, drawing, controls) · game.js (rules) · gl.js (3D engine) · models.js (all models) · audio.js (all sounds)
    ├── api/  config.php · leaderboard.php · ping.php
    ├── data/ (score database, created automatically — blocked from the web)
    ├── assets/icons/ icon-512.png · icon-1024.png
    ├── manifest.webmanifest · app.json
    └── README.md
```
Everything works offline: no internet, no CDN, no image or sound files (models and sounds are made in code).

## Install with WinSCP
1. Log in to DellAI as `yowie`, go to `/var/www/html`.
2. Upload `Tawid.html` and the whole `Tawid` folder.
3. Let the web server write the score database (one time):
   ```
   sudo chown -R www-data:www-data /var/www/html/Tawid/data
   ```
4. Play at `http://<server-ip>/Tawid.html` (find the IP with `hostname -I`).

If WinSCP says "Permission denied", run this once, then log out and back in:
```
sudo usermod -aG www-data yowie
sudo chgrp -R www-data /var/www/html
sudo chmod -R g+rwX /var/www/html
sudo find /var/www/html -type d -exec chmod g+s {} \;
sudo setfacl -R -m u:yowie:rwX -m d:u:yowie:rwX /var/www/html
```
The game needs PHP with SQLite (`sudo apt install php-sqlite3` if scores say "offline").

## How to play
- Phone/tablet: tap anywhere to hop forward, swipe left/right/back to turn. Arrow buttons show on touch screens (Settings → Arrow buttons).
- PC: arrow keys or WASD, Space hops forward, P pauses.
- Don't stand still too long — an eagle swoops down after a few seconds!
- Coins unlock characters: Sisiw, Pato, Baboy, Muning, Kalabaw, Palaka, Dragon, Estudyante.
- Type a name on the menu to get on the score board.

Coins, characters and best score are saved on each device (browser storage). The score board is shared on the server.

## Windows laptop (IIS)
Install PHP for IIS with `extension=pdo_sqlite` enabled, copy the same files into `C:\inetpub\wwwroot`, and give
the IIS user write access to `Tawid\data`. The included `data\web.config` blocks the database from the web.

## APK (App Builder)
Zip `Tawid.html` together with the `Tawid` folder and upload it to the App Builder. App name, package id
(`com.yowie.tawid`), version and icons are in `Tawid/app.json`. The score board needs the DellAI server on the
same Wi-Fi; the game itself plays fine without it.

## Troubleshooting
- Black screen: the device or browser has WebGL turned off — try Chrome or Safari.
- "Scores are offline": check PHP SQLite is installed and `Tawid/data` is owned by `www-data`.
- Old version still showing: refresh the page (pull down on phones).
