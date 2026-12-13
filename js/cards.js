'use strict';
/* =========================================================
   Cards. For now the test set (WP1 knights + WP2 effect cards); the 300-card set comes from tools/cards-gen.mjs (WP6).
   Rows:
     K(id, name, domain, cls, traits, cmd, might, ctr, oaths, abilities, dcOverride, leaderCostOverride)
     L(...)   the same, a Legendary (1 copy per deck; Smite and Chains never touch it)
     S(id, name, trigger, abilities, dc, opts)   Snare. opts: { lasting, any }
     E(id, name, abilities, dc)                  Edict
     A(id, name, cmd, abilities, dc)             Arms
   Oaths: 'name' or 'name:scope' with scope a domain, a class, 'a+b' for two, or 'all'. With no scope, Rally, Bulwark,
     Forced March and Quartermaster cover the Leader's own domain; Dread, Chains and Smite the class its class beats.

   The ability vocabulary (one shape for the engine, the AI and the encyclopedia; no per-card code):
     'charge'   a knight that moves BAL.chargeMove extra squares the turn it's mustered, revealed or unveiling as it moves (R5, reading 33)
     { on, do, target, n, ... }
       on (knights only)  'unveil'    when it's unveiled (engaged, by choice, by an effect or Scout's Eye)
                          'engage'    when it engages, before the clash
                          'muster'    when it's mustered (it stays veiled)
                          'fall'      when it falls to the Barrow
                          'turnStart' at the start of its owner's turn, while revealed
       Snares have no on: their trigger says when they spring (on the opponent's turn only, R23, unless opts.any):
                          'step'      an enemy moves onto it (R10)
                          'engage'    an enemy engages it or one of your cards in the 8 squares around it
                          'muster'    the opponent musters a knight in the 8 squares around it
                          'near'      an enemy knight ends a step in the 8 squares around it
                          'turn'      the opponent's turn starts with an enemy knight in the 8 squares around it
                          A Snare springs at most once and goes to the Barrow; a lasting one stays revealed and
                          springs at most once a turn.
       Edicts have no on: they resolve when cast (from hand, or by unveiling a set one, R24).
       do        'buff'     + n Might and Counter (stat: 'might' | 'counter' for one); until the end of the turn,
                            or for good with perm: true; set: true sets both to n instead (R13: applied last)
                 'shackle'  Shackled n turns (R27; Wraiths are immune)
                 'push'     n squares straight away from the source (Edicts: from the caster's Leader); Heavy can't be pushed
                 'draw'     the owner draws n (never past the hand size)
                 'destroy'  to the Barrow (max: only knights whose Might after modifiers is at most max)
                 'raise'    the owner's latest knight in the Barrow with Command ≤ n comes back veiled into the Muster ring
                 'terrain'  squares within n steps become terrain `to` (a terrain id, or 'home': the source's domain)
                 'unveil'   unveiled for free (R6)
       target    'self'      the card itself
                 'attacker'  the enemy that engaged it or set it off (also: the killer, for 'fall')
                 'defender'  what it engages (on: 'engage')
                 'foes'      every enemy card in the 8 squares around it (Edicts: in the caster's Banner range)
                 'allies'    every other friendly knight in the 8 squares around it (Edicts: in Banner range)
                 'owner'     its owner (draw, raise; the default for them)
                 Edicts only, chosen when cast: 'foe' (any enemy card on the board), 'ally' (a friendly knight),
                 'square' (a square in Banner range; the default for an Edict's terrain)
     Arms: { do: 'buff', n, stat? } (always on) and { do: 'grant', trait } (e.g. mounted, winged, heavy).
   DC and Leader Cost are worked out in rules.js (Rules.dc / Rules.leaderCost) unless overridden.
   ========================================================= */
const CARDS = [];
function K(id, name, domain, cls, traits, cmd, might, ctr, oaths = [], abilities = [], dc = null, lc = null) {
  CARDS.push({ id, name, kind: 'knight', domain, cls, traits, cmd, might, ctr, oaths, abilities, dcOver: dc, lcOver: lc, legend: false });
}
function L(...a) { K(...a); CARDS[CARDS.length - 1].legend = true; }
function S(id, name, trigger, abilities = [], dc = 10, opts = {}) {
  CARDS.push({ id, name, kind: 'snare', trigger, abilities, dcOver: dc, cmd: 0, might: 0, ctr: 0, traits: [], oaths: [], lasting: !!opts.lasting, any: !!opts.any });
}
function E(id, name, abilities = [], dc = 10) { CARDS.push({ id, name, kind: 'edict', abilities, dcOver: dc, cmd: 0, might: 0, ctr: 0, traits: [], oaths: [] }); }
function A(id, name, cmd, abilities = [], dc = 10) { CARDS.push({ id, name, kind: 'arms', abilities, dcOver: dc, cmd, might: 0, ctr: 0, traits: [], oaths: [] }); }

