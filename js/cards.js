'use strict';
/* =========================================================
   Cards. For now the ~30-card test set (WP1); the 300-card set comes from tools/cards-gen.mjs (WP6).
   Rows:
     K(id, name, domain, cls, traits, cmd, might, ctr, oaths, abilities, dcOverride, leaderCostOverride)
     L(...)   the same, a Legendary (1 copy per deck; Smite and Chains never touch it)
     S(id, name, trigger, abilities, dc)   Snare: trigger 'step' | 'engage' | 'muster' | 'turn' (effects in WP2)
     E(id, name, abilities, dc)            Edict
     A(id, name, cmd, abilities, dc)       Arms (WP2)
   Oaths: 'name' or 'name:scope' with scope a domain, a class, 'a+b' for two, or 'all'.
   Abilities: 'charge' (acts the turn it's mustered), or effect objects
     { on: 'unveil'|'engage'|'muster'|'fall'|'turnStart', do: 'buff'|'shackle'|'push'|'draw'|'destroy'|'raise'|'terrain'|'unveil', target, n }.
   DC and Leader Cost are worked out in rules.js (Rules.dc / Rules.leaderCost) unless overridden.
   ========================================================= */
const CARDS = [];
function K(id, name, domain, cls, traits, cmd, might, ctr, oaths = [], abilities = [], dc = null, lc = null) {
  CARDS.push({ id, name, kind: 'knight', domain, cls, traits, cmd, might, ctr, oaths, abilities, dcOver: dc, lcOver: lc, legend: false });
}
function L(...a) { K(...a); CARDS[CARDS.length - 1].legend = true; }
function S(id, name, trigger, abilities = [], dc = 10) { CARDS.push({ id, name, kind: 'snare', trigger, abilities, dcOver: dc, cmd: 0, might: 0, ctr: 0, traits: [], oaths: [] }); }
function E(id, name, abilities = [], dc = 10) { CARDS.push({ id, name, kind: 'edict', abilities, dcOver: dc, cmd: 0, might: 0, ctr: 0, traits: [], oaths: [] }); }

// ---- Plains: cavalry, levies, jousters
K('pl_levy', 'Vale Levy', 'plains', 'sword', [], 1, 5, 4, ['rally:plains']);
K('pl_pikeman', 'Pikeman of the Vale', 'plains', 'sword', ['pike'], 3, 10, 14, ['bulwark:plains']);
K('pl_cavalier', 'Cavalier of the Vale', 'plains', 'sword', ['mounted'], 5, 18, 12, ['rally:plains']);
K('pl_jouster', 'Tourney Jouster', 'plains', 'sword', ['mounted'], 6, 20, 10, [], ['charge']);
K('pl_bowman', 'Harvest Bowman', 'plains', 'bow', [], 2, 9, 6, ['march:plains']);
L('pl_aldric', 'Sir Aldric, the Golden Lance', 'plains', 'sword', ['mounted'], 10, 32, 24, ['steed']);
// ---- Woodland: rangers, archers, druids, outlaws
K('wd_ranger', 'Greenwood Ranger', 'woodland', 'bow', [], 3, 12, 8, ['scout']);
K('wd_outlaw', 'Hollow Oak Outlaw', 'woodland', 'sword', [], 2, 10, 6);
K('wd_druid', 'Grove Druid', 'woodland', 'arcane', [], 4, 8, 12, ['wind'], [{ on: 'unveil', do: 'shackle', target: 'attacker', n: 1 }]);
K('wd_horsebow', 'Forest Horse Archer', 'woodland', 'bow', ['mounted'], 5, 14, 8);
// ---- Highlands: griffin riders, eagle knights, mountain clans
K('hl_griffin', 'Griffin Rider', 'highlands', 'wing', ['mounted'], 6, 17, 12, ['march:wing']);
K('hl_eagle', 'Eagle Knight', 'highlands', 'wing', [], 4, 13, 10);
K('hl_clansman', 'Crag Clansman', 'highlands', 'sword', ['heavy'], 5, 15, 16);
K('hl_hedgewiz', 'Hedge Wizard', 'highlands', 'arcane', [], 4, 11, 9, ['wide']);
// ---- Tidelands: marines, raiders, wardens
K('td_marine', 'Harbour Marine', 'tidelands', 'sword', [], 3, 11, 10);
K('td_raider', 'Sea Raider', 'tidelands', 'sword', [], 4, 14, 8, [], ['charge']);
K('td_warden', 'River Warden', 'tidelands', 'bow', ['pike'], 3, 9, 13, ['ironwill']);
// ---- Badlands: bruisers, mercenaries, siege crews
K('bd_bruiser', 'Ochre Bruiser', 'badlands', 'sword', ['heavy'], 6, 19, 17);
K('bd_merc', 'Sellsword', 'badlands', 'sword', [], 3, 12, 7);
K('bd_siege', 'Siege Crew', 'badlands', 'sword', ['siege'], 5, 13, 9);
// ---- Stronghold: garrison, crossbows, engineers, paladins
K('st_spear', 'Garrison Spear', 'stronghold', 'sword', ['pike'], 2, 7, 11, ['quarter:stronghold']);
K('st_crossbow', 'Wall Crossbowman', 'stronghold', 'bow', [], 3, 11, 9);
K('st_paladin', 'Keep Paladin', 'stronghold', 'faith', ['heavy'], 7, 16, 20, ['bulwark:all']);
K('st_engineer', 'Castle Engineer', 'stronghold', 'sword', ['siege'], 4, 10, 10, ['pathfinder']);
K('st_cleric', 'Chapel Cleric', 'stronghold', 'faith', [], 3, 6, 10, ['wind']);
// ---- Gravemoor: necromancers, revenants, plague knights
K('gm_necro', 'Barrow Necromancer', 'gravemoor', 'shadow', [], 5, 9, 9, ['dread:faith']);
K('gm_revenant', 'Revenant', 'gravemoor', 'sword', ['undead', 'wraith'], 4, 13, 8);
K('gm_plague', 'Plague Knight', 'gravemoor', 'sword', ['undead', 'heavy'], 6, 17, 15);
K('gm_wraith', 'Moor Wraith', 'gravemoor', 'shadow', ['wraith'], 3, 10, 6, ['rearguard'], [{ on: 'unveil', do: 'push', target: 'attacker', n: 1 }]);
L('gm_ashen', 'The Ashen Lord', 'gravemoor', 'shadow', ['undead'], 11, 34, 26, ['smite:faith']);
// ---- Snares and Edicts (no effects until WP2; here for R10 and field caps)
S('sn_pitfall', 'Pitfall', 'step', [], 20);
S('sn_net', 'Net', 'muster', [], 15);
E('ed_rally', 'Rally Cry', [], 15);
