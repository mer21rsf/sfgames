// Interface words in English and Filipino. Add another language by copying the `en` block.
const S = {
  en: {
    tapStart: 'Tap to Start', subtitle: 'Card games with friends!', playCpu: 'Play vs Computer', lanPlay: 'Play with Friends (LAN)',
    howTo: 'How to Play', settings: 'Settings', chooseGame: 'Choose a game', back: 'Back', start: 'Start!', players: 'Players',
    computers: 'Computer players', difficulty: 'Difficulty', diff0: 'Easy', diff1: 'Normal', diff2: 'Hard', diff3: 'Champion',
    localPlayers: 'Friends on this device', localHint: 'Pass the device around on your turn', options: 'Options',
    host: 'Host a game', join: 'Join a game', code: 'Room code', joinBtn: 'Join', roomsHere: 'Rooms on this network', noRooms: 'No open rooms yet. Host one!',
    refresh: 'Refresh', lobby: 'Lobby', roomCode: 'Room code', scanJoin: 'Scan to join, or open:', waitingHost: 'Waiting for the host to start…',
    startGame: 'Start game', leave: 'Leave', ready: 'Ready', bots: 'Computer players', you: 'You', offline: 'offline',
    yourTurn: 'Your turn!', waitTurn: 'Wait for your turn…', hint: 'Hint', sort: 'Sort', menu: 'Menu', sound: 'Sound',
    playAgain: 'Play again', backLobby: 'Back to lobby', mainMenu: 'Main menu', youWin: 'You win! 🎉', greatTry: 'Great try! Play again?',
    winner: 'Winner', results: 'Results', place: 'Place', passTo: 'Pass the device to', tapReady: 'Tap when ready!',
    name: 'Name', avatar: 'Avatar', color: 'Color', randomName: 'Random name', graphics: 'Graphics style', style3d: '3D Cartoon', styleVoxel: 'Blocky Voxel',
    style2d: '2D Anime', quality: 'Quality', qAuto: 'Auto', qLow: 'Low', qMed: 'Medium', qHigh: 'High', sfx: 'Sound effects', music: 'Music',
    language: 'Language', hand: 'Buttons on', right: 'Right', left: 'Left', server: 'Server address (advanced)', serverHint: 'Leave empty to use this server.',
    parents: 'For parents', breakReminder: 'Break reminder', off: 'Off', minutes: 'min', save: 'Save', close: 'Close', next: 'Next', gotIt: 'Got it!',
    practice: 'Practice with hints', play: 'Play', pickPlayer: 'Ask who?', pickMeld: 'Add to which meld?', pickSuit: 'Choose the new suit', raiseTo: 'Raise to',
    selectCards: 'Tap your cards first', selectOne: 'Select ONE card', breakTime: 'You have been playing for a while. Time for a stretch break? 🧃',
    reconnecting: 'Reconnecting…', hostAway: 'Waiting for the host to come back…', threeMissing: '3D files missing — using 2D style. (See README: put three.module.js in CardHall/lib/)',
    joinedAs: 'Joined as', full: 'Table is full', needPlayers: 'Need at least {n} players', shareTip: 'Tip: open this page using the server\'s IP address so phones can join.',
    copy: 'Copy link', copied: 'Copied!', lanNote: 'Everyone must be on the same Wi-Fi (or the server must be online).', thinking: 'thinking…', auto: '(auto)',
    chat: 'Chat', voice: 'Voice', chatPlaceholder: 'Type a message…', chatEmpty: 'No messages yet. Say hi! 👋',
    joinVoice: '🎧 Join voice', leaveVoice: '👋 Leave voice', joinedVoice: '🎧 You are in voice. Your mic is OFF.', leftVoice: 'You left voice.',
    micOff: '🔇 Mic is OFF — tap to talk', micOn: '🎤 Mic is ON — tap to mute', voiceNobody: 'Nobody is in voice yet.',
    voiceNote: 'Join to hear everyone. Your mic starts OFF, so nobody hears you until you turn it on.',
    micHttpsShort: 'You can listen. To talk, open the game with https:// (see README).',
    micHttpsTitle: 'Talking needs https://', micHttps: 'Browsers only allow the microphone on secure (https://) pages. You can still hear everyone who is talking. Ask the grown-up who runs the game server to turn on HTTPS (see the README), then open the game with https://',
    micDenied: 'The microphone is blocked. Allow it in your browser settings.', tapHear: '🔊 Tap to hear voices',
    easyView: 'Easy view (bigger cards)', easyHint: 'Big card numbers and a bigger hand. Auto = on for phones.', on: 'On',
    bigView: 'Big view', yourHand: 'Your hand', nothingToZoom: 'No cards to show yet.', soundToggle: 'Sound on/off',
    tapAgain: 'Tap again', pairsFound: 'pairs found', solPick: 'Now tap where it should go.', solHintMove: 'Move the glowing card — tap where it should go.', solHintDraw: 'Tap the deck to draw a card.', solHintStuck: 'No moves left — try ↩ Undo.',
    continueGame: 'Continue game', quitGame: 'Quit game', quitAsk: 'Quit this game?',
    turnOf: '{name}\'s turn', cardsLeft: 'cards', new: 'New', rules: 'Rules', pause: 'Paused', loading: 'Loading…'
  },
  fil: {
    tapStart: 'Pindutin para Magsimula', subtitle: 'Baraha kasama ang barkada!', playCpu: 'Laban sa Computer', lanPlay: 'Laro kasama ang Kaibigan (LAN)',
    howTo: 'Paano Maglaro', settings: 'Settings', chooseGame: 'Pumili ng laro', back: 'Bumalik', start: 'Simula!', players: 'Manlalaro',
    computers: 'Computer na kalaro', difficulty: 'Hirap', diff0: 'Madali', diff1: 'Katamtaman', diff2: 'Mahirap', diff3: 'Kampeon',
    localPlayers: 'Kaibigan sa device na ito', localHint: 'Ipasa ang device sa iyong turno', options: 'Opsyon',
    host: 'Gumawa ng laro', join: 'Sumali sa laro', code: 'Room code', joinBtn: 'Sumali', roomsHere: 'Mga room sa network', noRooms: 'Wala pang bukas na room. Gumawa ka!',
    refresh: 'I-refresh', lobby: 'Lobby', roomCode: 'Room code', scanJoin: 'I-scan para sumali, o buksan:', waitingHost: 'Hinihintay ang host…',
    startGame: 'Simulan', leave: 'Umalis', ready: 'Handa', bots: 'Computer na kalaro', you: 'Ikaw', offline: 'offline',
    yourTurn: 'Turno mo!', waitTurn: 'Hintayin ang turno mo…', hint: 'Payo', sort: 'Ayusin', menu: 'Menu', sound: 'Tunog',
    playAgain: 'Laro ulit', backLobby: 'Balik sa lobby', mainMenu: 'Main menu', youWin: 'Panalo ka! 🎉', greatTry: 'Magaling! Laro ulit?',
    winner: 'Panalo', results: 'Resulta', place: 'Puwesto', passTo: 'Ipasa ang device kay', tapReady: 'Pindutin kapag handa na!',
    name: 'Pangalan', avatar: 'Avatar', color: 'Kulay', randomName: 'Random na pangalan', graphics: 'Istilo ng graphics', style3d: '3D Cartoon', styleVoxel: 'Blocky Voxel',
    style2d: '2D Anime', quality: 'Kalidad', qAuto: 'Auto', qLow: 'Mababa', qMed: 'Katamtaman', qHigh: 'Mataas', sfx: 'Sound effects', music: 'Musika',
    language: 'Wika', hand: 'Pindutan sa', right: 'Kanan', left: 'Kaliwa', server: 'Server address (advanced)', serverHint: 'Iwanang blangko para sa server na ito.',
    parents: 'Para sa magulang', breakReminder: 'Paalala ng pahinga', off: 'Off', minutes: 'min', save: 'I-save', close: 'Isara', next: 'Susunod', gotIt: 'Sige!',
    practice: 'Ensayo na may payo', play: 'Laro', pickPlayer: 'Kanino hihingi?', pickMeld: 'Saang meld?', pickSuit: 'Pumili ng bagong suit', raiseTo: 'Itaas sa',
    selectCards: 'Pumili muna ng baraha', selectOne: 'Pumili ng ISANG baraha', breakTime: 'Matagal ka nang naglalaro. Pahinga muna? 🧃',
    reconnecting: 'Kumokonekta ulit…', hostAway: 'Hinihintay bumalik ang host…', threeMissing: 'Walang 3D files — 2D muna. (Tingnan ang README)',
    joinedAs: 'Sumali bilang', full: 'Puno na', needPlayers: 'Kailangan ng {n} manlalaro', shareTip: 'Tip: buksan gamit ang IP address ng server para makasali ang phones.',
    copy: 'Kopyahin', copied: 'Nakopya!', lanNote: 'Dapat pare-pareho ang Wi-Fi (o online ang server).', thinking: 'nag-iisip…', auto: '(auto)',
    chat: 'Chat', voice: 'Boses', chatPlaceholder: 'Mag-type ng mensahe…', chatEmpty: 'Wala pang mensahe. Mag-hello! 👋',
    joinVoice: '🎧 Sumali sa boses', leaveVoice: '👋 Umalis sa boses', joinedVoice: '🎧 Nasa voice ka na. Naka-OFF ang mic mo.', leftVoice: 'Umalis ka sa voice.',
    micOff: '🔇 OFF ang mic — pindutin para magsalita', micOn: '🎤 ON ang mic — pindutin para i-mute', voiceNobody: 'Wala pang nasa voice.',
    voiceNote: 'Sumali para marinig ang lahat. Naka-OFF muna ang mic mo, kaya walang makakarinig hangga\'t hindi mo binubuksan.',
    micHttpsShort: 'Makakarinig ka. Para magsalita, buksan ang laro gamit ang https:// (tingnan ang README).',
    micHttpsTitle: 'Kailangan ng https:// para magsalita', micHttps: 'Pinapayagan lang ng browser ang mic sa secure (https://) na page. Maririnig mo pa rin ang mga nagsasalita. Pakiusapan ang nag-aayos ng server na buksan ang HTTPS (nasa README), tapos buksan ang laro gamit ang https://',
    micDenied: 'Naka-block ang mic. Payagan ito sa settings ng browser.', tapHear: '🔊 Pindutin para marinig ang boses',
    easyView: 'Madaling tingnan (malaking baraha)', easyHint: 'Malalaking numero at mas malaking hawak. Auto = ON sa phone.', on: 'On',
    bigView: 'Malaking view', yourHand: 'Hawak mo', nothingToZoom: 'Wala pang barahang maipapakita.', soundToggle: 'Tunog on/off',
    tapAgain: 'Pindutin ulit', pairsFound: 'nakuhang pares', solPick: 'Ngayon pindutin kung saan ilalagay.', solHintMove: 'Ilipat ang umiilaw na baraha — pindutin kung saan ilalagay.', solHintDraw: 'Pindutin ang deck para bumunot.', solHintStuck: 'Wala nang galaw — subukan ang ↩ Undo.',
    continueGame: 'Ituloy ang laro', quitGame: 'Itigil ang laro', quitAsk: 'Itigil ang larong ito?',
    turnOf: 'Turno ni {name}', cardsLeft: 'baraha', new: 'Bago', rules: 'Patakaran', pause: 'Naka-pause', loading: 'Naglo-load…'
  }
};
let lang = 'en';
export const setLang = l => { lang = S[l] ? l : 'en'; };
export const getLang = () => lang;
export function t(key, vars) {
  let s = (S[lang] && S[lang][key]) || S.en[key] || key;
  if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
  return s;
}
/** pick the right language from a {en, fil} object or a game field pair */
export const L = (en, fil) => (lang === 'fil' && fil ? fil : en);
export const LANGS = [['en', 'English'], ['fil', 'Filipino']];
