# 🃏 Card Hall

Kid-friendly card games for your own LAN server. It works on phones, tablets and PCs.

| Game | Players | Notes |
|---|---|---|
| **Pusoy Dos** | 2–4 | Filipino Big Two. The player with 3♣ starts. Order is 3 → 2, suits ♣ < ♠ < ♥ < ♦ |
| **Tong-its** | 2–3 | Melds, Sapaw, Call DRAW, TONG-ITS. A player with no meld down is Burned |
| **Crazy Eights** | 2–6 | Match the suit or number. 8s are wild |
| **Go Fish** | 2–6 | Collect books of four |
| **Pares Pares** | 1–6 | Memory game. Pairs must match number AND color. Board size: 8, 12 or 18 pairs |
| **Poker** | 2–8 | Texas Hold'em with **pretend chips only**. They reset every game. No real money |
| **Hearts** | 4 | Pass 3 cards, follow suit, avoid ♥ (1 point) and Q♠ (13). Shoot the moon! Length: 1 round, to 50 or to 100 |
| **Solitaire** | 1 | Klondike. Tap a card to move it, or tap a card and then where it goes. Undo, hint, auto-finish, draw 1 or 3 |

Modes: **Play vs Computer** (Easy, Normal, Hard, Champion), **pass-and-play** (up to 4 friends on one device), **LAN** (host or join with a 4-letter code or QR), mixed humans + computers, and **Practice with hints**.

---

## 1. Put the files on the server

Only **one file** goes in the web root. Everything else goes in the folder:

```
/var/www/html/
├── CardHall.html        ← the only file in the root
└── CardHall/            ← everything else
```

Upload both with WinSCP as usual.

## 2. Add the 3D engine (one file, one time)

The 3D Cartoon and Blocky Voxel looks need **three.js r160** saved as `CardHall/lib/three.module.js`. The server has internet, so run:

```bash
wget -O /var/www/html/CardHall/lib/three.module.js https://unpkg.com/three@0.160.0/build/three.module.js
```

(Or download that link on a PC and upload it into `CardHall/lib/` with WinSCP.)
Use **r160** exactly. Newer versions split three.js into two files.
Without this file the game still works: it switches to the flat 2D look and shows a small notice.

## 3. Permissions (needed for LAN play)

The PHP code stores rooms in a small SQLite database in `CardHall/data/`. Apache must be able to write there:

```bash
sudo apt install php-sqlite3            # if not installed yet (PHP 8.1+)
sudo chown -R www-data:www-data /var/www/html/CardHall/data
sudo chmod 775 /var/www/html/CardHall/data
sudo usermod -aG www-data yowie         # so WinSCP uploads keep working
sudo systemctl restart apache2
```

**Hide the database from browsers.** `CardHall/data/.htaccess` already says `Require all denied`, but Apache only reads it when `AllowOverride` is on. If `http://SERVER/CardHall/data/cardhall.sqlite` downloads a file, add this to your Apache site config and restart Apache:

```apache
<Directory /var/www/html/CardHall/data>
    Require all denied
</Directory>
```

## 4. Find the server's LAN address

```bash
hostname -I        # e.g. 192.168.1.10
```

Open **`http://192.168.1.10/CardHall.html`** on any device on the same Wi-Fi.
Open it using the IP address, not `localhost`, so the QR code in the lobby works on the kids' phones.

## 5. How kids join

1. The host taps **Play with Friends → Host a game** and picks a game.
2. The lobby shows a big **room code** and a **QR code**.
3. The others scan the QR, or tap **Play with Friends**, type the code (or tap the room in "Rooms on this network") and tap **Join**.
4. The host can add **computer players**, set the difficulty, and tap **Start game**.

- **Refreshed or lost Wi-Fi?** Join again with the **same name** to get the same seat back.
- **Idle player?** After about 40 seconds a computer plays their turn until they come back.
- **Rooms** are deleted automatically after 6 hours. To clean up on a schedule instead: `*/30 * * * * php /var/www/html/CardHall/api/cleanup.php`

## 6. iPhone / iPad

- The **Tap to Start** screen is required. iOS only allows sound after a tap.
- For a full-screen app: in Safari tap **Share → Add to Home Screen**.

## 7. Chat, voice and easy view (new)

**💬 Chat** (LAN rooms, in the lobby and during the game)
- Tap 💬 at the top to open the chat; tap ✕ to close it. On phones it opens as a pop-up at the bottom.
- A red number on 💬 shows unread messages. New messages also pop up briefly and appear as speech bubbles over the player.
- There are quick buttons (👋 Hi!, 👍 Nice!, ⏰ Your turn!…) for kids who can't type fast.
- To keep it kid-safe, bad words (English and Filipino) are starred out, links are removed, messages are limited to 120 letters, and the server keeps only the last 200 messages per room. Rooms are deleted after 6 hours.

**🎧 Voice**
- Tap 🎧 → **Join voice**. You hear everyone whose mic is on. **Your mic starts OFF**.
- Tap 🔇/🎤 at the top (or the big button in the voice panel) to turn your own mic on or off. Muted players still hear everyone.
- A player who is talking gets a green ring around their name.
- Sound goes straight between devices on your Wi-Fi. The server only helps them connect and never records anything.

**⚠️ Talking needs HTTPS.** Browsers only allow the microphone on `https://` pages (or `localhost`). On plain `http://`, players can **join voice and listen**, but they can't talk. To let everyone talk, turn on HTTPS once on the server (replace `192.168.1.10` with your server's IP):