// ---- Plains: cavalry, levies, jousters
K('pl_levy', 'Vale Levy', 'plains', 'sword', [], 1, 5, 4, ['rally:plains']);
K('pl_pikeman', 'Pikeman of the Vale', 'plains', 'sword', ['pike'], 3, 10, 14, ['bulwark:plains']);
K('pl_cavalier', 'Cavalier of the Vale', 'plains', 'sword', ['mounted'], 5, 18, 12, ['rally:plains']);
K('pl_jouster', 'Tourney Jouster', 'plains', 'sword', ['mounted'], 6, 20, 10, [], ['charge']);
K('pl_bowman', 'Harvest Bowman', 'plains', 'bow', [], 2, 9, 6, ['march:plains']);
L('pl_aldric', 'Sir Aldric, the Golden Lance', 'plains', 'sword', ['mounted'], 10, 32, 24, ['steed']);
K('pl_squire', 'Squire of the Vale', 'plains', 'sword', [], 1, 4, 4, [], [{ on: 'muster', do: 'draw', n: 1 }]);
K('pl_herald', 'Vale Herald', 'plains', 'faith', [], 3, 6, 8, [], [{ on: 'fall', do: 'draw', n: 1 }]);
// ---- Woodland: rangers, archers, druids, outlaws
K('wd_ranger', 'Greenwood Ranger', 'woodland', 'bow', [], 3, 12, 8, ['scout']);
K('wd_outlaw', 'Hollow Oak Outlaw', 'woodland', 'sword', [], 2, 10, 6);
K('wd_druid', 'Grove Druid', 'woodland', 'arcane', [], 4, 8, 12, ['wind'], [{ on: 'unveil', do: 'shackle', target: 'attacker', n: 1 }]);
K('wd_horsebow', 'Forest Horse Archer', 'woodland', 'bow', ['mounted'], 5, 14, 8);
K('wd_witch', 'Thorn Witch', 'woodland', 'arcane', [], 4, 9, 8, [], [{ on: 'unveil', do: 'buff', target: 'self', n: 6, stat: 'counter' }]);
// ---- Highlands: griffin riders, eagle knights, mountain clans
K('hl_griffin', 'Griffin Rider', 'highlands', 'wing', ['mounted'], 6, 17, 12, ['march:wing']);
K('hl_eagle', 'Eagle Knight', 'highlands', 'wing', [], 4, 13, 10);
K('hl_clansman', 'Crag Clansman', 'highlands', 'sword', ['heavy'], 5, 15, 16);
K('hl_hedgewiz', 'Hedge Wizard', 'highlands', 'arcane', [], 4, 11, 9, ['wide']);
K('hl_stormcaller', 'Storm Caller', 'highlands', 'arcane', [], 5, 9, 9, [], [{ on: 'unveil', do: 'terrain', to: 'home', n: 1 }]);
// ---- Tidelands: marines, raiders, wardens
K('td_marine', 'Harbour Marine', 'tidelands', 'sword', [], 3, 11, 10);
K('td_raider', 'Sea Raider', 'tidelands', 'sword', [], 4, 14, 8, [], ['charge']);
K('td_warden', 'River Warden', 'tidelands', 'bow', ['pike'], 3, 9, 13, ['ironwill']);
K('td_scout', 'Tide Scout', 'tidelands', 'bow', [], 2, 7, 5, [], [{ on: 'muster', do: 'unveil', target: 'foes' }]);
K('td_harpooner', 'Harpooner', 'tidelands', 'bow', [], 4, 12, 8, ['chains:wing'], [{ on: 'engage', do: 'buff', target: 'defender', n: -3 }]);
// ---- Badlands: bruisers, mercenaries, siege crews
K('bd_bruiser', 'Ochre Bruiser', 'badlands', 'sword', ['heavy'], 6, 19, 17);
K('bd_merc', 'Sellsword', 'badlands', 'sword', [], 3, 12, 7);
K('bd_siege', 'Siege Crew', 'badlands', 'sword', ['siege'], 5, 13, 9);
K('bd_berserker', 'Red Berserker', 'badlands', 'sword', [], 5, 15, 6, [], [{ on: 'engage', do: 'buff', target: 'self', n: 4, stat: 'might' }]);
// ---- Stronghold: garrison, crossbows, engineers, paladins
K('st_spear', 'Garrison Spear', 'stronghold', 'sword', ['pike'], 2, 7, 11, ['quarter:stronghold']);
K('st_crossbow', 'Wall Crossbowman', 'stronghold', 'bow', [], 3, 11, 9);
K('st_paladin', 'Keep Paladin', 'stronghold', 'faith', ['heavy'], 7, 16, 20, ['bulwark:all']);
K('st_engineer', 'Castle Engineer', 'stronghold', 'sword', ['siege'], 4, 10, 10, ['pathfinder']);
K('st_cleric', 'Chapel Cleric', 'stronghold', 'faith', [], 3, 6, 10, ['wind']);
K('st_chaplain', 'Field Chaplain', 'stronghold', 'faith', [], 4, 8, 12, [], [{ on: 'turnStart', do: 'buff', target: 'allies', n: 2 }]);
// ---- Gravemoor: necromancers, revenants, plague knights
K('gm_necro', 'Barrow Necromancer', 'gravemoor', 'shadow', [], 5, 9, 9, ['dread:faith']);
K('gm_revenant', 'Revenant', 'gravemoor', 'sword', ['undead', 'wraith'], 4, 13, 8);
K('gm_plague', 'Plague Knight', 'gravemoor', 'sword', ['undead', 'heavy'], 6, 17, 15);
K('gm_wraith', 'Moor Wraith', 'gravemoor', 'shadow', ['wraith'], 3, 10, 6, ['rearguard'], [{ on: 'unveil', do: 'push', target: 'attacker', n: 1 }]);
L('gm_ashen', 'The Ashen Lord', 'gravemoor', 'shadow', ['undead'], 11, 34, 26, ['smite:faith']);
K('gm_bonecaller', 'Bone Caller', 'gravemoor', 'shadow', [], 6, 10, 10, [], [{ on: 'unveil', do: 'raise', n: 5 }]);
K('gm_carrier', 'Plague Carrier', 'gravemoor', 'sword', ['undead'], 3, 8, 6, [], [{ on: 'fall', do: 'destroy', target: 'attacker', max: 14 }]);

