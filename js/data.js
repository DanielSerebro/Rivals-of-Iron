'use strict';
/* =========================================================
   Static data and every balance knob (BAL). Tune here first.
   No number lives in rules code: rules.js reads everything from here.
   Loaded in the browser as a plain script, and in Node by tools/load.mjs.
   ========================================================= */
/* Demo build: tools/build.mjs sets window.RIVALS_DEMO before this file (or ?demo in development). */
const DEMO = typeof window !== 'undefined' && !!(window.RIVALS_DEMO || (window.location && /[?&]demo\b/.test(window.location.search)));
/* Dev build: js/dev.js (only in dist/RivalsOfIron-Dev.html, or with ?dev in development) sets window.RIVALS_DEV. */
const DEV = typeof window !== 'undefined' && !!window.RIVALS_DEV;

/* ---------- balance knobs (scale: DOTR ÷ 100, see PLAN "Number scale") ---------- */
const BAL = {
  board: 7,               // board is board × board squares
  resolve: 40,            // starting Resolve (life); the sim sweeps 30–100
  hand: 5,                // opening hand, refilled to this at the start of each turn
  cmdStart: 4,            // first player's Command on turn 1 (no gain that turn, R2)
  secondCommand: 5,       // second player's Command on their first turn (no gain that turn, R2)
  cmdGain: 3,             // Command gained at the start of every later turn
  cmdMax: 12,
  fieldKnights: 5,        // knights on the board per player (Leader not counted, R25)
  fieldSets: 5,           // veiled Snares + set Edicts on the board per player (R25)
  copies: 3,              // copies of a card per deck (the Leader counts as one, R36)
  legendCopies: 1,
  deckSize: 50,           // default N; a match picks 45–60
  deckMin: 45,
  deckMax: 60,
  dcCap: 1500,            // default Deck Cost cap: deck DC + Leader Cost must be ≤ this
  // movement
  moveFoot: 1,
  moveMounted: 2,         // straight line, can't pass through cards
  moveWinged: 2,          // flies over cards and Ramparts
  homeMove: 1,            // + move for a revealed knight standing on its home domain
  moveCap: 3,
  chargeMove: 1,          // Charge: + move on the turn the knight is mustered (still capped by moveCap)
  musterWeary: false,     // R5 before WP4's change: true = a card can't act the turn it's played (sim comparison only)
  leaderMove: 1,
  // clash
  terrain: 5,             // home terrain +, hindering terrain −
  triangle: 3,            // weapon triangle ± (Might and Counter)
  pikeVsMounted: 5,
  siegeVsLeader: 5,
  faithVsUndead: 5,
  heavyCounter: 3,        // Heavy knights' Counter bonus (always on)
  wraithMire: 5,          // Wraiths standing on the Mire
  mireThreshold: 15,      // non-Wraith knights with Might ≥ this sink in the Mire (Heavy always sinks)
  counterDamage: 1,       // 1: a Counter kill costs the attacker's owner the difference (settled); 0 only for sim comparisons
  // win and loss
  turnLimit: 60,          // player-turns (2 × 30); then R34
  deckOut: 1,             // 1: lose at the start of a turn with deck and hand both empty (R32)
  timeouts: 3,            // timeouts in a row that forfeit (R35)
  // deck cost
  dcPerAbility: 5,
  dcPerTrait: 3,
  leaderBase: 5,          // base Leader Cost before Oaths
  scope1: 1,              // Oath scope multipliers: one domain or class
  scope2: 1.5,            //   two
  scopeAll: 2.5,          //   all friendlies
  // Oaths (PLAN "Oaths"; WP2)
  bannerRange: 1,         // Banner range: squares within this many (rows and columns) of the Leader, so 3×3
  wideRange: 2,           // Wide Command: 5×5
  rally: 3,               // Rally: + Might and Counter
  dread: 3,               // Dread: − Might and Counter
  march: 1,               // Forced March: + move (still capped by moveCap)
  steedMove: 2,           // Swift Steed: the Leader's move
  quarter: 1,             // Quartermaster: − Command cost (never below 0)
  ironWill: 2,            // Iron Will: direct hits divided by this, rounded up
  windHeal: 1,            // Second Wind: Resolve at the end of your turn (never above the starting Resolve)
  smite: 12,              // Smite: falls if its Might after modifiers is at most this (R29)
  chainsTurns: 1,         // Chains: Shackled this many turns
  // scale
  statStep: 1,            // the smallest step of a stat or Deck Cost: halving or scaling rounds up to a multiple of it
  // online
  reconnectSecs: 90,
};

