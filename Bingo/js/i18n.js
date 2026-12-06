// =====================================================================
//  Bingo Party — words in English and Filipino.
//  To add a language: copy the `en` block, translate, and add it to LANGS.
// =====================================================================

const en = {
  tapToStart: 'Tap to Start', playVsComputer: 'Play vs Computer', lanPlay: 'LAN Play', practice: 'Practice',
  howToPlay: 'How to Play', settings: 'Settings', rejoinPrompt: 'Jump back into room', rejoin: 'Rejoin',
  whoAreYou: 'Who are you?', pickAvatar: 'Pick your buddy', pickColor: 'Pick your color', done: 'Done',
  computerFriends: 'Computer friends', difficulty: 'How tricky?', letsPlay: "Let's Play!",
  hostRoom: 'Host a Room', joinWithCode: 'Join with a code', join: 'Join', roomsHere: 'Rooms on this network',
  searching: 'Looking for rooms…', noRooms: 'No rooms yet. Ask a grown-up or friend to host one!',
  lobby: 'Waiting Room', roomCode: 'Room code', players: 'Players', addComputer: 'Add computer friend',
  yourCard: 'Your card', newCard: 'New card', imReady: "I'm ready!", notReady: 'Not ready', startGame: 'Start game',
  localhostWarn: 'This address says "localhost" — phones can\'t use it. Open the game using the server\'s IP address instead (see README).',
  scanToJoin: 'Scan with a phone or tablet to join!',
  waitHost: 'Waiting for the host to start another game…', playAgain: 'Play Again', menu: 'Menu',
  next: 'Next', paused: 'Paused', resume: 'Keep playing', hostPaused: 'The host paused the game.',
  calledNumbers: 'Called numbers', close: 'Close', reconnecting: 'Reconnecting…',
  // rules
  rules: 'Game rules', cardType: 'Card', classic: 'Big 5×5 (1–75)', mini: 'Mini 3×3 (1–30)',
  pattern: 'How to win', line: 'A line', corners: '4 corners', full: 'Full card',
  speed: 'Ball speed', slow: 'Slow', normal: 'Normal', fast: 'Fast',
  easy: 'Easy', hard: 'Hard', champion: 'Champion',
  // game
  ball: 'Ball', ready: 'Ready', host: 'Host', you: 'You', computer: 'Computer', helping: 'Computer is helping',
  toGo: '{n} to go!', oneToGo: '1 to go!', getReady: 'Get ready!', go: 'GO!',
  notYet: "Not yet! Keep looking 👀", daubMore: 'So close! Tap all your called numbers first ✨',
  cooldown: 'Wait a moment…', bingoWin: 'BINGO!', youWin: 'You won! Amazing! 🎉',
  someoneWins: '{name} got BINGO!', greatTry: 'Great try! Play again?', noWinner: 'All the balls are out! Nobody shouted BINGO.',
  tapIt: 'Tap {n}!', notOnCard: "{n} isn't on your card 🙂", pressBingo: 'You have BINGO! Press the big button!',
  quitGame: 'Leave this game?', yes: 'Yes', no: 'No', stay: 'Stay',
  leaveRoom: 'Leave the room?', wins: 'wins',
  // settings
  graphics: 'Graphics style', cartoon: '3D Cartoon', voxel: 'Blocky Voxel', anime: '2D Anime',
  quality: 'Quality', low: 'Low', medium: 'Medium', high: 'High', auto: 'Auto',
  sound: 'Sound effects', music: 'Music', voice: 'Number announcer', language: 'Language',
  hand: 'Big button side', left: 'Left', right: 'Right', autoDaub: 'Auto-dab (for little ones)', hints: 'Helper hints',
  on: 'On', off: 'Off', parents: 'For grown-ups', reminder: 'Play-time reminder', minutes: '{n} min',
  server: 'Server address (only for the app)', serverHint: 'Leave empty when playing in the browser.',
  resetTutorial: 'Show the tutorial again', timeUp: "You've been playing for {n} minutes. Time for a stretch break? 🤸",
  okay: 'Okay',
  // errors
  err_offline: "Can't reach the game server. Check the Wi-Fi!", err_no_room: "We couldn't find that room. Check the code!",
  err_full: 'That room is full!', err_need_players: 'Add a computer friend or wait for a friend to join!',
  err_not_host: 'Only the host can do that.', err_server: 'Oops, the server had a hiccup. Try again!',
  err_storage: 'The server can\'t save games yet. A grown-up needs to fix folder permissions (see README).',
  err_auth: 'You left that room.', err_code: 'Type the 4-letter code first!', roomGone: 'The room has closed.',
  three_missing: '3D files are missing, so we switched to 2D Anime style. (Grown-ups: see README.)',
  rejoined: 'Welcome back!',
  // tutorial
  tut1: 'Everyone gets a Bingo card full of numbers. ⭐ The middle star is FREE!',
  tut2: 'The caller pulls out a ball. Look for that number on your card!',
  tut3: 'Found it? Tap it to put a dab on it! 🟣',
  tut4: 'Make a line — across, down or corner to corner.',
  tut5: 'Then press the big BINGO button as fast as you can! 🎉',
  tryPractice: 'Try a practice game',
};