```bash
sudo a2enmod ssl
sudo openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
  -keyout /etc/ssl/private/cardhall.key -out /etc/ssl/certs/cardhall.crt \
  -subj "/CN=192.168.1.10" -addext "subjectAltName=IP:192.168.1.10"
sudo sed -i 's#SSLCertificateFile.*#SSLCertificateFile /etc/ssl/certs/cardhall.crt#; s#SSLCertificateKeyFile.*#SSLCertificateKeyFile /etc/ssl/private/cardhall.key#' /etc/apache2/sites-available/default-ssl.conf
sudo a2ensite default-ssl
sudo systemctl restart apache2
```

Then open **`https://192.168.1.10/CardHall.html`**. The first time, each device shows a warning because the certificate is home-made:
- Chrome / Android: tap **Advanced → Proceed**.
- iPhone / iPad: tap **Show Details → visit this website**.

When the browser asks for the microphone, tap **Allow**. Players on `http://` and `https://` can still play in the same room.

**📱 Easy view (bigger cards)**: Settings → *Easy view*: Auto / On / Off. Auto turns it on for phones.
- Cards get extra-large corner numbers, like real "jumbo index" cards. You can read them even when cards overlap.
- Your hand is much bigger. On a phone held upright, a long hand splits into **two rows**.
- Table cards are bigger, and in 3D the camera looks more from above.
- **Tap any card on the table** (a pile, the poker board, a meld, a shown hand) to see it big. You can also use the **🔍** button or ☰ → **Big view**. Tapping your own cards still selects them as before.

For parents: Settings → *For parents* can turn **Chat** and **Voice** off.

## Settings

Name and avatar, graphics style (3D Cartoon, Blocky Voxel, 2D Anime) which can be switched mid-game, quality (Auto lowers itself on slow phones), sound and music, difficulty, English or Filipino, buttons on the left or right. Under **For parents**: a break reminder and the server address (for a future APK build).

Controls: tap cards to select them, then tap a button. On phones the buttons are big. **Discard, Call DRAW, Fold and All-in need a second tap** ("Tap again ✓") so a slip of the finger can't do them.

Layout: every game uses separate zones, so cards never cover each other. Each opponent has their own spot (name, cards, melds, shown hand), with the table cards in the middle, your melds above your hand, and your hand at the bottom. Everything shrinks together to fit any screen.

 In one-card games, tap the selected card again to play it.
Keyboard: ← → move, Space select, Enter main button, 1–9 buttons, H hint, S sort.

## How it works (for grown-ups)

- `CardHall/js/games/*.js` hold the rules and computer players for each game. They are plain JavaScript with no graphics or network code.
- On LAN the **host's device runs the rules**. The server only relays moves. Each player downloads **only their own view**, so nobody can peek at other hands. The host checks every move before it counts. If the host refreshes, the game is restored from the server.
- PHP 8.1+ with SQLite (PDO) and HTTP polling. No Node, no CDN, no external services, no ads, no chat, no tracking.
- To make an APK later, wrap the files with Capacitor and set the server address under Settings → For parents.
- Font: Comic Relief (SIL Open Font License, `assets/fonts/OFL-ComicRelief.txt`). All card art, sounds and music are generated in code.

## Troubleshooting

| Problem | Fix |
|---|---|
| "The server cannot write to CardHall/data" | Run the permission commands in step 3 |
| "Cannot reach the game server" | Check Wi-Fi and that Apache is running: `sudo systemctl status apache2` |
| "The server sent something strange" | PHP is missing or broken: `sudo apt install php libapache2-mod-php php-sqlite3` |
| 2D notice even though you picked 3D | `CardHall/lib/three.module.js` is missing or the wrong version (step 2) |
| QR code opens `localhost` | Open the game with the server's IP address (step 4) |
| "Talking needs https://" | Turn on HTTPS (step 7), or just listen |
| Can't hear anyone on iPhone | Tap the "🔊 Tap to hear voices" button and check the side silent switch |
| Cards too small on a phone | Settings → Easy view → On, or tap table cards to see them big |
| Game feels slow on an old phone | Settings → Quality → Low |

## Test checklist

- [ ] PC (Chrome, Edge or Firefox): play each game vs computer to the results screen
- [ ] Android phone, portrait and landscape: cards are easy to tap, buttons don't cover the hand
- [ ] iPhone/iPad Safari: sound after Tap to Start, no zoom on double-tap, Add to Home Screen works
- [ ] 2+ devices in one room: join by code, by QR, and from the room list
- [ ] Refresh a player's page mid-game → same seat comes back
- [ ] Refresh the host's page mid-game → game continues
- [ ] Switch all 3 graphics styles mid-game: the game state stays the same
- [ ] Each game at Easy, Normal, Hard and Champion
- [ ] Pass-and-play with 2 friends: the "Pass the device" screen hides the hand
- [ ] Chat: send from a phone and a PC, unread number shows, a bad word is starred out, the chat closes with ✕
- [ ] Voice on https://: two devices join, one unmutes and the other hears them while muted, the green ring shows
- [ ] Voice on http://: joining and listening work, and the mic button explains that https is needed
- [ ] Hearts with 2 people + 2 computers over LAN; Solitaire solo on a phone (tap to move, Undo)
- [ ] Tong-its: Discard needs two taps
- [ ] Easy view on a phone held both ways: the hand is big and readable, tapping table cards opens Big view