// The BAL knobs that are stats (Might/Counter/Resolve points) or Deck Cost points. The sim's SCALE=k multiplies these,
// every card's Might/Counter/DC overrides, buff and destroy-max numbers, Oath weights and AI_W.unit by k: the game
// must play exactly the same. A number that breaks that is hard-coded somewhere.
const STAT_KNOBS = ['resolve', 'terrain', 'triangle', 'pikeVsMounted', 'siegeVsLeader', 'faithVsUndead', 'heavyCounter', 'wraithMire',
  'mireThreshold', 'rally', 'dread', 'smite', 'windHeal', 'dcCap', 'dcPerAbility', 'dcPerTrait', 'leaderBase', 'statStep'];

/* ---------- AI weights (js/ai.js). One table so WP9 can tune it with TUNE="AI_W.press=0.4". ---------- */
// The greedy player scores a position from its own side after its partial turn, as it will stand on the opponent's
// turn (this-turn buffs gone). Weights marked "per point" are per stat point and get divided by `unit`.
const AI_W = {
  unit: 1,            // the size of one stat point (SCALE sets it, so the AI plays the same at any scale)
  win: 1e6,           // a won (or lost) game
  resolve: 1,         // per point of Resolve difference
  resolveLow: 0.5,    // extra per point of Resolve below half the starting Resolve (each side)
  dc: 0.25,           // per point of DC of a knight on the board
  statNow: 0.15,      // per point of Might + Counter as it stands now (Arms, terrain, Oaths, lasting effects)
  hand: 2,            // per card in hand
  cmd: 0.3,           // per point of unspent Command (not a stat)
  veiled: 1.5,        // a veiled knight of mine (the opponent can't read it)
  setCard: 3,         // a set Snare or Edict of mine
  setNear: 2,         //   with an enemy knight within 2 squares
  advance: 0.5,       // per step a knight of mine is closer to the enemy Leader
  leaderAdvance: 0.6, // per row my Leader is forward of its back row
  ring: 0.8,          // per free square in my Muster ring, up to 3 (somewhere to muster)
  leaderThreat: 0.8,  // per point of Might that can hit my Leader on the opponent's turn
  lethal: 60,         // ... when that's enough to finish me
  press: 0.3,         // per point of Might my knights can hit the enemy Leader with next turn
  hang: 0.6,          // share of the loss counted for a knight of mine an enemy can beat next turn
  hangVeiled: 0.6,    //   times this if mine is veiled (they're guessing)
  pressKnight: 0.25,  // share of the gain counted for an enemy knight mine can beat next turn
  boxNb: 2,           // per blocked square round the enemy Leader (cards, Rampart, Mire, the edge)
  boxed: 30,          // the enemy Leader boxed in (in check, R31)
  pKnight: 0.75,      // chance an unknown veiled enemy card is a knight (else a Snare or set Edict)
  pCounter: 0.3,      // chance an unknown veiled enemy knight is in Counter stance
  spread: 1,          // blind engages also try the guess ± this many standard deviations
  prior: 4,           // weight (in cards) of the whole card set in the guess of an enemy knight's stats
  veiledFar: 0.5,     // threat weight of an unknown veiled enemy at 2 squares (it may be Mounted or Winged)
  eps: 0.25,          // an action must gain at least this to be worth taking (else end the turn)
  beam: 3,            // the greedy player looks one action further for its best `beam` first actions
};

/* ---------- terrain ---------- */
// Terrain index: 0–6 are the seven domains (a domain's index is its terrain's index), then Open Field, Rampart, Mire.
const TERRAIN = [
  { id: 'plains', ch: 'P', name: 'Plains', domain: true },
  { id: 'woodland', ch: 'W', name: 'Woodland', domain: true },
  { id: 'highlands', ch: 'H', name: 'Highlands', domain: true },
  { id: 'tidelands', ch: 'T', name: 'Tidelands', domain: true },
  { id: 'badlands', ch: 'B', name: 'Badlands', domain: true },
  { id: 'stronghold', ch: 'S', name: 'Stronghold', domain: true },
  { id: 'gravemoor', ch: 'G', name: 'Gravemoor', domain: true },
  { id: 'open', ch: '.', name: 'Open Field' },
  { id: 'rampart', ch: '#', name: 'Rampart' },
  { id: 'mire', ch: '~', name: 'Mire' },
];
const T_OPEN = 7, T_RAMPART = 8, T_MIRE = 9, NDOMAIN = 7;
const DOMAINS = TERRAIN.slice(0, NDOMAIN).map(t => t.id);
const TERRAIN_BY_CH = Object.fromEntries(TERRAIN.map((t, i) => [t.ch, i]));
// HINDERS[t]: the domain whose knights take −BAL.terrain on terrain t (−1: none). A first guess and a knob.
const HINDERS = [3, 4, 6, 2, 1, -1, 5, -1, -1, -1];