const fil = {
  tapToStart: 'Pindutin para Magsimula', playVsComputer: 'Laro Laban sa Computer', lanPlay: 'Laro sa Network', practice: 'Pagsasanay',
  howToPlay: 'Paano Maglaro', settings: 'Settings', rejoinPrompt: 'Bumalik sa kuwarto', rejoin: 'Bumalik',
  whoAreYou: 'Sino ka?', pickAvatar: 'Pumili ng kaibigan', pickColor: 'Pumili ng kulay', done: 'Tapos na',
  computerFriends: 'Kalarong computer', difficulty: 'Gaano kahirap?', letsPlay: 'Tara, laro!',
  hostRoom: 'Gumawa ng Kuwarto', joinWithCode: 'Sumali gamit ang code', join: 'Sumali', roomsHere: 'Mga kuwarto sa network',
  searching: 'Naghahanap ng kuwarto…', noRooms: 'Wala pang kuwarto. Magpagawa sa kaibigan o nakatatanda!',
  lobby: 'Hintayan', roomCode: 'Code ng kuwarto', players: 'Mga manlalaro', addComputer: 'Magdagdag ng computer',
  yourCard: 'Ang card mo', newCard: 'Bagong card', imReady: 'Handa na ako!', notReady: 'Hindi pa handa', startGame: 'Simulan',
  localhostWarn: 'Ang address ay "localhost" — hindi ito magagamit ng phone. Buksan ang laro gamit ang IP address ng server (tingnan ang README).',
  scanToJoin: 'I-scan gamit ang phone o tablet para sumali!',
  waitHost: 'Hinihintay ang host na magsimula ulit…', playAgain: 'Laro Ulit', menu: 'Menu',
  next: 'Susunod', paused: 'Naka-pause', resume: 'Ituloy', hostPaused: 'Pinause ng host ang laro.',
  calledNumbers: 'Mga natawag na numero', close: 'Isara', reconnecting: 'Kumokonekta ulit…',
  rules: 'Patakaran', cardType: 'Card', classic: 'Malaki 5×5 (1–75)', mini: 'Maliit 3×3 (1–30)',
  pattern: 'Paano manalo', line: 'Isang linya', corners: '4 na sulok', full: 'Buong card',
  speed: 'Bilis ng bola', slow: 'Mabagal', normal: 'Katamtaman', fast: 'Mabilis',
  easy: 'Madali', hard: 'Mahirap', champion: 'Kampeon',
  ball: 'Bola', ready: 'Handa', host: 'Host', you: 'Ikaw', computer: 'Computer', helping: 'Tumutulong ang computer',
  toGo: '{n} na lang!', oneToGo: 'Isa na lang!', getReady: 'Humanda!', go: 'GO!',
  notYet: 'Hindi pa! Hanap pa 👀', daubMore: 'Malapit na! Pindutin muna lahat ng natawag mong numero ✨',
  cooldown: 'Sandali lang…', bingoWin: 'BINGO!', youWin: 'Nanalo ka! Galing! 🎉',
  someoneWins: 'Nag-BINGO si {name}!', greatTry: 'Magaling ang laro mo! Laro ulit?', noWinner: 'Ubos na ang bola! Walang sumigaw ng BINGO.',
  tapIt: 'Pindutin ang {n}!', notOnCard: 'Wala ang {n} sa card mo 🙂', pressBingo: 'May BINGO ka! Pindutin ang malaking button!',
  quitGame: 'Aalis ka na ba sa laro?', yes: 'Oo', no: 'Hindi', stay: 'Dito lang',
  leaveRoom: 'Aalis sa kuwarto?', wins: 'panalo',
  graphics: 'Istilo ng graphics', cartoon: '3D Cartoon', voxel: 'Blocky Voxel', anime: '2D Anime',
  quality: 'Kalidad', low: 'Mababa', medium: 'Katamtaman', high: 'Mataas', auto: 'Auto',
  sound: 'Tunog', music: 'Musika', voice: 'Tagatawag ng numero', language: 'Wika',
  hand: 'Panig ng malaking button', left: 'Kaliwa', right: 'Kanan', autoDaub: 'Auto-markahan (para sa maliliit)', hints: 'Mga tulong',
  on: 'Bukas', off: 'Sarado', parents: 'Para sa nakatatanda', reminder: 'Paalala sa oras ng laro', minutes: '{n} min',
  server: 'Address ng server (para sa app lang)', serverHint: 'Iwanang blangko kung sa browser naglalaro.',
  resetTutorial: 'Ipakita ulit ang tutorial', timeUp: '{n} minuto ka nang naglalaro. Pahinga muna at mag-unat? 🤸',
  okay: 'Sige',
  err_offline: 'Hindi maabot ang server. Tingnan ang Wi-Fi!', err_no_room: 'Hindi namin makita ang kuwarto. Tingnan ang code!',
  err_full: 'Puno na ang kuwarto!', err_need_players: 'Magdagdag ng computer o hintayin ang kaibigan!',
  err_not_host: 'Ang host lang ang puwedeng gumawa niyan.', err_server: 'Oops, nagka-problema ang server. Subukan ulit!',
  err_storage: 'Hindi pa makapag-save ang server. Kailangang ayusin ng nakatatanda ang folder permissions (tingnan ang README).',
  err_auth: 'Umalis ka na sa kuwartong iyon.', err_code: 'I-type muna ang 4 na letrang code!', roomGone: 'Nagsara na ang kuwarto.',
  three_missing: 'Kulang ang 3D files kaya 2D Anime muna. (Nakatatanda: tingnan ang README.)',
  rejoined: 'Maligayang pagbabalik!',
  tut1: 'May Bingo card ang lahat na puno ng numero. ⭐ LIBRE ang bituin sa gitna!',
  tut2: 'Bubunot ng bola ang tagatawag. Hanapin ang numerong iyon sa card mo!',
  tut3: 'Nakita mo? Pindutin para markahan! 🟣',
  tut4: 'Gumawa ng linya — pahalang, pababa, o pahilis.',
  tut5: 'Tapos pindutin agad ang malaking BINGO button! 🎉',
  tryPractice: 'Subukan ang pagsasanay',
};

export const LANGS = { en: { label: 'English', words: en }, fil: { label: 'Filipino', words: fil } };

let current = 'en';
export function setLang(code) { current = LANGS[code] ? code : 'en'; document.documentElement.lang = current === 'fil' ? 'fil' : 'en'; }
export function getLang() { return current; }

/** Translate a key, filling {placeholders}. Falls back to English, then the key. */
export function t(key, vars = {}) {
  let s = (LANGS[current].words[key] ?? en[key] ?? key);
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

/** Update every element marked with data-i18n. */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
}
