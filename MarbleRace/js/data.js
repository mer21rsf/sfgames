// Shared lists: marble colors, designs, names. (No graphics code here.)
export const COLORS = ['#ff3b3b', '#ff8a1f', '#ffd21f', '#7ed321', '#18b85a', '#1fd1c9', '#2f8bff', '#3d47e8', '#9b4dff', '#ff4dc4', '#f4f4f4', '#26262e'];

export const DESIGNS = [
  { id: 'swirl',   name: 'Swirl',     fil: 'Ikot',     ico: 'conic-gradient(#fff,var(--c),#fff,var(--c),#fff)' },
  { id: 'cateye',  name: "Cat's Eye", fil: 'Mata-pusa', ico: 'radial-gradient(circle,#fff0 30%,#cfe9ff 31%), linear-gradient(60deg,#fff0 42%,var(--c) 45% 55%,#fff0 58%)' },
  { id: 'galaxy',  name: 'Galaxy',    fil: 'Kalawakan', ico: 'radial-gradient(circle at 35% 35%,var(--c),#0b0b3a 70%)' },
  { id: 'candy',   name: 'Candy',     fil: 'Kendi',    ico: 'repeating-linear-gradient(45deg,var(--c) 0 5px,#fff 5px 10px)' },
  { id: 'rainbow', name: 'Rainbow',   fil: 'Bahaghari', ico: 'linear-gradient(#ff4d4d,#ffd84d,#4dff88,#4dc3ff,#b44dff)' },
  { id: 'pearl',   name: 'Pearl',     fil: 'Perlas',   ico: 'radial-gradient(circle at 35% 30%,#fff,var(--c) 60%,#7a6aa8)' },
  { id: 'chrome',  name: 'Chrome',    fil: 'Kromo',    ico: 'linear-gradient(160deg,#fff,var(--c) 40%,#333 55%,#ddd)' },
];

export const ADJ = ['Zippy', 'Speedy', 'Sparkly', 'Rolling', 'Lucky', 'Happy', 'Super', 'Bouncy', 'Shiny', 'Mighty', 'Turbo', 'Cosmic', 'Jolly', 'Brave'];
export const NOUN = ['Comet', 'Pebble', 'Rocket', 'Tiger', 'Dragon', 'Star', 'Gecko', 'Mango', 'Bubble', 'Thunder', 'Panda', 'Wave', 'Kalabaw', 'Tarsier'];
export const BOT_NAMES = ['Bolt', 'Mango', 'Comet', 'Pebble', 'Ziggy', 'Bubbles', 'Rocket', 'Coco', 'Blaze', 'Luna', 'Sunny', 'Turbo', 'Kiko', 'Bituin'];

export function randomName(r = Math.random) { return ADJ[(r() * ADJ.length) | 0] + ' ' + NOUN[(r() * NOUN.length) | 0]; }

/** Only allow names made by the name generator style: letters, numbers, spaces (kid-safe, short). */
export function cleanName(n) { return String(n || '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Marble'; }