/* ---------- classes and the weapon triangle ---------- */
const CLASSES = ['sword', 'bow', 'wing', 'faith', 'shadow', 'arcane'];
const C_SWORD = 0, C_BOW = 1, C_WING = 2, C_FAITH = 3, C_SHADOW = 4, C_ARCANE = 5;
// BEATS[c] = the class c has the advantage over. Steel: Sword > Bow > Wing > Sword. Lore: Faith > Shadow > Arcane > Faith.
const BEATS = [C_BOW, C_WING, C_SWORD, C_SHADOW, C_ARCANE, C_FAITH];

/* ---------- traits (bit flags) ---------- */
// winged: flies like a Wing-class knight (Griffin Saddle grants it; a card may print it too)
const TRAITS = { mounted: 1, pike: 2, heavy: 4, wraith: 8, siege: 16, undead: 32, winged: 64 };
const TR_MOUNTED = 1, TR_PIKE = 2, TR_HEAVY = 4, TR_WRAITH = 8, TR_SIEGE = 16, TR_UNDEAD = 32, TR_WINGED = 64;

/* ---------- Oaths (Leader abilities). w = weight for Leader Cost. Effect numbers are BAL knobs above. ---------- */
const OATHS = {
  rally: { name: 'Rally', w: 12 },
  bulwark: { name: 'Bulwark', w: 10 },
  march: { name: 'Forced March', w: 10 },
  steed: { name: 'Swift Steed', w: 8 },
  wide: { name: 'Wide Command', w: 10 },
  quarter: { name: 'Quartermaster', w: 12 },
  ironwill: { name: 'Iron Will', w: 15 },
  wind: { name: 'Second Wind', w: 8 },
  scout: { name: "Scout's Eye", w: 8 },
  dread: { name: 'Dread', w: 10 },
  chains: { name: 'Chains', w: 12 },
  smite: { name: 'Smite', w: 20 },
  pathfinder: { name: 'Pathfinder', w: 10 },
  rearguard: { name: 'Rearguard', w: 10 },
};

/* ---------- maps: one string per row, top row (row 7, Player 2's back row) first ---------- */
// Legend: P Plains, W Woodland, H Highlands, T Tidelands, B Badlands, S Stronghold, G Gravemoor, . Open Field, # Rampart, ~ Mire.
// Leaders start on D1 (Player 1) and D7 (Player 2). Checked by tools/maps-check.mjs.
const MAPS = {
  open: { name: 'The Open Field', tags: ['standard', 'tutorial'],
    rows: ['.......', '.P...P.', '.......', 'P..W..P', '.......', '.P...P.', '.......'] },
  vale: { name: 'Crossroads of the Vale', tags: ['standard'],
    rows: ['WW...PP', 'W..P..P', '..PPW..', 'P.W.W.P', '..WPP..', 'P..P..W', 'PP...WW'] },
  keep: { name: 'The Sundered Keep', tags: ['standard'],
    rows: ['SS...SS', 'S#...#S', '...#...', 'B.SSS.B', '...#...', 'S#...#S', 'SS...SS'] },
  saltmarsh: { name: 'Saltmarsh', tags: ['standard'],
    rows: ['TT.....', 'T....H.', '~.TT...', '.H.~.H.', '...TT.~', '.H....T', '.....TT'] },
  pass: { name: 'Gravemoor Pass', tags: ['standard'],
    rows: ['H.....G', 'H#...#G', '.#G.H#.', '...~...', '.#H.G#.', 'G#...#H', 'G.....H'] },
  ridge: { name: 'Badlands Ridge', tags: ['standard'],
    rows: ['B.....B', '.B.H.B.', '..B.B..', 'H..B..H', '..B.B..', '.B.H.B.', 'B.....B'] },
  banners: { name: 'The Four Banners', tags: ['standard', 'default'],
    rows: ['P.W.H.T', '...S...', 'B.....G', 'W.T~T.W', 'G.....B', '...S...', 'T.H.W.P'] },
  lists: { name: 'The Lists', tags: ['standard'],
    rows: ['SS...SS', '.......', '#PPPPP#', '#.....#', '#PPPPP#', '.......', 'SS...SS'] },
};
const MAP_CHECK = { maxDomainShare: 0.4, minOpenShare: 1 / 3, minRingOpen: 4 };