// ---- Snares
S('sn_pitfall', 'Pitfall', 'step', [{ do: 'destroy', target: 'attacker', max: 14 }], 20);
S('sn_net', 'Net', 'muster', [{ do: 'shackle', target: 'attacker', n: 1 }], 15);
S('sn_caltrops', 'Caltrops', 'near', [{ do: 'buff', target: 'attacker', n: -3 }], 15, { lasting: true });
S('sn_ambush', 'Ambush Party', 'engage', [{ do: 'raise', n: 5 }], 25);
S('sn_murder', 'Murder Holes', 'engage', [{ do: 'buff', target: 'attacker', n: -5 }], 20);
S('sn_greekfire', 'Greek Fire', 'step', [{ do: 'destroy', target: 'attacker' }], 40);
S('sn_retreat', 'False Retreat', 'engage', [{ do: 'push', target: 'attacker', n: 2 }], 20);
S('sn_barricade', 'Spiked Barricade', 'turn', [{ do: 'shackle', target: 'foes', n: 1 }], 30);
S('sn_alarm', 'Alarm Bell', 'near', [{ do: 'unveil', target: 'attacker' }, { do: 'draw', n: 1 }], 10, { any: true });

// ---- Edicts
E('ed_rally', 'Rally Cry', [{ do: 'buff', target: 'allies', n: 3 }], 15);
E('ed_volley', 'Volley', [{ do: 'destroy', target: 'foe', max: 8 }], 20);
E('ed_judgement', 'Holy Judgement', [{ do: 'destroy', target: 'foe', max: 14 }], 35);
E('ed_raise', 'Raise Dead', [{ do: 'raise', n: 12 }], 30);
E('ed_decree_pl', 'Decree of the Vale', [{ do: 'terrain', to: 'plains', n: 1 }], 30);
E('ed_siegeworks', 'Siege Works', [{ do: 'terrain', to: 'open', n: 0 }], 15);
E('ed_hex', "Witch's Hex", [{ do: 'buff', target: 'foe', n: 5, set: true }], 25);
E('ed_flare', 'Signal Flare', [{ do: 'unveil', target: 'foes' }], 10);
E('ed_supply', 'Supply Train', [{ do: 'draw', n: 2 }], 20);
E('ed_shackles', 'Iron Shackles', [{ do: 'shackle', target: 'foe', n: 1 }], 20);
E('ed_gale', 'Gale', [{ do: 'push', target: 'foe', n: 1 }], 15);
E('ed_vigil', 'Vigil', [{ do: 'buff', target: 'ally', n: 2, perm: true }], 20);

// ---- Arms
A('ar_lance', 'Lance', 1, [{ do: 'buff', n: 5, stat: 'might' }], 15);
A('ar_shield', 'Tower Shield', 1, [{ do: 'buff', n: 6, stat: 'counter' }], 15);
A('ar_warhorse', 'Warhorse', 2, [{ do: 'grant', trait: 'mounted' }], 20);
A('ar_saddle', 'Griffin Saddle', 3, [{ do: 'grant', trait: 'winged' }], 25);
A('ar_relic', 'Relic of the Saint', 2, [{ do: 'buff', n: 3 }], 20);
A('ar_plate', 'Plate Harness', 2, [{ do: 'buff', n: 2, stat: 'counter' }, { do: 'grant', trait: 'heavy' }], 20);
