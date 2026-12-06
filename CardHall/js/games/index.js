// Registry of all games in Card Hall. Add a new game by importing it here.
import pusoy from './pusoy.js?v=20261206b';
import tongits from './tongits.js?v=20261206b';
import crazy8 from './crazy8.js?v=20261206b';
import gofish from './gofish.js?v=20261206b';
import pares from './pares.js?v=20261206b';
import poker from './poker.js?v=20261206b';
import hearts from './hearts.js?v=20261206b';
import solitaire from './solitaire.js?v=20261206b';

export const GAMES = [pusoy, tongits, crazy8, gofish, pares, poker, hearts, solitaire];
export const GAME_BY_ID = Object.fromEntries(GAMES.map(g => [g.id, g]));