/* ---------- rulings (PLAN "Rulings"). Each id has a test of the same id in tools/tests/. ---------- */
const RULINGS = [
  { id: 'R1', q: 'Turn start order', a: 'Shackle counters tick down, then refill the hand to 5, then gain Command, then start-of-turn effects (in board order, R30).' },
  { id: 'R2', q: 'Who goes first', a: 'Decided at random. The first player gets no Command gain on turn 1 (starts on 4). The second player starts on 5 (BAL.secondCommand).' },
  { id: 'R3', q: 'One action per card per turn', a: 'A knight, Snare or set Edict on the board can do one thing a turn: move (an Engage is a move), unveil, or change stance.' },
  { id: 'R4', q: 'The Leader', a: 'The Leader may muster once and move once each turn, in either order. The Muster ring is wherever the Leader stands at the moment of mustering.' },
  { id: 'R5', q: 'Acting the turn it is played', a: 'A card played from the hand (mustered or set) can take its one action the same turn. A Charge knight moves one extra square that turn, if it is revealed or unveils as it moves.' },
  { id: 'R6', q: 'Unveiling', a: 'Unveiling by choice is the card\'s action: on its own, or where a veiled knight stops after a move (move and unveil are one action). Being engaged, Scout\'s Eye or an effect unveils it for free and doesn\'t use its action.' },
  { id: 'R7', q: 'Paths', a: 'Movement goes one square at a time, orthogonally; no diagonal movement. A card can\'t pass through any other card. Winged knights fly over cards and Ramparts but must end on a square they could stand on.' },
  { id: 'R8', q: 'Engaging mid-move', a: 'Moving into an enemy ends the move and starts the clash. A Mounted knight may move 1 and then engage with its second step.' },
  { id: 'R9', q: 'Your own cards', a: 'A knight can\'t end on a friendly card. Only the Leader can step onto its own card, which sends that card to the Barrow; the game asks first.' },
  { id: 'R10', q: 'Moving onto an enemy veiled Snare or Edict', a: 'The card is erased, unless it\'s a Snare whose trigger is "when stepped on" or "when engaged", which springs first.' },
  { id: 'R11', q: 'Mire', a: 'Checked when a non-Wraith knight ends a step there with Might 15 or more (after modifiers). Winged knights only sink if they end on it. Leaders can\'t enter the Mire, and nothing is mustered onto it.' },
  { id: 'R12', q: 'Rampart', a: 'Nothing can be mustered on, moved onto or end on a Rampart. A Siege knight can use its action next to a Rampart to breach it (it becomes Open Field).' },
  { id: 'R13', q: 'Order of modifiers', a: 'Printed stat, then Arms, then terrain, then triangle and traits, then Oaths, then card effects. "Set to N" effects apply last. Nothing goes below 0.' },
  { id: 'R14', q: 'Terrain in a clash', a: 'Each side uses the square it stands on, and the attacker uses the square it engaged from.' },
  { id: 'R15', q: 'Unveil effects come first', a: 'When a veiled card is engaged, its "on unveil" effect resolves before the clash. The clash still happens unless that effect destroys, moves or Shackles the attacker. A Shackled attacker is pushed back, and its action is spent.' },
  { id: 'R16', q: 'After the clash', a: 'A winning attacker moves into the defender\'s square, unless that square is a Rampart or Mire it couldn\'t enter. Then it stays where it was.' },
  { id: 'R17', q: 'Engaging a Leader', a: 'The attacker deals its Might as damage and stays on its own square. Leaders are never destroyed except at 0 Resolve.' },
  { id: 'R18', q: 'Ties', a: 'In an Advance vs Advance tie, both fall with no damage. In a Counter-stance tie, nobody falls and the attacker goes back to where it came from (its action is spent).' },
  { id: 'R19', q: 'Counter stance with a veiled attacker', a: 'Clash results never depend on stance being known. They use the final values after both unveil.' },
  { id: 'R20', q: 'What the opponent sees', a: 'All veiled cards look the same: a knight, a Snare or a set Edict, in any stance. A veiled knight\'s stance is hidden. Revealed cards show their stance.' },
  { id: 'R21', q: 'Always public', a: 'The size of each hand, deck counts, the Barrow, Resolve, Command, and which squares are occupied.' },
  { id: 'R22', q: 'Inspecting', a: 'You may inspect your own veiled cards at any time. Online, the opponent\'s game never receives your veiled identities, hand or deck order, only commitments, until a card is revealed.' },
  { id: 'R23', q: 'Snares', a: 'Snares only spring on the opponent\'s turn unless the card says otherwise. Each springs at most once and then goes to the Barrow (or stays, if it says "lasting").' },
  { id: 'R24', q: 'Edicts', a: 'Edicts are cast from hand in your own turn, never as responses on the opponent\'s turn. An Edict can be set veiled on the board as a bluff and cast later by unveiling it, which uses its action.' },
  { id: 'R25', q: 'Field caps', a: '5 knights and 5 Snares or set Edicts. You can\'t muster or set past the cap. Casting an Edict from hand doesn\'t use a slot.' },
  { id: 'R26', q: 'Arms', a: 'One per knight. A new one sends the old one to the Barrow. Arms go to the Barrow with their knight.' },
  { id: 'R27', q: 'Shackled', a: 'The card can\'t move, engage, change stance or unveil, but it can be engaged. "Shackled 1 turn" lasts until the end of its owner\'s next turn.' },
  { id: 'R28', q: 'Oaths are active from turn 1', a: '"Enters range" triggers when an enemy card ends a step inside Banner range, or when the Leader\'s move brings it into range.' },
  { id: 'R29', q: 'Smite and Chains', a: 'Never affect Legendaries, and Smite only destroys cards whose Might after modifiers is at or below its limit.' },
  { id: 'R30', q: 'Simultaneous effects', a: 'The player whose turn it isn\'t resolves first, then the player whose turn it is. Each side resolves in reading order from its own back row (left to right, back to front).' },
  { id: 'R31', q: 'Checkmate', a: 'At the end of a turn, if a Leader has no square it could move to and no square it could muster into, its owner is in check. If that\'s still true at the end of their next turn, they lose. Friendly cards don\'t count as blockers.' },
  { id: 'R32', q: 'Deck-out', a: 'If you must refill and your deck is empty, you play on with what you hold. You lose at the start of a turn when your deck and hand are both empty.' },
  { id: 'R33', q: 'Both at 0 Resolve at once', a: 'A draw.' },
  { id: 'R34', q: 'Turn limit', a: 'The higher Resolve wins, then the higher total DC of knights on the board, then a draw.' },
  { id: 'R35', q: 'Online timing', a: 'A turn timer. Running out ends your turn. Three timeouts in a row is a forfeit. A disconnect pauses the match for the reconnect window, then it\'s a forfeit. Conceding is always allowed.' },
  { id: 'R36', q: 'Deck legality', a: 'Exactly N cards, at most 3 copies (1 of a Legendary), and the deck\'s DC plus the Leader\'s Leader Cost within the cap. The Leader card may also appear in the deck, and counts as one of its copies.' },
];

