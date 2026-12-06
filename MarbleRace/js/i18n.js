// Marble Race — UI text in English and Filipino. {0},{1} = values.
const EN = {
  tapStart: 'Tap to Start', loading: 'Loading…', ready: 'Ready!',
  solo: 'Play vs Computer', lan: 'LAN Play', build: 'Track Builder', how: 'How to Play', board: 'Leaderboard', settings: 'Settings',
  chooseTrack: 'Choose a track', width: 'Track width', racers: 'Racers', level: 'Computer level', yourMarble: 'Your marble', color: 'Color', design: 'Design',
  race: 'RACE!', back: 'Back', menu: 'Menu', next: 'Next', done: 'Done', close: 'Close', save: 'Save',
  myMarble: 'My marble', leader: 'Leader', tv: 'TV view', top: 'Top view', overview: 'Overview',
  getReady: 'Get ready!', rolling: 'Rolling…', inWhirl: 'In the whirlpool! 🌀', downHole: 'Down the hole!', finished: 'Finished! 🏁',
  whirlpool: 'Whirlpool! 🌀', downWhirl: '🌀 Down the whirlpool!', youWin: '🏆 You WIN!', youFinished: '🏁 You finished {0}!', wins: '🏆 {0} wins!',
  takesLead: '{0} takes the lead!', youLead: '⭐ You are in the lead!', neckNeck: '{0} and {1} are neck and neck!',
  resWin: '🏆 You won!', resGood: '🥈 Great race! {0} place', resTry: '⭐ Great try! {0} place', resSubWin: 'Your marble is the champion!', resSub: 'Play again?',
  again: 'Race Again', change: 'Change Marble', resume: 'Resume', restart: 'Restart', quit: 'Quit', paused: 'Paused',
  roomsHere: 'Rooms on this network', noRooms: 'No rooms yet — create one!', joinCode: 'Room code', join: 'Join', create: 'Create Room',
  roomCode: 'Room code', scanJoin: 'Scan to join, or type the code', players: 'Players', host: 'Host', you: 'You', readyQ: 'Ready', notReady: 'Not ready',
  start: 'Start Race', leave: 'Leave', waitHost: 'Waiting for the host to start…', bots: 'Computer marbles', maxPlayers: 'Max players',
  searching: 'Looking for the game server… {0}', noServer: 'Game server not found. Check Wi-Fi, or set the address in Settings → Advanced.',
  reconnecting: 'Reconnecting…', connected: 'Connected!', hostLeft: 'The host left the race.', roomGone: 'The room was closed.',
  no_room: 'No room with that code.', room_full: 'That room is full.', name_taken: 'That name is used in this room — tap 🎲 for a new one.', offline: 'Can\'t reach the game server.', not_host: 'Only the host can do that.', rate: 'Slow down a little and try again.',
  colorTaken: 'Another player has that color.', hostPhone: 'Host on this phone', hostPhoneOn: 'This phone is the server: {0}',
  today: 'Today', allTime: 'All time', noScores: 'No times yet. Win a race!', bestTimes: 'Fastest finishes',
  style: 'Graphics style', style_real: '3D Realistic', style_voxel: 'Blocky Voxel', style_anime: '2D Anime', quality: 'Quality', q_auto: 'Auto', q_high: 'High', q_medium: 'Medium', q_low: 'Low',
  sound: 'Sound', music: 'Music', language: 'Language', hand: 'Buttons', rightHand: 'Right-handed', leftHand: 'Left-handed', names: 'Names on marbles',
  reminder: 'Break reminder (parents)', off: 'Off', minutes: '{0} min', advanced: 'Advanced', serverAddr: 'Server address (only for the app)',
  breakTitle: 'Time for a break! 🌤️', breakText: 'You have played for {0} minutes. Stretch, drink water, rest your eyes!', ok: 'OK',
  how1: 'Pick your marble: choose a color and a design. Tap 🎲 for a fun name.', how2: 'Choose a track and width. Wide tracks give every marble room to pass!',
  how3: 'Press RACE! Watch your marble — it has your name on top. Drag to look around, pinch to zoom.', how4: 'Use 🎥 to switch cameras: follow, leader, TV, top view or overview. Build your own tracks in the Track Builder!',
  theme_rainbow: 'Rainbow', theme_jungle: 'Jungle', theme_ice: 'Ice', theme_candy: 'Candy',
  pieces: 'pieces', addPieces: 'Add some pieces first!', tooLong: 'Your track is very long already!', saved: 'Track saved!', shared: 'Shared with the LAN!', serverOff: 'Game server not reachable.',
  myTracks: 'My tracks', lanTracks: 'Shared on the LAN', noTracks: 'None yet.', insertAfter: 'New pieces go after #{0}', addToEnd: 'Tap a piece to add it to the end',
  trackName: 'Track name', theme: 'Theme', test: 'Test Race', share: 'Share', open: 'Open', undo: 'Undo', clear: 'Clear',
  missing3d: '3D library not found — using 2D style. See README (lib/three.module.js).', builtIn: 'Tracks', custom: 'My tracks', noLimit: 'Max',
  fullscreen: 'Full screen', minTime: 'Race time', place: 'place', fps: 'fps',
};
const FIL = {
  tapStart: 'Pindutin para Magsimula', loading: 'Naglo-load…', ready: 'Handa na!',
  solo: 'Laro vs Computer', lan: 'LAN na Laro', build: 'Gumawa ng Track', how: 'Paano Maglaro', board: 'Pinakamabilis', settings: 'Settings',
  chooseTrack: 'Pumili ng track', width: 'Lapad ng track', racers: 'Kalahok', level: 'Galing ng computer', yourMarble: 'Iyong holen', color: 'Kulay', design: 'Disenyo',
  race: 'KARERA!', back: 'Bumalik', menu: 'Menu', next: 'Susunod', done: 'Tapos', close: 'Isara', save: 'I-save',
  myMarble: 'Holen ko', leader: 'Nangunguna', tv: 'TV view', top: 'Mula sa itaas', overview: 'Buong track',
  getReady: 'Humanda!', rolling: 'Gumugulong…', inWhirl: 'Nasa ipuipo! 🌀', downHole: 'Pababa sa butas!', finished: 'Tapos na! 🏁',
  whirlpool: 'Ipuipo! 🌀', downWhirl: '🌀 Pababa sa ipuipo!', youWin: '🏆 PANALO ka!', youFinished: '🏁 Ika-{0} ka!', wins: '🏆 Panalo si {0}!',
  takesLead: 'Nangunguna na si {0}!', youLead: '⭐ Ikaw ang nangunguna!', neckNeck: 'Dikit na dikit sina {0} at {1}!',
  resWin: '🏆 Panalo ka!', resGood: '🥈 Galing! Ika-{0}', resTry: '⭐ Magaling! Ika-{0}', resSubWin: 'Kampeon ang holen mo!', resSub: 'Laro ulit?',
  again: 'Karera Ulit', change: 'Palitan ang Holen', resume: 'Ituloy', restart: 'Ulitin', quit: 'Umalis', paused: 'Nakahinto',
  roomsHere: 'Mga room sa network', noRooms: 'Wala pang room — gumawa ka!', joinCode: 'Code ng room', join: 'Sumali', create: 'Gumawa ng Room',
  roomCode: 'Code ng room', scanJoin: 'I-scan para sumali, o i-type ang code', players: 'Mga manlalaro', host: 'Host', you: 'Ikaw', readyQ: 'Handa', notReady: 'Hindi pa handa',
  start: 'Simulan', leave: 'Umalis', waitHost: 'Hinihintay ang host…', bots: 'Holen ng computer', maxPlayers: 'Pinakamaraming manlalaro',
  searching: 'Hinahanap ang server… {0}', noServer: 'Hindi makita ang server. Tingnan ang Wi-Fi o ilagay ang address sa Settings → Advanced.',
  reconnecting: 'Kumokonekta ulit…', connected: 'Konektado!', hostLeft: 'Umalis ang host.', roomGone: 'Sarado na ang room.',
  no_room: 'Walang room na ganyan ang code.', room_full: 'Puno na ang room.', name_taken: 'May gumagamit na ng pangalang iyan — pindutin ang 🎲.', offline: 'Hindi maabot ang server.', not_host: 'Ang host lang ang puwede.', rate: 'Dahan-dahan lang, subukan ulit.',
  colorTaken: 'May ibang gumagamit ng kulay na iyan.', hostPhone: 'I-host sa phone na ito', hostPhoneOn: 'Server ang phone na ito: {0}',
  today: 'Ngayon', allTime: 'Lahat', noScores: 'Wala pang oras. Manalo ka!', bestTimes: 'Pinakamabilis',
  style: 'Itsura', style_real: '3D Totoo', style_voxel: 'Blocky Voxel', style_anime: '2D Anime', quality: 'Kalidad', q_auto: 'Auto', q_high: 'Mataas', q_medium: 'Katamtaman', q_low: 'Mababa',
  sound: 'Tunog', music: 'Musika', language: 'Wika', hand: 'Mga button', rightHand: 'Kanan', leftHand: 'Kaliwa', names: 'Pangalan sa holen',
  reminder: 'Paalala ng pahinga (magulang)', off: 'Off', minutes: '{0} minuto', advanced: 'Advanced', serverAddr: 'Address ng server (para sa app lang)',
  breakTitle: 'Pahinga muna! 🌤️', breakText: '{0} minuto ka nang naglalaro. Mag-unat, uminom ng tubig, ipahinga ang mata!', ok: 'OK',
  how1: 'Pumili ng holen: kulay at disenyo. Pindutin ang 🎲 para sa nakakatuwang pangalan.', how2: 'Pumili ng track at lapad. Sa malapad na track, may puwang lahat para lumusot!',
  how3: 'Pindutin ang KARERA! Panoorin ang holen mo — nasa itaas ang pangalan mo. I-drag para tumingin, i-pinch para mag-zoom.', how4: 'Gamitin ang 🎥 para magpalit ng camera. Gumawa ng sariling track sa Track Builder!',
  theme_rainbow: 'Bahaghari', theme_jungle: 'Gubat', theme_ice: 'Yelo', theme_candy: 'Kendi',
  pieces: 'piraso', addPieces: 'Magdagdag muna ng piraso!', tooLong: 'Mahaba na ang track mo!', saved: 'Na-save ang track!', shared: 'Naibahagi sa LAN!', serverOff: 'Hindi maabot ang server.',
  myTracks: 'Mga track ko', lanTracks: 'Nasa LAN', noTracks: 'Wala pa.', insertAfter: 'Ilalagay pagkatapos ng #{0}', addToEnd: 'Pindutin ang piraso para idagdag sa dulo',
  trackName: 'Pangalan ng track', theme: 'Tema', test: 'Subukan', share: 'Ibahagi', open: 'Buksan', undo: 'Bawi', clear: 'Burahin',
  missing3d: 'Walang 3D library — 2D muna. Basahin ang README (lib/three.module.js).', builtIn: 'Mga track', custom: 'Mga track ko', noLimit: 'Max',
  fullscreen: 'Full screen', minTime: 'Oras', place: 'puwesto', fps: 'fps',
};
const PIECE_FIL = { straight: 'Tuwid', left: 'Kurba Kaliwa', right: 'Kurba Kanan', uleft: 'U-Liko Kaliwa', uright: 'U-Liko Kanan', zigzag: 'Pakurba-kurba', drop: 'Matarik', helixL: 'Paikot Kaliwa', helixR: 'Paikot Kanan', pegs: 'Mga Pako', spinners: 'Umiikot', whirlpool: 'Ipuipo' };
for (const [k, v] of Object.entries(PIECE_FIL)) FIL['piece_' + k] = v;

const DICTS = { en: EN, fil: FIL };
let lang = 'en';
export function setLang(l) { lang = DICTS[l] ? l : 'en'; document.documentElement.lang = lang === 'fil' ? 'fil' : 'en'; }
export function getLang() { return lang; }
export function t(key, ...a) { let s = (DICTS[lang] && DICTS[lang][key]) || EN[key] || key; a.forEach((v, i) => { s = s.replace('{' + i + '}', v); }); return s; }
export function applyI18n(root = document) { root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); }); }
export function ordinal(n) { if (lang === 'fil') return 'ika-' + n; return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }
