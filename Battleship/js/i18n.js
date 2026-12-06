// i18n.js — English and Filipino. Add another language by copying the `en` block.

const STR = {
  en: {
    title: 'BATTLESHIP', subtitle: 'Sea Battle for Little Captains', tapToStart: 'Tap to Start',
    playComputer: 'Play vs Computer', lanPlay: 'LAN Play', practice: 'Practice', howTo: 'How to Play', settings: 'Settings',
    rejoin: 'Rejoin room {code}', back: 'Back', yourName: 'Your captain name', rollName: 'New name', avatar: 'Pick your buddy',
    color: 'Team color', difficulty: 'Computer level', easy: 'Easy', normal: 'Normal', hard: 'Hard', champion: 'Champion',
    start: "Let's Go!", host: 'Host a Game', join: 'Join a Game', enterCode: 'Type the room code', joinBtn: 'Join',
    roomsHere: 'Rooms on this network', noRooms: 'No rooms yet — ask a friend to host!', refresh: 'Refresh',
    roomCode: 'Room code', scanToJoin: 'Scan to join on a phone or tablet', waitingPlayer: 'Waiting for a friend to join…',
    addComputer: 'Add Computer', leave: 'Leave', placeShips: 'Place your ships!',
    placeHint: 'Tap a ship, then tap your sea. 🔄 turns it.', rotate: 'Turn', random: 'Mix', clear: 'Clear', ready: 'Ready!',
    waitingOpp: 'Waiting for {name} to hide ships…', yourTurn: 'Your turn! Pick a square 🎯', yourTurnTouch: 'Your turn! Tap a square, then FIRE 🎯',
    oppTurn: '{name} is aiming…', fire: 'FIRE!', view: 'Look', hit: 'HIT!', miss: 'Miss!', sunk: 'SUNK!',
    youSank: 'You sank the {ship}!', theySank: 'Oh no! Your {ship} sank!',
    carrier: 'Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarine', destroyer: 'Destroyer',
    victory: 'Victory!', greatTry: 'Great try! Play again?', shots: 'Shots', hits: 'Hits', accuracy: 'Aim',
    playAgain: 'Play Again', menu: 'Menu', waitingRematch: 'Waiting for {name}…', resume: 'Resume', quit: 'Quit to Menu',
    quitConfirm: 'Leave this game?', yes: 'Yes', no: 'No', reconnecting: 'Reconnecting…', roomClosed: 'The room was closed.',
    err_offline: "Can't reach the game server. Is the Wi-Fi on?", err_name_taken: 'That name is being used — pick another!',
    err_room_full: 'That room is full.', err_no_room: 'No room with that code.', err_bad_code: 'Room codes have 4 letters.',
    err_data_not_writable: 'The server data folder needs permission (see README).', err_server: 'Server hiccup. Try again!',
    err_bad_response: 'The server sent something odd. Is PHP installed?', err_not_in_room: 'You are no longer in that room.',
    style: 'Look', style3d: '3D Cartoon', styleVoxel: 'Block World', style2d: '2D Anime', quality: 'Graphics',
    low: 'Low', medium: 'Medium', high: 'High', auto: 'Auto', sound: 'Sounds', music: 'Music', language: 'Language',
    hand: 'Fire button side', left: 'Left', right: 'Right', breakReminder: 'Break reminder', off: 'Off', minutes: '{n} min',
    serverAddr: 'Server address (only for app builds)', serverHint: 'Leave empty when playing in the browser.', done: 'Done',
    parents: 'For grown-ups', breakTime: 'Time for a little break? 🧃 Stretch and drink some water!',
    how1: 'Hide your 5 ships on your sea.', how2: 'Take turns picking a square on the enemy sea.',
    how3: 'Fire = HIT! 💥  White buoy = miss 💦', how4: 'Sink all 5 enemy ships to win! 🏆', next: 'Next', gotIt: 'Got it!',
    hintFirst: 'Tap a square on the enemy sea, then press FIRE!', hintHit: 'A hit! Ships are straight lines — try a square next to it.',
    hintMiss: 'Splash! Try a different spot.', hintSunk: 'You sank it! Find the rest.', hintPlace: 'Tap a ship below, then tap your sea to place it.',
    hintReady: 'All ships ready! Press Ready.', yourFleet: 'YOUR FLEET', enemyWaters: 'ENEMY WATERS',
    threeMissing: '3D files are missing (three.module.js), so the 2D style is used. See README.',
    lanUrlLocal: 'Tip: open the game with the server IP address so phones can join.', computerHelping: 'computer is helping',
    youStart: 'You go first!', theyStart: '{name} goes first!', practiceMode: 'Practice', alreadyShot: 'Already tried that one!',
    cantPlace: "Can't put it there!", joining: 'Joining…', creating: 'Making a room…', vs: 'VS',
  },
  fil: {
    title: 'BATTLESHIP', subtitle: 'Labanan sa Dagat para sa Batang Kapitan', tapToStart: 'Pindutin para Magsimula',
    playComputer: 'Laban sa Computer', lanPlay: 'Laro sa Network', practice: 'Pagsasanay', howTo: 'Paano Maglaro', settings: 'Mga Setting',
    rejoin: 'Bumalik sa room {code}', back: 'Bumalik', yourName: 'Pangalan ng kapitan', rollName: 'Bagong pangalan', avatar: 'Pumili ng kasama',
    color: 'Kulay ng team', difficulty: 'Galing ng computer', easy: 'Madali', normal: 'Katamtaman', hard: 'Mahirap', champion: 'Kampeon',
    start: 'Tara Na!', host: 'Gumawa ng Laro', join: 'Sumali sa Laro', enterCode: 'I-type ang room code', joinBtn: 'Sumali',
    roomsHere: 'Mga room sa network', noRooms: 'Wala pang room — magpa-host sa kaibigan!', refresh: 'I-refresh',
    roomCode: 'Room code', scanToJoin: 'I-scan para sumali gamit ang phone o tablet', waitingPlayer: 'Hinihintay ang kaibigan…',
    addComputer: 'Isali ang Computer', leave: 'Umalis', placeShips: 'Ilagay ang mga barko mo!',
    placeHint: 'Pumili ng barko, tapos pindutin ang dagat mo. 🔄 para ikutin.', rotate: 'Ikot', random: 'Halo', clear: 'Burahin', ready: 'Handa Na!',
    waitingOpp: 'Hinihintay si {name} na magtago ng barko…', yourTurn: 'Ikaw na! Pumili ng parisukat 🎯', yourTurnTouch: 'Ikaw na! Pumili ng parisukat, tapos PUTOK 🎯',
    oppTurn: 'Nag-aasinta si {name}…', fire: 'PUTOK!', view: 'Tingnan', hit: 'TAMA!', miss: 'Mintis!', sunk: 'LUBOG!',
    youSank: 'Nalubog mo ang {ship}!', theySank: 'Naku! Lumubog ang {ship} mo!',
    carrier: 'Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarino', destroyer: 'Destroyer',
    victory: 'Panalo!', greatTry: 'Magaling na subok! Ulit tayo?', shots: 'Putok', hits: 'Tama', accuracy: 'Asinta',
    playAgain: 'Laro Ulit', menu: 'Menu', waitingRematch: 'Hinihintay si {name}…', resume: 'Ituloy', quit: 'Bumalik sa Menu',
    quitConfirm: 'Iiwan ang larong ito?', yes: 'Oo', no: 'Hindi', reconnecting: 'Kumokonekta ulit…', roomClosed: 'Sarado na ang room.',
    err_offline: 'Hindi maabot ang game server. Naka-on ba ang Wi-Fi?', err_name_taken: 'May gumagamit na ng pangalang iyan — pumili ng iba!',
    err_room_full: 'Puno na ang room na iyan.', err_no_room: 'Walang room na may ganyang code.', err_bad_code: 'Apat na letra ang room code.',
    err_data_not_writable: 'Kailangan ng permission ang data folder sa server (tingnan ang README).', err_server: 'May aberya ang server. Subukan ulit!',
    err_bad_response: 'Kakaiba ang sagot ng server. Naka-install ba ang PHP?', err_not_in_room: 'Wala ka na sa room na iyan.',
    style: 'Itsura', style3d: '3D Cartoon', styleVoxel: 'Block World', style2d: '2D Anime', quality: 'Graphics',
    low: 'Mababa', medium: 'Katamtaman', high: 'Mataas', auto: 'Auto', sound: 'Tunog', music: 'Musika', language: 'Wika',
    hand: 'Puwesto ng PUTOK button', left: 'Kaliwa', right: 'Kanan', breakReminder: 'Paalala ng pahinga', off: 'Wala', minutes: '{n} minuto',
    serverAddr: 'Address ng server (para sa app lang)', serverHint: 'Iwanang blangko kapag sa browser naglalaro.', done: 'Tapos',
    parents: 'Para sa magulang', breakTime: 'Pahinga muna? 🧃 Mag-unat at uminom ng tubig!',
    how1: 'Itago ang 5 barko mo sa iyong dagat.', how2: 'Salitan sa pagpili ng parisukat sa dagat ng kalaban.',
    how3: 'Apoy = TAMA! 💥  Puting boya = mintis 💦', how4: 'Lubugin ang 5 barko ng kalaban para manalo! 🏆', next: 'Susunod', gotIt: 'Sige!',
    hintFirst: 'Pumili ng parisukat sa dagat ng kalaban, tapos pindutin ang PUTOK!', hintHit: 'Tama! Diretso ang mga barko — subukan ang katabi.',
    hintMiss: 'Splash! Subukan sa ibang lugar.', hintSunk: 'Nalubog mo! Hanapin ang iba pa.', hintPlace: 'Pumili ng barko sa ibaba, tapos pindutin ang dagat mo.',
    hintReady: 'Handa na ang lahat ng barko! Pindutin ang Handa Na.', yourFleet: 'IYONG BARKO', enemyWaters: 'DAGAT NG KALABAN',
    threeMissing: 'Kulang ang 3D file (three.module.js), kaya 2D ang gamit. Tingnan ang README.',
    lanUrlLocal: 'Tip: buksan ang laro gamit ang IP address ng server para makasali ang mga phone.', computerHelping: 'tumutulong ang computer',
    youStart: 'Ikaw ang mauuna!', theyStart: 'Mauuna si {name}!', practiceMode: 'Pagsasanay', alreadyShot: 'Nasubukan mo na iyan!',
    cantPlace: 'Hindi puwede diyan!', joining: 'Sumasali…', creating: 'Gumagawa ng room…', vs: 'VS',
  },
};

let lang = 'en';

export function setLang(l) { lang = STR[l] ? l : 'en'; document.documentElement.lang = lang === 'fil' ? 'fil' : 'en'; }
export function getLang() { return lang; }
export const LANGS = [['en', 'English'], ['fil', 'Filipino']];

export function t(key, vars = {}) {
  let s = (STR[lang] && STR[lang][key]) ?? STR.en[key] ?? key;
  for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}

/** Fills every element with data-i18n="key" (and data-i18n-ph for placeholders). */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
}