/* ---------- UI timings (js/board.js, js/hud.js, js/play.js), in ms at 1× speed. Not rules: the sim never reads them. ---------- */
// PLAN "Motion rules": most motions 150–400 ms, only the big moments pause. Speed 2× halves them, instant skips them.
const UI_T = {
  gap: 60,            // pause between two events
  hop: 120,           // a move, per square (foot); Mounted gallop a little faster
  gallop: 95,
  fly: 300,           // a flyer's arc, whole move
  push: 170,
  muster: 300,        // drops into its stand
  unveil: 260,        // flips over
  stance: 200,        // the stand turns 90°
  fall: 420,          // leaves the board for the Barrow
  acted: 220,         // a veiled enemy card did something you can't see
  floater: 1100,      // a number or word floating up
  callout: 900,       // a card or Oath name, held
  damage: 450,        // the Resolve bar drains; the pale ghost bar follows after this
  ghost: 600,
  clashIn: 240,       // the clash close-up: cards slide in
  clashChip: 150,     // per modifier chip
  clashHold: 520,     // the result, held
  clashOut: 200,
  hitStop: 90,        // freeze on impact (+ per point of damage, up to hitStopMax)
  hitStopPer: 6,
  hitStopMax: 140,
  turnBanner: 900,    // "Your turn" banner
  terrain: 380,       // a square repainted
  aiPause: 160,       // between two of the AI's actions
  aiSpeed: 2,         // AI turns play at this speed (PLAN "Motion rules": 2× by default)
  shake: 260,
};
// The two houses (PLAN "Heraldry"): field, metal and charge, for pennants, card backs and banners. Player 1, Player 2.
const HOUSES = [
  { name: 'House Azure', field: '#2b4f8e', metal: '#e3c15b', charge: 'tower' },
  { name: 'House Gules', field: '#8e2626', metal: '#e6e1d3', charge: 'rose' },
];
