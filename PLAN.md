# Rivals of Iron: a tactics card duel

A spiritual successor to *Yu-Gi-Oh! The Duelists of the Roses* (DOTR, PS2, 2001). It's a 1v1 card game on a grid with terrain. Your Leader walks the board and musters knights around itself, and you win by breaking the enemy Leader. Everything is medieval: knights, bruisers, cavalry, winged cavalry, archers, wizards, necromancers, clerics. The project copies the setup and tooling expectations of Spillover: vanilla HTML/JS with no dependencies, built for desktop, plus a headless sim, a dev panel, the encyclopedia (GDD), a trailer director and store art.

**Platforms: desktop only, Windows first.** One Windows build through Electron. Linux and the Steam Deck run that same Windows build through **Proton**, so there is no native Linux build. No Mac build for now. The web build stays for desktop browsers (itch.io, quick testing). No phone or tablet version: no Android build, no touch controls, no phone layouts. The UI is designed for 1280×720 and up, scaling to big screens with Spillover's `--uz` zoom.

---

## 1. DOTR rules recap (what we inherit)

I checked these against Yugipedia (the gameplay, Deck Leader and Deck Cost pages) and Wikipedia's game article. Items marked *(recalled)* weren't spelled out on those pages and should be checked against a playthrough.

| DOTR rule | Detail |
|---|---|
| Board | 7×7 grid. Leaders start on opposite edges. Every square has a terrain. |
| Life | 4000 LP each. The Deck Leader *is* your LP: an attack on it is a direct attack. |
| Deck | 40 cards + 1 Deck Leader (not counted). Every card has a **Deck Cost (DC)**. Deck DC = sum of the 40 (leader excluded). Campaign rule: you can't duel an opponent whose deck DC is lower than yours. |
| DC formula | Monsters: `(ATK + DEF) × 0.01`, +5 per effect type, +5 for Immortals. Spells and traps are tiered by hand (power-ups 10, terrain spells 30, strongest 40–99, Fake Trap 5). |
| Hand | 5-card opening hand, refilled to 5 each turn *(recalled)*. |
| Summoning Power | Start with 4 SP, +3 at the start of each turn, max 12. A monster costs SP equal to its Level. Spells and traps cost 0. |
| Summoning | Only into the 3×3 **Summoning Area** around the Leader, once per turn, and always **face-down in attack position**. |
| Field cap | At most 5 monsters and 5 spells/traps on the board. |
| Movement | Each card acts once per turn: move 1 square, flip, or change position. Defense position can't move: moving switches it to attack. Face-up monsters on favourable terrain move 2. |
| Leader | Moves 1 per turn and can't attack. It can walk over and destroy its own cards. **Checkmate:** a Leader that can't move or summon because enemies or Labyrinth block every side loses after one turn. |
| Battle | Move into an enemy: both flip face-up and fight with normal ATK/DEF rules. Attack vs attack: the lower one is destroyed and its owner loses the difference. Attack vs defense: ATK > DEF destroys the defender with no LP loss, ATK < DEF costs the attacker the difference *(recalled)*. |
| Spells/traps on board | They move too. Moving over a spell or trap erases it. A face-up spell activates when moved. A sprung trap can't move. |
| Combos | Tag cards in hand to fuse monsters or apply Power-Ups (equips). |
| Terrain | 10 types. A favourable type gets +500 ATK/DEF and moves 2 (face-up only). An unfavourable type gets −500. LABYRINTH is impassable. CRUSH destroys any non-Immortal with ATK ≥ 1500 that enters (Immortals get a bonus there). TOON boosts Toons and weakens everyone else. |
| Spellbind | Can't move or change position for N turns (∞ = eternal). Caused by effects, or by an attribute cycle after battle (Light→Dark→Wind→Earth→Fire→Water→Light). |
| Leader ranks | 12 ranks (NCO → Secretary of Defence) earned by XP. A monster must reach 2nd Lt. to lead. Abilities unlock with rank and depend on type and level. |
| Leader abilities | Increased Movement, Extended Support Range (3×3 → 5×5), Increased Strength / Improved Resistance / Movement Boost for same-type friendlies, Level Cost Reduction for same type, LP Recovery (50/turn), Direct Damage Halved, Open Opponent's Card, Weaken / Spellbind / Destroy Specific Enemy Type, Terrain Change. |
| Win | Opponent at 0 LP; Leader checkmated; more LP after 100 turns; Exodia. Deck-out loses *(recalled)*. |
| Other | Destiny Draw (a pity card when losing badly), graveyard slot machine for card rewards, Reincarnation. |

### What we change

1. **Counter replaces defense.** A knight in Counter stance **destroys the attacker** when its Counter beats the attacker's Might (DOTR only bounced damage back).
2. **Leader Oaths are always on.** Every knight card has its leader ability printed on it, active as soon as it's picked as Leader. There are no ranks or XP.
3. **Weapon triangle** (Fire Emblem style) on top of terrain: Sword > Bow > Wing > Sword.
4. **Domains are medieval lands**, not monster types. A knight's domain is printed on its card, and standing on that terrain gives it the bonus.
5. **Decks are 45–60 cards, set per match**, and you bring exactly that many. A Deck Cost cap is also set per match.
6. **All cards are available** (no collection grind for now), so DOTR's slots, Reincarnation and XP are out. Destiny Draw is optional (an AI handicap setting).
7. **Numbers a hundred times smaller.** DOTR's 1800 ATK vs 4000 LP becomes 18 Might vs 40 Resolve: single and double digits on cards, the same fights and the same ratios (see "Number scale" in section 3).

---

## 2. Names

### Game title

**Chosen: Rivals of Iron.** Before announcing it: a trademark search (USPTO / EUIPO / UKIPO), a Steam and itch.io search, and a domain and social handle check. The shortlist below is kept as fallbacks.

Every name below was web-searched before it went on the list (Dec 2026), and the top ones searched again more deeply after a quick search missed *Crownsworn*. "Clear" means no game of that name turned up; it is **not** a trademark search. The final pick still needs a trademark search (USPTO / EUIPO / UKIPO), a Steam and itch.io search, and a domain check.

**"… of Iron" names: the same shape, without "Duelists"**

Searched one by one. None turned up a game with the exact name.

| Name | Why | Nearby names to know about |
|---|---|---|
| **Rivals of Iron** *(chosen)* | The closest match in meaning to "Duelists": two rivals, one board. Short and easy to say. | *Rule of Iron: Dark Age*, *Standard of Iron* (strategy games) |
| **Vassals of Iron** | Every knight is sworn to its Leader. Distinctive. | *Vassals* (an indie feudal strategy game) |
| **Lieges of Iron** | The Leader is the liege. | *Haegemonia: Legions of Iron* (an old space strategy game) |
| **Champions of Iron** | Plain and heroic. | *Champions of Midgard* and other "Champions of …" board games; a bit generic |
| **Banners of Iron** | Banners are the game's motif. | *Banners of Ruin* (a medieval deckbuilder) |
| **Wardens of Iron** | Knights who hold the field. | *Wardens* (a Steam tactical card battler, the same genre) |
| **Heralds of Iron** | Heralds and heraldry. | Sounds like *Hearts of Iron* (Paradox), so likely a problem |
| ~~Oaths of Iron~~ | Out: too close to *The Iron Oath* (a Steam tactics RPG). | |

**"Duelists of …" names: the direct nod to DOTR (not recommended)**

| Name | Search result |
|---|---|
| **Duelists of Iron** | Clear: no game found. The nearest uses are a Pathfinder NPC called "Iron Duelist", a Marvel *Iron Fist* episode ("A Duel of Iron") and an Iron Maiden song ("The Duellists"). Iron fits the setting: armour, swords, an iron crown. |
| Duelists of the Crown / of Steel / of the Banner | Clear: no game found. |
| Duelists of the Thorn / of the Lily / of the Realm | Clear: no game found, but Thorn and Lily stay very close to "of the Roses". |

The risk with this pattern is Konami, not other games. Konami owns or has filed many "Duelist" marks for its games and card products (DUELIST PACK, DUELIST LEAGUE, DUELIST KING TOURNAMENT, *Legacy of the Duelist*, a 2026 DUELIST POINT filing), and "Duelists of the ___" is the shape of their title. Others do ship "Duelists" games, though: *Duelists of Eden* is on Steam, and there's a *Duelists* board game on Kickstarter and a *Duelists* game on itch.io. So "Duelists of Iron" looks usable, with these precautions:
- Don't use "Yu-Gi-Oh!", the Roses, the Konami look or their logo style anywhere. Store pages may say "inspired by classic PS2 tactics card games", not name DOTR.
- Choose a logo where **Iron** is the big word and "Duelists of" is small.
- Get a trademark search done by someone qualified before announcing. If they flag "Duelists", fall back to **Banneroath** or another clear name below.

**Clear: no game found with the name**

| Name | Why | Nearby names to know about |
|---|---|---|
| **Banneroath** *(fallback)* | Banners and Oaths, the two things a Leader brings. One word, easy to say and spell. | *The Banner Saga*, *Bannerlord*, *Bannerman* share the "banner" start but not the name |
| **Vowfield** | Oaths sworn on the field of battle; short and unusual, so easy to search. | *Volfield* (a mobile arcade game), one letter apart |
| **Liegeborn** | The Leader is the liege, and every card is sworn to one. | *Liege*, *Liegecraft*, *My Liege* (liege names are common) |
| **Liegemark** | The mark of your liege: the heraldry on every card. | Same liege crowd as above |
| **Lance & Liege** | The knight and its lord, alliterative. | Same liege crowd |
| **Fieldmarch** | Marching across the field; the board is the war table. | *Field of Mars* (a tabletop wargame), *Field Marshal* (browser and board games) |
| **Knightmuster** | Mustering knights is the core action. | *CrownMuster* (an indie strategy game), *Muster: Raise the Banners* (a 2025 two-player card game), *Knightmare* |
| **Heraldic** | One word, all about the look. | *Heraldry Studio* (a heraldry app on Steam) |
| **Tabard** | The surcoat a knight wears his arms on. Short and medieval. | Only World of Warcraft add-ons named after tabards |
| **Banner & Counter** | Names the game's two twists. | None found, but generic |

**Too close to something, or taken (left out)**

| Name | Why it's out |
|---|---|
| Oathbound | In use. |
| Crownsworn | An upcoming game (my quick search missed it). |
| Kingsfold | An open-source browser trading game of that name is on GitHub. |
| Seven Banners | *Seven Banners: Greater Kuala Lumpur* exists. |
| Banneret | A Steam deckbuilder / party tactics game called *Banneret* exists. |
| Oriflamme | A popular medieval card game (Studio H, 2019) with expansions. |
| Fealty | A Steam strategy game (2024). |
| Crown Gambit, My Liege, Crown of Thorns | On Steam. |
| Musterfield | Too close to *Muster: Raise the Banners*, a two-player castle card game. |
| Gonfalon | A location in *The Elder Scrolls Online*, and a word few people can say. |
| Liegelord | *Liege Lords* (itch.io card game). |
| Kingsmate | Too close to *Kingmaker* (Steam) and the chess variant *Knightmate*. |
| Sworn Banners, Bannerfield, The Seventh Banner | No exact match, but the "banner" space is crowded (*Sword & Banner*, *Tattered Banners*, *War of Banners*, *The Last Banner*, *Bannermen*, *Banners of Ruin*). |
| Thornfield | Thornfield Hall from *Jane Eyre*, and *Thornfell Manor* (a text adventure). |
| Pennant | Reads as baseball first. |

### Terms (DOTR → ours)

| DOTR | Ours | Notes |
|---|---|---|
| Monster card | **Knight** | Even wizards and necromancers are "knights" of a house: one plain word for a unit. |
| Attack (action) | **Engage** | "Your Cavalier engages the Pikeman." The fight itself is a **Clash**. |
| ATK | **Might** | |
| Defense position | **Counter stance** | The other stance is **Advance**. |
| DEF | **Counter** | Counter strength. |
| Face-down | **Veiled** | "Unveil" = flip face-up. |
| Trap card | **Snare** | Set on the board, springs on a condition. Alternatives: Ambush, Stratagem. |
| Magic card | **Edict** | Instant, cast from hand. Terrain-changing Edicts are **Decrees**. |
| Power-Up (equip) | **Arms** | Weapons, mounts, relics attached to a knight. |
| Fusion | **Union** | Squire + Warhorse → Knight-Errant (later phase). |
| Graveyard | **The Barrow** | Alternatives: the Fallen, the Ossuary. |
| Life Points | **Resolve** | |
| Deck Leader | **Leader** | Plain, as you asked. "Liege" in lore text. |
| Leader ability | **Oath** | |
| Summoning Power | **Command** | Start 4, +3 per turn, max 12 (DOTR's numbers). |
| Monster Level | **Command cost** | |
| Summon | **Muster** | The 3×3 ring is the **Muster ring**. |
| Support Range | **Banner range** | 3×3, widened to 5×5 by an Oath. |
| Spellbind | **Shackled** | |
| Immortal type | **Wraith** trait | Crosses the Mire. |
| Deck Cost | **Deck Cost (DC)** | Kept plain; players know it. |

---

## 3. Core rules (first draft, every number a `BAL` knob)

### Number scale

DOTR's numbers are a hundred times bigger than they need to be: every ATK ends in 00 and every bonus is 500. Here every stat is DOTR's divided by 100, so the game plays the same and the cards are easier to read and add up.

| Number | DOTR | Ours | Range on cards |
|---|---|---|---|
| Might / Counter | 0–4500 | **0–45** | Levies 3–8, line knights 10–20, elites 20–30, Legendaries 30–45. Lore knights low (4–14) with strong effects. |
| Resolve (life) | 4000 | **40** to start | Tuned by the sim: 40 keeps DOTR's pace (a direct hit from a line knight takes a quarter to a half); 60–100 gives longer games. Kept in double or low triple digits. |
| Terrain bonus / penalty | ±500 | **±5** | |
| Weapon triangle | (new) | **±3** | Smaller than terrain, so terrain still matters most. |
| Pike vs Mounted, Siege vs Leader | (new) | **+5** | |
| Arms (equips) | +500 to +1000 | **+3 to +10** | |
| Mire threshold | ATK ≥ 1500 | **Might ≥ 15** | |
| Resolve recovery Oath | 50 per turn | **1 per turn** | |
| Command (summoning power) | 4 start, +3, max 12 | unchanged | Already small. |
| Deck Cost | (ATK+DEF)/100 + 5 per effect | **Might + Counter + 5 per ability** | Same values as DOTR. |

Rules for keeping it that way:
- **Whole numbers only.** Anything that halves or scales rounds up (`Math.ceil`), so no fractions ever show.
- **No number lives in rules code.** Every stat-derived constant above is a `BAL` knob, so the scale can be changed in one place.
- The sim's `RESOLVE=` sweep and `SCALE=` switch (section 10) check the pace and that the balance holds at another scale (×10 should play exactly the same; if it doesn't, a number is hard-coded somewhere).
- Damage is the clash difference, so most clashes cost single digits of Resolve and direct hits cost double digits. The HUD can show Resolve as a bar with the number, and the clash preview shows the exact result before you commit.

### Setup
- 7×7 board (`BAL.board`), terrain from a map preset or generated (both Leaders' home domains feature on it).
- Each player brings **1 Leader + exactly N cards** (N = the match's deck size, 45–60, default 50). The Leader doesn't count toward N.
- Copies: at most 3 of a card, 1 of a **Legendary** (`BAL.copies`).
- **Deck Cost cap:** the N cards' DC **plus the Leader's Leader Cost** must be ≤ the match cap. Every knight has two costs: its DC as a card in the deck, and a separate **Leader Cost** when it's picked as Leader (see "Leader Cost" below).
- Resolve 40 (`BAL.resolve`, tuned by the sim between 30 and 100, see "Number scale"). Opening hand 5, refilled to 5 at the start of each turn. First player doesn't draw on turn 1.

### A turn
1. **Refill** to 5 cards; gain +3 Command (max 12).
2. **Act** in any order: the Leader musters once **and** moves once, in either order (R4); every knight, Snare and Edict on the board may act once (move, unveil, change stance, or Engage by moving into an enemy). Edicts can be cast from hand at any time in your turn.
3. **End**: end-of-turn Oaths (e.g. Resolve recovery), Shackle counters tick.

### Mustering
- Into an empty square of the Muster ring (the 8 squares around the Leader). Costs the knight's Command. Always **veiled, Advance stance**.
- Board cap: 5 knights, 5 Snares/set Edicts (`BAL.fieldCap`).
- **Arms** are played onto a friendly knight inside Banner range, costing their own Command (DOTR equips cost 0; ours cost a little so they aren't free stat sticks).

### Movement
- Infantry move 1, orthogonally only. No diagonal moves, for any card (settled).
- **Mounted** move 2 (in a straight line, can't pass through units).
- **Winged** move 2 and fly over units and Ramparts.
- **Home terrain** (a revealed knight standing on its domain): +1 move and +5 Might/Counter.
- Moves are capped at 3. Veiled knights never get the terrain move bonus (as in DOTR).
- Counter stance can't move; moving it switches it to Advance (DOTR rule).

### Clash (Engage)
Both unveil. Final values = printed + home terrain ±5 + triangle ±3 + Arms + Oaths + effects.

| Attacker | Defender | Result |
|---|---|---|
| Advance, Might A | Advance, Might D | Higher Might wins; loser to the Barrow; loser's owner loses `|A−D|` Resolve. Tie: both fall, no damage. |
| Advance, Might A | **Counter stance**, Counter C | **A > C:** defender falls, no Resolve damage. **C > A:** **attacker falls** and its owner loses `C−A` Resolve (settled; `BAL.counterDamage` stays only so the sim can compare). **Tie:** nobody falls, the attacker is pushed back to where it came from. |
| Any | **Leader** | Direct hit: the defender's owner loses A Resolve. Leaders can't Engage. |
| Any | Veiled Snare or Edict | It's erased (DOTR rule), unless the Snare's trigger is "when engaged". |

Counter is what makes defense interesting: a veiled knight in Counter stance is a real threat to anyone who attacks blindly, and Scouting (unveil effects, the Scout's Eye Oath) gains value.

### Weapon triangle
- **Steel:** Sword > Bow > Wing > Sword (your triangle; "Sword" covers every melee weapon: swords, axes, maces, polearms).
- **Lore:** Faith > Shadow > Arcane > Faith (clerics smite necromancers, necromancers corrupt wizards, wizards outmatch priests).
- Advantage: +3 Might and Counter for the clash; disadvantage: −3 (`BAL.triangle`). Steel vs Lore is neutral, but Lore knights have low printed stats and strong effects.
- **Traits** add Fire Emblem's "effective" bonuses (each knight has 0–2): **Mounted** (moves 2; Pike is effective against it), **Pike** (+5 vs Mounted), **Heavy** (+Counter, can't be pushed, sinks in the Mire), **Wraith** (crosses the Mire, immune to Shackle), **Siege** (+5 vs Leaders and Ramparts), **Undead** (Faith is effective against it).

So: bruiser = Sword + Heavy; cavalry = Sword/Pike + Mounted; winged cavalry = Wing (+Mounted); horse archers = Bow + Mounted; necromancer = Shadow; wizard = Arcane; paladin = Faith (+Heavy).

### Domains and terrain (10, mirroring DOTR's 10)

| Terrain | Domain? | Favours (+5, +1 move) | Hinders (−5) | Feel |
|---|---|---|---|---|
| **Plains** | yes | Plains knights | Tidelands | Cavalry, levies, jousters |
| **Woodland** | yes | Woodland knights | Badlands | Rangers, archers, druids, outlaws |
| **Highlands** | yes | Highlands knights | Gravemoor | Griffin riders, mountain clans, eagle knights |
| **Tidelands** | yes | Tidelands knights | Highlands | Marines, sea raiders, river wardens |
| **Badlands** | yes | Badlands knights | Woodland | Bruisers, mercenaries, siege crews |
| **Stronghold** (castle) | yes | Stronghold knights | — | Garrison, heavy infantry, crossbows, engineers |
| **Gravemoor** | yes | Gravemoor knights | Stronghold | Necromancers, revenants, plague knights |
| **Open Field** | no | — | — | DOTR's Normal |
| **Rampart** | no | blocks movement and placement (Winged fly over; Siege can breach) | | DOTR's Labyrinth |
| **Mire** | no | Wraiths +5 | non-Wraith knights with Might ≥ 15 sink (destroyed) | DOTR's Crush |

(Hindrance pairs are a first guess and a knob. A possible 8th domain later: **Hallowed** ground, DOTR's Toon analogue, favouring Faith knights and weakening everyone else.)

### Oaths (Leader abilities, always on)
Each knight card prints 1–2 Oaths and its own domain/class, which scope them. Weak knights get the strongest Oaths, so picking a Leader is a real choice and not just "the biggest card".

| Oath | Effect (in Banner range unless noted) | DOTR source |
|---|---|---|
| Rally | Same domain/class: +X Might/Counter | Increased Strength |
| Bulwark | Same domain/class: immune to enemy Snares and Edicts | Improved Resistance |
| Forced March | Same domain/class: +1 move | Movement Boost |
| Swift Steed | Leader moves 2 | Increased Movement |
| Wide Command | Banner range 5×5 | Extended Support Range |
| Quartermaster | Same domain/class cost 1 less Command | Level Cost Reduction |
| Iron Will | Direct hits on the Leader deal half | Direct Damage Halved |
| Second Wind | +1 Resolve at end of turn (DOTR's 50 of 4000 rounds to 1 of 40, a little stronger) | LP Recovery |
| Scout's Eye | Enemies entering range unveil | Open Opponent's Card |
| Dread | Enemies of a class: −X | Weaken Specific Type |
| Chains | Enemies of a class entering range are Shackled 1 turn | Spellbind Specific Type |
| Smite | Enemies of a class with Might ≤ X entering range fall | Destroy Specific Type (capped, so it isn't a lockout) |
| Pathfinder | Squares the Leader leaves become its domain | Terrain Change |
| *new:* Rearguard | Leader can't be checkmated while ≥ 1 friendly knight is adjacent | — |

### Win and loss
Resolve 0; **checkmate** (R31: still boxed in at the end of the turn after being put in check); **deck-out** (R32: deck and hand both empty); turn limit (`BAL.turnLimit`, 60 turns for 2×30 at default deck size) → higher Resolve wins, then higher board value, then draw.

### Leader Cost

Every knight card prints two costs: **DC** (as a card in the deck) and **Leader Cost** (a crown icon, when it leads). They are worked out from different things, because a Leader never fights:

- **DC** comes from what the card does on the board: `Might + Counter + 5 per ability + 3 per trait` (below).
- **Leader Cost** comes from its **Oaths** only: `sum of each Oath's weight × scope`, plus a small base (`BAL.leaderBase`). Each Oath has a weight in `OATHS` (e.g. Rally 12, Wide Command 10, Iron Will 15, Smite 20). Scope multiplies it: ×1 for one domain or class, ×1.5 for two, ×2.5 for "all friendlies".

So a weak levy with a powerful Oath is cheap in the deck but expensive to lead, and a big Legendary with a narrow Oath is the reverse. That makes Leader choice a real trade against the deck: a strong Leader leaves less of the cap for the deck. The deck builder shows both, and the sim reports each Leader's win rate against its Leader Cost so the weights can be tuned (section 10).

The card data gets a Leader Cost override column for hand-tuning:
```js
// id, name, kind, domain, cls, traits, cmd, might, ctr, oaths, abilities, dc override, leader cost override
```

### Deck Cost formula
`DC = Might + Counter + 5 per ability + 3 per trait + tier override` (DOTR's formula without the ÷100, because the stats are already small, so DCs come out the same as DOTR's: 5 to about 90 per card, around 1000–1500 for a 50-card deck). Snares, Edicts and Arms are hand-tiered (5–60). The encyclopedia shows the formula next to every card, and the sim reports cards whose win-rate contribution disagrees with their DC (section 10).

---

## 4. Map layouts

### Coordinates and starts
- Columns **A–G** left to right and rows **1–7** from Player 1's side, so row 1 is Player 1's back row. Grids below are drawn with Player 2 at the top (row 7) and Player 1 at the bottom (row 1).
- Leaders start on **D1** (Player 1) and **D7** (Player 2).
- Legend: `P` Plains, `W` Woodland, `H` Highlands, `T` Tidelands, `B` Badlands, `S` Stronghold, `G` Gravemoor, `.` Open Field, `#` Rampart, `~` Mire.

### Rules every standard map follows
These are checked by `tools/maps-check.mjs`, and the build fails on a bad map. I already ran these checks on the eight maps below.
1. **Mirrored by a half turn:** each square matches the square opposite it through the centre (`A1` ↔ `G7`), so both players get the same map. Campaign or puzzle maps may break this if tagged `asym`.
2. Leader start squares are Open Field, and at least 4 of each Leader's 8 Muster ring squares are enterable (no Rampart or Mire).
3. Every square that isn't a Rampart can be reached on foot from both Leaders. Nothing is sealed off.
4. No Mire in a starting Muster ring.
5. No single domain covers more than 40% of the board, and at least a third is Open Field, so a deck from a domain that isn't on the map can still win.
6. 7×7 for the prototype (`BAL.board`). Larger 9×9 "grand" maps can come later.

### The map pool (8 to start)

**1. The Open Field**: tutorial and first matches. Nearly flat, few bonuses.
```
7  . . . . . . .
6  . P . . . P .
5  . . . . . . .
4  P . . W . . P
3  . . . . . . .
2  . P . . . P .
1  . . . . . . .
   A B C D E F G
```

**2. Crossroads of the Vale**: Plains vs Woodland. Two diagonal bands; cavalry wants the open lanes, archers hold the woods.
```
7  W W . . . P P
6  W . . P . . P
5  . . P P W . .
4  P . W . W . P
3  . . W P P . .
2  P . . P . . W
1  P P . . . W W
   A B C D E F G
```

**3. The Sundered Keep**: Stronghold. Corner towers with walls, a ruined keep in the middle, one wall square in front of each Leader that splits the approach.
```
7  S S . . . S S
6  S # . . . # S
5  . . . # . . .
4  B . S S S . B
3  . . . # . . .
2  S # . . . # S
1  S S . . . S S
   A B C D E F G
```

**4. Saltmarsh**: Tidelands with Highland islands. Mire on the flanks punishes big knights that go wide.
```
7  T T . . . . .
6  T . . . . H .
5  ~ . T T . . .
4  . H . ~ . H .
3  . . . T T . ~
2  . H . . . . T
1  . . . . . T T
   A B C D E F G
```

**5. Gravemoor Pass**: Gravemoor vs Highlands. Wall lines make three lanes; the middle one runs through a Mire square that only Wraiths can hold. Winged knights shine here.
```
7  H . . . . . G
6  H # . . . # G
5  . # G . H # .
4  . . . ~ . . .
3  . # H . G # .
2  G # . . . # H
1  G . . . . . H
   A B C D E F G
```

**6. Badlands Ridge**: Badlands. A diamond ridge through the centre with Highland lookouts on the flanks.
```
7  B . . . . . B
6  . B . H . B .
5  . . B . B . .
4  H . . B . . H
3  . . B . B . .
2  . B . H . B .
1  B . . . . . B
   A B C D E F G
```

**7. The Four Banners**: every domain once or twice; the default random map for Skirmish and quick matches.
```
7  P . W . H . T
6  . . . S . . .
5  B . . . . . G
4  W . T ~ T . W
3  G . . . . . B
2  . . . S . . .
1  T . H . W . P
   A B C D E F G
```

**8. The Lists**: a jousting ground. Two Plains lanes between wall posts; built for cavalry duels and Pike counters.
```
7  S S . . . S S
6  . . . . . . .
5  # P P P P P #
4  # . . . . . #
3  # P P P P P #
2  . . . . . . .
1  S S . . . S S
   A B C D E F G
```

### Choosing a map
- **Skirmish:** pick one, or Random (from the pool, or generated).
- **Online lobby:** the host picks a map, "Random from pool", or "Generated: both domains". Quick match picks at random from the pool.
- **Generated maps:** `genMap(seed, domains, opts)` paints half the board with seeded blobs of the chosen domains, adds 0–6 Ramparts and 0–3 Mire squares, mirrors it, and throws away any map that fails the checks above. The seed is shown so a good map can be shared or saved.
- **Map editor:** in the dev panel first, then an in-game Custom Map screen. DOTR unlocked field editing after the campaign.
- **Data:** `MAPS` in `data.js`, one string per row, top row first:
  ```js
  MAPS.vale = { name: 'Crossroads of the Vale', tags: ['standard'],
    rows: ['WW...PP', 'W..P..P', '..PPW..', 'P.W.W.P', '..WPP..', 'P..P..W', 'PP...WW'] };
  ```
- **Balance per map:** `MAP=vale node tools/duel-sim.js 500` reports the first-player win rate (target 50 ±4%) and each domain's win rate on that map. A map that swings a domain over 60% gets reworked or tagged as a themed map (kept out of quick match).

---

## 5. Rulings

The exact answers for edge cases, written so the rules engine, the AI, the encyclopedia and online play all agree. Each ruling lives in `data.js` as `RULINGS` (`id`, question, answer). Each one has a test of the same id in `tools/tests/`, and the encyclopedia and the How to play book show them. A new ruling needs its test. When a test fails, either the code or the ruling is wrong, and you decide which.

### Turn and actions
- **R1 Turn start order:** Shackle counters tick down → refill hand to 5 → gain Command → start-of-turn effects (in board order, see R30).
- **R2 Who goes first:** decided at random. The first player gets no Command gain on turn 1 (starts on 4). The second player starts on 5 (`BAL.secondCommand`), and the sim checks this keeps the first-player win rate at 50 ±3%.
- **R3 One action per card per turn:** a knight, Snare or set Edict on the board can do one thing a turn: move (an Engage is a move), unveil, or change stance.
- **R4 The Leader** may **muster once and move once** each turn, in either order. The Muster ring is wherever the Leader stands at the moment of mustering.
- **R5 Acting the turn it's played:** a card played from the hand (a mustered knight, a set Snare or Edict) can take its one action the same turn. A knight with **Charge** moves one extra square on the turn it's mustered (still capped), only if it's revealed or unveils as it moves. *(Changed after the first play, WP4: there was muster weariness, and Charge lifted it.)*
- **R6 Unveiling:** unveiling by choice is the card's action, on its own or where a veiled knight stops after a move (move and unveil are one action). Moving and unveiling, a knight moves as if it were revealed: the home-terrain bonus counts from the square it starts on. Being engaged, Scout's Eye or an effect unveils it for free and doesn't use its action.

### Movement
- **R7 Paths:** movement goes one square at a time, orthogonally. There is no diagonal movement. A card can't pass through any other card, friend or foe. Winged knights fly over cards and Ramparts but must end on a square they could stand on.
- **R8 Engaging mid-move:** moving into an enemy ends the move and starts the clash. A Mounted knight may move 1 and then engage with its second step.
- **R9 Your own cards:** a knight can't end on a friendly card. Only the Leader can step onto its own card, which sends that card to the Barrow (as in DOTR), and the game asks first.
- **R10 Moving onto an enemy veiled Snare or Edict:** the card is erased, unless it's a Snare whose trigger is "when stepped on" or "when engaged", which springs first.
- **R11 Mire:** checked when a non-Wraith knight ends a step there with Might 15 or more (after modifiers). Winged knights only sink if they end on it. Leaders can't enter the Mire, and nothing is mustered onto it.
- **R12 Rampart:** nothing can be mustered on, moved onto or end on a Rampart. A Siege knight can use its action next to a Rampart to breach it (it becomes Open Field).

### Clash
- **R13 Order of modifiers:** printed stat → Arms → terrain → triangle and traits → Oaths → card effects. "Set to N" effects apply last. Nothing goes below 0.
- **R14 Terrain in a clash:** each side uses the square it stands on, and the attacker uses the square it engaged from.
- **R15 Unveil effects come first:** when a veiled card is engaged, its "on unveil" effect resolves before the clash. The clash still happens unless that effect destroys, moves or Shackles the attacker. A Shackled attacker is pushed back, and its action is spent.
- **R16 After the clash:** a winning attacker moves into the defender's square, unless that square is a Rampart or Mire it couldn't enter. Then it stays where it was (DOTR's Labyrinth rule).
- **R17 Engaging a Leader:** the attacker deals its Might as damage and stays on its own square. Leaders are never destroyed except at 0 Resolve.
- **R18 Ties:** in an Advance vs Advance tie, both fall with no damage. In a Counter-stance tie, nobody falls and the attacker goes back to where it came from (its action is spent).
- **R19 Counter stance with a veiled attacker:** clash results never depend on stance being known. They use the final values after both unveil.

### Hidden information
- **R20 What the opponent sees:** all veiled cards look the same: a knight, a Snare or a set Edict, in any stance. **A veiled knight's stance is hidden**, so blind attacks into Counter stance are a real risk. Revealed cards show their stance.
- **R21 Always public:** the size of each hand, deck counts, the Barrow, Resolve, Command, and which squares are occupied.
- **R22 Inspecting:** you may inspect your own veiled cards at any time. Online, the opponent's game never receives your veiled identities, hand or deck order, only commitments, until a card is revealed. Every reveal is checked against its commitment ("Online design" under "Architecture").

### Snares, Edicts and Arms
- **R23 Snares** only spring on the opponent's turn unless the card says otherwise. Each springs at most once and then goes to the Barrow (or stays, if it says "lasting").
- **R24 Edicts** are cast from hand in your own turn. They are not instant responses on the opponent's turn: reacting on their turn is what Snares are for, which keeps online play simple with no priority passing. An Edict can also be set veiled on the board as a bluff and cast later by unveiling it, which uses its action.
- **R25 Field caps:** 5 knights and 5 Snares or set Edicts. You can't muster or set past the cap. Casting an Edict from hand doesn't use a slot.
- **R26 Arms:** one per knight. A new one sends the old one to the Barrow. Arms go to the Barrow with their knight.
- **R27 Shackled:** the card can't move, engage, change stance or unveil, but it can be engaged. "Shackled 1 turn" lasts until the end of its owner's next turn.

### Oaths and Leaders
- **R28 Oaths are active from turn 1.** "Enters range" triggers when an enemy card ends a step inside Banner range, or when the Leader's move brings it into range.
- **R29 Smite and Chains** never affect Legendaries, and Smite only destroys cards whose Might after modifiers is at or below its limit.
- **R30 Simultaneous effects:** the player whose turn it isn't resolves first, then the player whose turn it is. Each side resolves in reading order from its own back row (left to right, back to front). It's fixed and dull, so replays and online play always match.

### Winning, losing and leaving
- **R31 Checkmate:** at the end of a turn, if a Leader has no square it could move to and no square it could muster into (every neighbour is an enemy card, a Rampart, a Mire, or off the board), its owner is **in check**. If that's still true at the end of their next turn, they lose. Friendly cards don't count as blockers, because the Leader can step onto them (R9).
- **R32 Deck-out:** if you must refill and your deck is empty, you play on with what you hold. You lose at the start of a turn when your deck and hand are both empty (`BAL.deckOut`).
- **R33 Both at 0 Resolve at once:** a draw.
- **R34 Turn limit** (`BAL.turnLimit`): the higher Resolve wins, then the higher total DC of knights on the board, then a draw.
- **R35 Online timing:** a turn timer (a lobby setting). Running out ends your turn. Three timeouts in a row is a forfeit. A disconnect pauses the match for the reconnect window (section 8), then it's a forfeit. Conceding is always allowed.

### Decks
- **R36 Deck legality:** exactly N cards (the match's 45–60), at most 3 copies (1 of a Legendary), and the deck's DC plus the Leader's **Leader Cost** within the cap. The Leader card may also appear in the deck, and the Leader counts as one of its copies.

---

## 6. Card set: 300 for the prototype

| Kind | Count | Notes |
|---|---|---|
| Knights | ~210 | 30 per domain × 7. Per domain: ~6 Sword, 5 Bow, 4 Wing, ~5 Lore (mixed Faith/Shadow/Arcane by domain flavour: Gravemoor leans Shadow, Stronghold leans Faith), the rest traits-led (Mounted, Heavy, Pike, Siege). A cost curve of Command 1–12 per domain; 2–3 Legendaries each. |
| Snares | ~35 | Pitfall, Caltrops, Ambush Party (musters a veiled knight), Murder Holes (counter-damage), Net (Shackle), Greek Fire, False Retreat (push), Spiked Barricade… |
| Edicts | ~40 | Rally Cry, Forced March, Smite, Volley, Raise Dead (from the Barrow), Truce (no Engage for 1 turn), Decrees ×7 (turn squares into a domain), Siege Works (make or break Rampart)… |
| Arms | ~15 | Lance, Tower Shield, Longbow, Warhorse (grants Mounted), Griffin Saddle (grants Winged), Relic, Banner of the House… |

Data lives in `js/cards.js` as compact rows, like Spillover's `data.js` tables:

```js
// id, name, kind, domain, cls, traits, cmd, might, ctr, oaths, abilities, dc override, leader cost override
K('sw_plains_cavalier', 'Cavalier of the Vale', 'plains', 'sword', ['mounted'], 5, 18, 12, ['rally:plains'], [])
```

**Authoring:** a generator (`tools/cards-gen.mjs`) drafts stat lines from a per-domain curve and an ability pool, and writes `cards.draft.json` for review (names, flavour text and effect choice by hand or an LLM pass). Only rows marked `ok` go into `js/cards.js`, like Spillover's `recipes.json` → `art.js`. Abilities are a small vocabulary of effect verbs (`on: 'unveil' | 'engage' | 'muster' | 'fall' | 'turnStart'`, `do: 'buff' | 'shackle' | 'push' | 'draw' | 'destroy' | 'raise' | 'terrain' | 'unveil'`, `target`, `n`) so the rules engine, the AI and the encyclopedia all read the same data and 300 cards don't mean 300 hand-coded functions.

**Card art:** painted figures in a **medieval tapestry** style (woven linen, wool dye colours, bold dark outlines, flat 2D), sliced from the Gemini character sheets in `CharacterSheets/`. These replace the procedural SVG portraits first planned here. It's AI art: **declare it on Steam**. Card frames per domain, class glyph in the corner, Command pips, Might/Counter at the bottom.

#### From sheets to cards (WP7)

**What's in `CharacterSheets/`** (git-ignored, about 200 MB, so keep a backup)**:** 61 sheets, `characterSheet_1.jpeg` … `characterSheet_61.jpeg`, each 2688×1512 with a 4×2 grid of 8 figures on plain parchment (`#E9E2D0`): 488 figures for about 300 cards. Cells are numbered 1–8, left to right, top row first. Sheets 1–10 were prompted by domain and theme (Plains, Woodland, Highlands, Tidelands, Badlands, Stronghold, Gravemoor, Arms and mounts, Snares and Edicts, Legendaries); the rest are mixed.

**The tool: `tools/art-slice.mjs`**, reusable, so a new sheet is only a new file plus a manifest line. It runs under the Electron already installed in `desktop/` (its canvas does the image work), so the game and tools gain no new dependency.
- **Cut:** start from the grid cell, then find the figure itself by its difference from the background, so a spear or wing that crosses a cell line isn't cropped. Warns on a figure that touches its neighbour or the sheet edge.
- **Normalise:** the same output size, baseline (feet) and margin for every card, background matched to one parchment colour. An option cuts the background to transparency for figures that sit on a domain frame or the board.
- **Catalogue:** `art/catalogue.json`, one row per figure (`sheet-cell`): what it shows, domain, class, traits, kind it suits (knight, Snare, Edict, Arms, Leader), a quality mark and a reject reason.
- **Assignment:** `art/cards.json` maps card id → `sheet-cell`; the tool writes `art/cards/<cardId>.webp`. Only assigned figures are built and shipped; the sheets themselves never are.
- **Review page:** `tools/art.html` shows the whole catalogue (filter by domain, class, trait, unused) and every card with its figure, so a pick can be swapped by hand.

**Choosing the figures.** Claude looks through every sheet, fills the catalogue and picks the best figure for each card. Reject: real-world religious symbols (some sheets show crosses, a bishop and monks), anachronisms, broken anatomy or weapons, and near-duplicates (several themes repeat across sheets: keep the better one). No figure is used on two cards.

**Order with WP6:** the catalogue is made *first*, so WP6 names and describes each card to fit a figure that exists (a rider card gets a rider).

**Asking for more figures.** Where the catalogue can't cover a slot (Winged knights are the likely shortage: 4 per domain, 28 in all, are planned and few sheets have flyers), Claude writes a ready-to-paste prompt, adapted from `tools/art-prompt.md`, naming each figure wanted. The user generates it in Gemini with the cached style `@medieval_tapestry_weave`, adds the files to `CharacterSheets/` under the next numbers, and the tool picks them up.

---

## 7. Modes

| Mode | What |
|---|---|
| **Skirmish vs AI** | Pick your Leader and deck, the AI's leader/deck (or random), difficulty, map, deck size and DC cap. **The AI's deck DC is always ≥ yours** (DOTR's campaign rule), and its deck size equals the match's. |
| **Hotseat** | Two players, one screen; hides the hand between turns. Free once the rules engine exists, and useful for testing. |
| **Online: direct connect and community servers** | Join a friend by IP address, or a lobby server that players run themselves (the game ships with no default server; we host nothing). Lobby list, create lobby (name, password, **deck size 45–60, max DC**, turn timer, map), rematch. The online mode for the non-Steam builds. |
| **Online: LAN** | The desktop build can host: it listens and announces itself on the LAN (UDP broadcast); others see it in "Local games" or type the IP. The web build can join but not host (browsers can't listen). |
| **Online: Steam** | The main online mode: Steam lobbies, quick match and friend invites, with play P2P over **Steam Datagram Relay** (Valve's relay network: no IPs exposed, no port forwarding, nothing for us to run or pay for). Same protocol and fair-play checks as every other mode. **Built last** (WP17); a stub until then. |
| Later | A campaign (a War of the Roses-style map of rival lords with escalating DC), the Gauntlet (AI ladder), daily challenge decks, puzzles ("win this turn"). |

**Confirmed: the rule is about deck cost.** The AI's deck DC is never below the player's: `buildAiDeck` aims for the player's DC to +10%, and a hand-written AI deck below the player's DC gets topped up with stronger cards. Deck *size* is always the match's N for both sides.

---

## 8. Architecture

Same stack and conventions as Spillover: plain `<script>` files with shared globals, no build step, no dependencies in the game, Node only for tools. The big difference: **the rules engine is pure and separate from the UI**, because the server, the AI, the sim, replays and the trailer all have to run it without a screen.

```
index.html
js/
  dev.js        Dev panel (inert unless SPILLOVER_DEV-style flag), stripped from player builds
  version.js    VERSION, rewritten by every build
  data.js       BAL (every knob), DOMAINS, TERRAIN, CLASSES, TRIANGLE, TRAITS, OATHS, MAPS, AI_DECKS
  cards.js      CARDS (generated from tools/cards-gen.mjs reviewed output)
  rules.js      Rules: pure engine. newMatch(cfg, seed), legal(state, p), apply(state, action) → {state, events},
                view(state, p) (redacted: hides hands, deck order, veiled cards). Seeded RNG. No DOM, no timers.
  ai.js         AI: plays from view(state, p) only (no peeking), difficulty tiers, AI deck builder
  net.js        Net: transport-agnostic client (adapters: local, ws, steam)
  icons.js      Drawn SVG: class glyphs, domain crests, traits, heraldry, card frames' ornaments
  save.js       Save/Store (meta, decks, settings), same Store/backup scheme as Spillover
  scores.js, audio.js   Procedural SFX + public-domain early music as text scores
  fx.js         Particles, floaters, clash callouts, shake
  board.js      Canvas board: terrain tiles, cards, move/engage previews, clash animation; plays rules events
  ui.js         Screens: title, deck builder, leader pick, lobby, match HUD, Barrow viewer, books (codex, how to play)
  coach.js      First-match tutorial (shown, not told)
  pad.js        Mouse / keyboard / gamepad (reuse Spillover's focus navigation pattern)
  main.js
server/
  server.mjs    Community lobby list + relay (ws), for players to host themselves. We don't run one. Never sees hidden cards.
tools/
  build.mjs, demo-strip.mjs, fetch-fonts.mjs, store-art.mjs   (Spillover pattern)
  build-server.mjs   Node SEA → dist/server/RivalsOfIron-Server.exe (+ a Dockerfile, so the server also runs on a Linux host)
  duel-sim.js        Headless AI vs AI (section 10)
  cards-gen.mjs      Card drafting / validation / DC check
  art-slice.mjs      Cuts card art out of the character sheets (section 6, "From sheets to cards")
  gdd/               Encyclopedia
  trailer/           Trailer director + shorts + rec.js / OBS helper
  tests/             node --test: rules engine unit tests and replay regression tests
desktop/  fonts/  icons/  art/ (card art, catalogue)   CharacterSheets/ (source sheets, never shipped)
```

**The engine contract** (everything hangs off this):
- `state` is plain JSON: board, hands, decks, Barrow, Resolve, Command, turn, rng state. Serialisable, so saves, replays and network sync are trivial.
- `apply` is deterministic given `state` + `action`, and returns `events` (`move`, `unveil`, `clash`, `fall`, `damage`, `spring`…) that `board.js` animates. The UI never changes the state itself.
- `view(state, p)` is the only thing a client or an AI ever sees.
- **Replays** = seed + config + action list. Used by the trailer, bug reports (the dev panel exports one), and regression tests (a replay must reach the same final state hash).

### Online design: no running costs

**The rule:** once the game is released, it costs nothing to run. We host no servers, no accounts, no databases and no paid services. Online play is **peer to peer**, and the two players' games enforce fair play between them. Nothing has to be trusted, and nothing has to be paid for.

**How players connect**
- **Steam (the main online mode, built last in WP17):**
  - **Lobbies:** Steam lobbies (`ISteamMatchmaking`). Match settings (deck size, DC cap, turn timer, map) live in the lobby data, so the lobby browser and quick match filter on them. Friends invite through the Steam overlay.
  - **Traffic:** sent P2P with `ISteamNetworkingMessages` over **Steam Datagram Relay (SDR)**. It goes through Valve's relay network, so players' IP addresses are never revealed, NAT and firewalls don't block matches, and nobody has to forward ports.
  - **Cost:** Valve runs the lobbies and relays. The Steamworks docs list no fee for using them (confirm in the partner terms when you get access). SDR only works for games distributed on Steam.
  - **Not used:** Steam's hosted dedicated servers and its game coordinator SDK. A two-player card game doesn't need them.
- **LAN (free):** one player's game listens and announces itself on the local network; the other picks it from "Local games".
- **Direct connect (free):** host and join by IP address and port. The host may need to forward a port. This is the online option for the non-Steam builds (itch.io, direct download).
- **Community servers (free to us):** the server exe stays, but only as a **lobby list and relay** that players or communities run themselves. The game ships with **no default server address**; players add servers they know.

**Fair play with no trusted server (commit and reveal)**
- **Lockstep:** both games run the same rules engine and apply the same actions. Each player's hidden information (hand, deck order, veiled cards) stays **only on their own machine**.
- **Shuffling:**
  1. Each player shuffles their deck with a private secret and sends a hash of the result (a *commitment*).
  2. Both then exchange random values, and the final deck order is the private shuffle shuffled again by the shared value.
  3. Neither player can stack their deck, and neither learns anything about the other's.
- **Hidden cards:** to the opponent, every card in hand and every veiled card on the board is just a commitment (a hash of the card id plus a random salt). When a card is revealed (unveiled, in a clash, a Snare springing, an Edict cast), its owner sends the id and salt, and the opponent's game checks them against the commitment and the deck commitment.
- **Questions only the owner can answer** (does this veiled card spring when stepped on?) are answered by the owner's game, with the proof attached.
- **End of match:**
  - Both games reveal their full decks and salts.
  - Each replays the whole match from the action log and checks every move, the deck size, the DC cap and the copy limits.
  - Any mismatch marks the match as invalid on both sides.
- **Desync check:** both games hash the game state at the end of every turn and compare. The engine is deterministic (shared seed, the fixed order in R30), so a mismatch means a bug or tampering, and the match stops with a report.
- **What's left:**
  - Reading your own memory only shows your own cards, so there's nothing to gain.
  - Quitting to dodge a loss counts as a forfeit after the reconnect window.
  - There is no ranked ladder at launch. If one is added, it uses Steam Leaderboards, which Valve hosts for free.

**Shared details**
- **Versions:** both games must have the same **data hash** (`cards.js` + `data.js`), checked on connect, so a version mismatch gets a clear "update your game" message.
- **Reconnect:** both peers keep the action log. A dropped player has `BAL.reconnectSecs` (90) to come back, and rejoins by replaying the log. The turn timer pauses while they're away.
- **The community server exe:** `server.mjs` built into a single exe with Node's Single Executable Applications (no install), plus a Dockerfile for Linux hosts. Settings by flags or `server.json`: port, name, max lobbies, message of the day, optional password, allowed deck sizes and DC range. It lists lobbies and relays messages; it never sees hidden cards and doesn't need to be trusted.
- **Transport adapters** in `net.js`, all carrying the same protocol:
  - `local`: in-process, used by offline play against the AI, so there's one code path.
  - `lan`
  - `direct`
  - `relay`: a community server.
  - `steam`: SDR. A stub with the same interface until WP17.

### Performance and optimization (a priority in every task)

Speed is a feature here, not a clean-up pass at the end. Every work package has to meet the budgets below. The bench and the perf replay run with the tests, and a package isn't done if it makes either worse.

**Reference machines** (what "fast enough" means):
- A low-end Windows laptop: 4 cores, 8 GB RAM, integrated graphics (Intel UHD class).
- The Steam Deck running the Windows build through Proton.

**Budgets**

| Area | Budget |
|---|---|
| Frame | 60 fps on both reference machines, with p95 frame time under 16.7 ms during the busiest moments (a clash with full juice). Aim for under 8 ms of main-thread work per frame to leave headroom. |
| Idle | With nothing animating, the game stops drawing (no animation loop running), so CPU use is near zero on menus and while waiting for the opponent. Ambient effects are cheap and capped. |
| Start-up | Title screen in under 2 s from launch. A match ready to play in under 0.5 s. |
| Memory | Under 300 MB for the whole Electron process during a match, with no growth across 10 matches in a row. |
| Rules engine | `legal()` and `apply()` well under a millisecond. The sim runs at least 100 full random games per second on one core. |
| AI | Runs in a **Web Worker**, so it can never freeze the screen. Time limits per turn: Squire 50 ms, Knight 250 ms, Warlord 1 s (the search stops at the limit and plays its best move so far). |
| Network | Messages under 1 KB (actions and state diffs, never the full state except on reconnect). A move shows on the other screen within 100 ms on LAN. A community server relays hundreds of matches per process. |
| Size | Game files (everything but Electron itself) under 25 MB, card art included (WebP, about 512 px tall, 40 KB or less each): subset fonts, compressed images, no unused code. |

**How it's built to be fast**
- **Rules:** a compact board (typed arrays, small integer ids), no allocation in hot loops, and a fast state copy for AI search instead of a deep clone.
- **Board:** layered canvases. The terrain layer is drawn once per match; the cards, highlights and effects layers redraw only when they change, and only the parts that changed.
- **Card faces:** the figure and its frame are rendered once per card and size into cached bitmaps, never redrawn every frame. Art loads once, before the match starts.
- **Animation:** only `transform` and `opacity` in CSS. No layout reads inside animation loops, no CSS filters or blur on moving things, `zoom` rather than `transform: scale` for crisp text (Spillover lessons). Particles come from a pool with a cap, and audio voices have a cap (Spillover's voice limit).
- **DOM:** the hand and HUD reuse their elements instead of rebuilding them.
- **Electron:** one window, no Node in the page, and pausing when the window loses focus (Spillover's auto-pause).

**Performance tools**
- **`tools/bench.mjs`:** times the rules engine, AI turns, board build and card rendering. It compares against `tools/bench-baseline.json` and fails if anything is more than 15% slower. Updating the baseline is a deliberate step, noted in the commit.
- **Perf replay:** plays a long recorded match at full animation speed in the real Electron build and reports frame times (p50 / p95 / p99), long frames and memory. It fails over budget.
- **Dev panel perf overlay:** fps, a frame-time graph, the longest recent frame, the particle count, canvas redraws and memory use.
- **Profiling pass:** every package that adds visuals ends with a Chrome DevTools performance profile of its busiest moment, with the result noted in `CLAUDE.md`.

**Where each package spends its performance effort**
- **WP1–3** set the engine's speed.
- **WP4** builds the layered board, the idle-stop loop and the perf overlay.
- **WP7** caches card bitmaps.
- **WP9** puts the AI in a Worker with its time limits.
- **WP10** keeps messages small and tests server load.
- **WP11** keeps the full juice inside the frame budget on the Steam Deck.
- **WP16** runs the perf replay on both reference machines through the release build.

---

## 9. AI

- Plays only from `view(state, p)`, so it doesn't cheat on hidden cards. Higher difficulties may get a small read of probable veiled cards (inferred from what's been seen), not the real ones.
- **Turn planning:** enumerate legal actions per unit, score each with a heuristic (material by DC, Resolve swing, threat to and safety of both Leaders, checkmate distance, terrain and triangle edges, Counter-stance risk for blind engages), and run a beam search over the order of the turn's actions (the order matters: musters before moves, unveil before engage). Hard adds 1-ply opponent replies.
- **Runs in a Web Worker** with a time limit per turn (Squire 50 ms, Knight 250 ms, Warlord 1 s), so thinking never freezes the screen ("Performance and optimization").
- **Difficulties:** Squire (random among the good moves, makes mistakes), Knight (greedy beam), Warlord (beam + reply search + bluffing with veiled Counter-stance knights), plus an optional **Destiny Draw** handicap for Squire.
- **AI decks:** themed by domain and class, built by `buildAiDeck(theme, size, dcMin, dcMax)` so it hits the exact size and a DC between the player's and +10%. Hand-written showcase decks for named rival lords (campaign later).

---

## 10. Simulation and balance

`tools/duel-sim.js` runs the real rules + AI headless in Node, like Spillover's balance sim:

```
node tools/duel-sim.js 1000                      # random decks/leaders, Knight AI vs Knight AI
P1=plains P2=gravemoor node tools/duel-sim.js 500 # domain matchup
SIZE=60 CAP=1800 node tools/duel-sim.js 500      # deck size and DC cap
RESOLVE=40,60,80,100 node tools/duel-sim.js 500  # sweep starting Resolve, one report per value
SCALE=10 node tools/duel-sim.js 500             # every stat and stat knob ×10 (check a bigger scale plays the same)
CARD=sw_plains_cavalier node tools/duel-sim.js 2000   # one card's impact
TUNE="BAL.triangle=4; BAL.counterDamage=0" QUIET=1 node tools/duel-sim.js 1000
AI1=warlord AI2=knight node tools/duel-sim.js 300  # difficulty gap check
REPLAY=bad-game.json node tools/duel-sim.js      # replay one game with a log
```

Reports: first-player win rate (target 50 ±3%), average turns and timeouts, win rate per Leader, domain, class and matchup grid, and per card: win rate when drawn and when played vs its DC. It flags **outliers** (cards whose impact suggests a DC 5+ off). Also: deck-out and checkmate frequency, how often Counter stance wins its clash, triangle hit rate. Run it in parallel processes and merge (Spillover's `CAREER_OUT` / `CAREER_MERGE` pattern).

Targets to start with: no domain over 55% across all matchups; no Leader over 58% in mirror-DC games; the Warlord AI beats the Knight AI ~70%; median game 20–30 turns at deck size 50.

---

## 11. Tooling carried over from Spillover

| Tool | Here |
|---|---|
| **Build** (`build.cmd` / `tools/build.mjs`) | Spillover's outputs minus Android: `dist/web` + zip (desktop browsers, itch.io), single-file HTML, Electron (`RivalsOfIron.exe` portable + zip; Windows only, with Linux and Steam Deck through Proton, and no Mac build), demo edition, dev single file. **New:** `dist/server/` (server exe for Windows, `server.json` sample, Dockerfile for Linux hosts). Version in `js/version.js`, bumped per build. |
| **Dev panel** | `` ` `` key: reveal all, give any card to hand, set Resolve/Command, paint terrain, spawn a knight on any square, skip turn, swap control of the AI's side, show the AI's scored candidates, export/import a replay, force a draw, toggles (no fog, infinite Command). Separate `*-dev.*` saves; stripped from player builds and the build fails if it leaks. |
| **Encyclopedia** (`tools/gdd/`) | Built from the game's own tables: rules, glossary, the clash and DC formulas with a **clash calculator** (pick two cards, terrain, stance, Arms → result), triangle and terrain charts, every card searchable and filterable (domain, class, cost, DC), Oaths, maps, BAL with comments, AI decks, the music. Never shipped. |
| **Trailer director** (`tools/trailer/`) | Loads `index.html` with a prelude (in-memory save, seeded RNG) and plays **scripted replays** (seed + action list), so a shot is exactly repeatable. Shots: a cavalry charge across the Plains, a Counter-stance pikeman killing a lance charge, griffins over a Rampart, a necromancer raising from the Barrow, a checkmate. Title cards, the same auto-record (`rec.js`, OBS helper, fix60) and a **Shorts** list for daily posts. **Vertical mode** keeps the desktop layout and frames each moment with a virtual 9:16 camera (below). |
| **Store art** | `tools/store-art.mjs` cutting Steam capsules and icons from one key art. |
| **Music** | Spillover's score format and synth voices, with public-domain **early music** fitting the setting: Susato's *Danserye*, Praetorius's *Terpsichore*, Holborne, Dowland, the *Cantigas de Santa Maria*, Machaut, *Greensleeves*, *L'homme armé*, Palestrina for the menus. Voices: lute (pluck), recorder (flute), shawm/crumhorn (reedy), viol (bow), tabor (thump), organ. Battle music swells on a Leader under threat. |
| **Fonts** | Bundled OFL fonts (e.g. a blackletter or Uncial display face for titles + a readable serif for card text). |
| **Docs** | A `CLAUDE.md` in the same shape as Spillover's, kept up to date as the source of truth. |

### Trailer director: vertical shorts from the desktop layout

Spillover's vertical mode lays the game out at phone size (540×960). We have no phone layout, so vertical mode here **keeps the game in its desktop layout and points a virtual camera at it**. A 9:16 window moves over the 16:9 game and frames whatever matters in each moment of the shot.

**Rendering sharp enough to crop**
- The game always runs in a fixed 1920×1080 frame (an iframe, as in Spillover's director), but for vertical takes it is drawn at **2× (3840×2160)**.
- A full-height 9:16 window is then 1215×2160 real pixels, scaled *down* to the 1080×1920 output, so every vertical take is sharp even at the camera's widest. The camera can zoom in to about 1.6× before it starts scaling up, and it never goes past 2×.

**What the camera looks at**
- **Subjects** are the rectangles that matter at each moment, in frame coordinates. They come from three places, highest priority first:
  1. **The shot script**, for explicit framing: `focus: ['D4', 'E4']`, `focus: 'resolve:p2'`, `focus: 'hand'`, or a raw rectangle.
  2. **The rules event stream** (section 8): each event gives its own subjects. A move gives its start and end squares, a clash the two squares and the modifier chips, a Snare its square, a direct hit the attacker, the Leader *and* that player's Resolve bar, a muster the hand card and its square, an Oath the Leader and its Banner range.
  3. **Fallbacks:** the selected card, then the acting Leader, then the middle of the board.
- The board, cards and HUD all report their positions through one function (`Board.rectOf(subject)` / `UI.rectOf(subject)`), so the camera never has to guess where things are.

**How the camera moves**
- It finds the tightest 9:16 window that holds every current subject plus some margin, kept inside the frame and between the widest view (full board height) and the closest (1.6×).
- It moves smoothly with a damped spring, eases in and out, and **looks ahead a beat**: it starts moving toward the next event's subjects before that event plays, so the action never starts off-screen.
- It **holds still during a clash and the hit-stop**, and never cuts mid-animation. Hard cuts only happen between shots or on the script's `cut`.
- It keeps subjects clear of **platform UI** (YouTube Shorts, TikTok, Reels: top caption bar, bottom description, right-side buttons). The safe zones are per platform in `TS.safe` and drawn on the preview.

**When things are too far apart for one window**
Several framing presets cover moments that don't fit one 9:16 crop. A shot can name one, or `frame: 'auto'` picks it:
- `board`: full board height, sliding left and right to follow the action.
- `clash`: tight on the two squares, with the modifier chips and the result stamp.
- `stack`: two crops stacked one above the other, e.g. the clash on top and the Resolve bar losing its chunk below, for when the subjects are far apart. Vertical has room for two.
- `inset`: the main crop plus picture-in-picture copies of HUD parts that matter but sit outside the window (Resolve bars, the Command candles, the card flying in from the hand), placed in the spare space above and below the board.
- `card`: one card full-height, for reveals and Legendary showcases.

**Preview and adjusting**
- The director shows the full desktop frame with the camera's window drawn over it (plus the safe zones), next to a live 9:16 preview of the output. You can see what will be recorded before recording.
- A scrub bar runs the shot. **Keyframes** can override the camera at any moment (drag the window, set zoom, pick a preset), saved with the shot as `camera: [[t, rect], …]`, so a hand-tuned short replays the same every time.

**Recording**
- **Browser recording** (`rec.js`): captures the 2× frame and draws the camera's window onto a 1080×1920 canvas every frame, then records that canvas plus the game's sound. The camera runs from the replay's own clock, so the output is the same each take.
- **OBS recording:** OBS records the full 16:9 frame. The director saves the camera path as JSON next to the take, and the localhost helper (the `fix60` successor) crops it with ffmpeg in post. **So one OBS take gives both the 16:9 and the 9:16 version.**
- **Play all** can output landscape, vertical or both for every ticked shot and short. Each short is defined once, with optional per-format overrides such as captions placed differently.

**Captions and cards in vertical:** title cards, hook lines and the end card get vertical layouts of their own (bigger type, stacked logo), placed inside the safe zones. They are drawn by the director rather than the game, so they're crisp at the output size.


---

## 12. Look, feel and juice

The aim: every action looks and feels good, and the board always shows who won and why. Spillover sets the bar: paper and gilt menus with a dark mode, an `FX` module for particles, callouts and shake, controller rumble through `Input.feedback`, and a sound for every action. We keep that bar and give it a medieval look.

### Art direction: the war table

**The visual language is a medieval tapestry** (think Bayeux and the millefleurs hangings): woven linen texture, spun-wool dye colours, bold dark outlines, flat 2D with no 3D shading, and parchment-cream ground (`#E9E2D0`). Card art, board, frames and effects all follow it.

- **The board is a war tapestry spread on a lord's campaign table**, seen from slightly above. The 7×7 map is woven and stitched, one motif per terrain: wheat sheaves for Plains, flat stylised trees for Woodland, stacked peaks for Highlands, banded waves for Tidelands, cracked ochre for Badlands, masonry for Stronghold, mist and grave mounds for Gravemoor. Squares are divided by stitched seams, the board has a Bayeux-style border band, Ramparts are stitched walls and the Mire is dark water. Candlelight and campaign clutter (quills, a dagger, wax) sit round the edge.
- **Pieces are cards standing in carved wooden stands** (DOTR stood its cards up too), each with a small pennant in its house's colours. Veiled cards show the house card back. Counter stance turns the stand 90° and raises a shield token.
- **The menus stay an illuminated manuscript** (cream vellum, gilt initials, red rubrics), moved toward the tapestry: the same woven parchment ground, woven border bands in place of pen marginalia, and tapestry figures as illustrations. Dark mode is the same page by candlelight. Books for the Codex, How to play and Credits.
- **Heraldry ties it together.** Each player picks a house: a field tincture and a charge (lion, tower, stag, rose…). It shows on pennants, the Leader's banner, the card backs and the victory page. Friend and foe also differ by pennant direction and an outline, never by colour alone.
- **Domain palettes** follow heraldic tinctures, in wool-dye shades: Plains *Or* (gold), Woodland *Vert*, Highlands *Argent* (silver), Tidelands *Azure*, Badlands *Gules* (red), Stronghold stone grey, Gravemoor *Sable* and *Purpure* (black and purple). The figures' own colours don't follow these, so the frame and pennant carry the domain. Each domain also gets a pattern (Spillover's colour-pattern approach) for colour-blind players.
- **Type:** an OFL blackletter or uncial face for titles and callouts only, a readable serif (e.g. Alegreya or EB Garamond) for everything else, and bold old-style figures for stats.

### Cards

- **One frame material per domain:** gilded wheat (Plains), carved oak (Woodland), slate (Highlands), verdigris bronze (Tidelands), rusted iron (Badlands), dressed stone (Stronghold), bone (Gravemoor). Snares are iron-bound, Edicts are sealed scrolls, Arms hang on an armoury rack.
- **Readable at a glance on the board:** name, figure, class glyph (top left, in a small shield), Command as candle pips, **Might** in a sword seal (bottom left) and **Counter** in a shield seal (bottom right). Ability text lives in the inspect view and the tooltip. At board size the figure must still read, so the tool keeps a consistent margin and a board-size crop can be set per card.
- **Changed stats are coloured** (green up, red down), and hovering one shows the breakdown: `18 + 5 Plains + 3 Sword over Bow = 26`.
- **Legendaries** get a slow gilt shimmer and an animated border.

### Reading the board

- Selecting a knight lights its move squares, with a small up arrow on squares of its home terrain.
- **Engage preview:** hovering an enemy draws an arrow and a result chip: "Wins, they lose 6", "Loses, you lose 4", or "Veiled: unknown". A revealed defender in Counter stance shows the risk in red.
- **Triangle hint:** an icon on the target shows advantage, disadvantage or neutral.
- **Threat overlay** (hold a key or button): every square the enemy can reach next turn, and squares that would trap your Leader.
- The Muster ring glows when you have enough Command; the Banner range shows as a faint heraldic border.

### Motion rules

- Every rules event animates in order, played from the `events` list that `Rules.apply` returns. The UI never guesses what happened.
- **Speed setting:** 1×, 2× or instant. AI turns default to 2×, and holding a button fast-forwards. A click during an animation speeds it up and is not dropped.
- **Short and snappy:** most motions take 150–400 ms, with a wind-up, the action and a follow-through. Only the big moments pause.
- **Hit-stop:** a freeze of 60–140 ms on impact, scaled by damage. Shake is also scaled by damage, never on small things.
- **Readability over spectacle:** the loser always leaves clearly and the damage number always lands on the right Resolve bar.

### Juice by moment

| Moment | Look | Sound and feel |
|---|---|---|
| Hover / pick a card | Lifts and tilts toward the pointer, shadow grows | Paper rustle |
| **Muster** | Flies from hand, slams into its stand, dust puff in the terrain's colour, pennant unfurls. Command candles snuff out one per point spent | Thud and cloth snap; light rumble |
| Move | Hops square to square. Mounted gallops, leaving hoof prints. Winged arcs with a shadow below. Footprints fade | Steps, hoofbeats, wing beats |
| Arrive on home terrain | Glow, "+5" flicks up, terrain particles (leaves, snow, spray, dust, wisps) | Bright chime in the domain's voice |
| **Unveil** | Card flips and a wax seal cracks | Seal crack; shield clang if it was in Counter stance |
| Stance change | Stand turns 90°, shield rises | Leather and steel |
| **Engage → Clash** | Attacker winds back and dashes. A short close-up: both cards face off large, and the modifiers fly in as chips ("+5 Plains", "+3 Sword over Bow") while the numbers tally. Impact flash, hit-stop, shake. The winner's number stamps; the loser shatters (Steel), burns (Arcane), crumbles (Shadow) or fades in light (Faith) and slides to the Barrow, whose count ticks up | Clash per class pair; drum hit; rumble scaled by damage |
| **Counter kill** (the signature moment) | Defender's shield flares, a "Countered!" callout, the attacker recoils and breaks. Bigger than a normal win | Shield ring and crack; music stinger |
| Triangle advantage | The triangle icon spins and lights the winning side | Small rising tick |
| **Direct hit on a Leader** | Banner tears. The Resolve bar loses a chunk, with a pale ghost bar draining after it (fighting-game style). Heavy shake. Below 25% Resolve the edge of the screen pulses red | Low drum and horn; strong rumble |
| Snare springs | Board-level reveal and its own animation (jaws, net, arrow volley, fire) | Iron clank or whoosh |
| Edict | Scroll unrolls, a seal stamps, the effect spreads. Decrees repaint terrain in an ink-wash sweep | Quill scratch, seal thud |
| Arms | Item flies onto the knight, the stat ticks up | Armour clink |
| Oath triggers | The Leader's banner flares, an aura pulses over Banner range, the Oath's name appears in calligraphy | Choir swell (short) |
| Leader nearly trapped | With 2 or fewer free squares, the board edge darkens and a heartbeat sounds; "Check" callout | Heartbeat; music thins |
| Turn change | A banner sweeps across with the house arms: "Your turn" / "Their turn" | Fanfare (short) |
| **Victory** | The enemy banner falls, gilt petals, an illuminated victory page with the match stats | Full cadence from the piece playing |
| Defeat | Ink spreads over the board, your banner falls | Low drone fading out |

Music reacts too: the battle piece adds layers as Resolve drops or a Leader is threatened, and stingers play on Counter kills and checkmate (Spillover's `Music.duck` and crossfades).

### Feel of the controls

- Drag-and-drop or click-click, both everywhere. The pad cursor works the same way (Spillover's `pad.js` pattern).
- Highlights react on pointer-down, before the animation, so the game never feels slow.
- **Undo** within your turn for any move that hasn't revealed anything or drawn a card. Once a card unveils, a Snare springs or a clash happens, the undo history clears.
- "End turn" asks first if knights could still act (a setting, on by default).
- Keyboard shortcuts for everything (end turn, cycle knights, threat overlay, inspect); right-click or a pad button inspects. Controller rumble goes through `Input.feedback`, and the pad layout is built to pass Steam Deck verification.

### Options and accessibility

Animation speed, clash close-ups on / short / off, screen shake off, reduced motion (respects the OS setting: fades instead of flights, no shake), domain patterns, larger card text, high-contrast friend/foe outlines, and separate volumes per sound group (Spillover's `SFX.GROUPS`).

### Performance

Every effect here has to fit the frame budget in "Performance and optimization" (under "Architecture"): 60 fps on a low-end laptop and on the Steam Deck through Proton. The board and particles draw on layered canvases; hand and HUD are DOM. Particles have a cap (and a lower one as a setting).

### Juice tools

- **`tools/fx.html`:** a gallery that plays every moment above on a loop, with sliders for timing, hit-stop and shake. It's where you tune juice, like Spillover's `shade.html` and `icons.html`.
- **Dev panel:** slow motion (0.25×), replay the last clash, trigger any event's animation on the board, and switch each effect off to compare.
- The trailer director plays the same animations from scripted replays, so juice tuned here shows up in the trailer as-is.

---

## 13. Milestones

| # | Milestone | Done when |
|---|---|---|
| 0 | **Repo setup** | `git init`, folder layout, `CLAUDE.md`, `version.js`, fonts, dev.js gating, `build.mjs --web` producing the web app and single file. Copy-adapt Spillover's build, desktop and store-art scripts, leaving out Android (copied *from*, never written *into* Spillover). |
| 1 | **Rules engine + tests** | `rules.js` with the full turn, mustering, movement, Clash/Counter, triangle, terrain, Oaths, Snares/Edicts/Arms, win conditions; ~30 test cards; `node --test` suite; random-vs-random sim finishes 10,000 games without errors. |
| 2 | **Playable offline** | Board, HUD, hand, muster ring, move/engage previews with predicted results, the event-driven animation queue with basic moves and clashes (section 12), Barrow viewer; mouse, keyboard and pad; hotseat and vs a greedy AI. |
| 3 | **300 cards** | Generator + review pass + `cards.js`; tapestry card art sliced from the character sheets; card frames; the ability vocabulary covers every card. |
| 4 | **Decks** | Deck builder (filters, curve and DC bars, exact-size validation, copy limits), Leader pick with Oath preview, saved decks, deck codes to share, starter decks per domain. |
| 5 | **AI + balance** | Three difficulties, AI deck builder obeying the DC rule, the sim's report, a first balance pass to the targets in section 10. |
| 6 | **Online** | Server exe, lobby UI (list, create with deck size/DC cap/timer/password, join by address), in-match sync, reconnect, LAN host + discovery in desktop, Steam adapter stub (the real Steam integration is the last step). Two machines play a full match over the internet. |
| 7 | **Presentation** | The look and juice pass from section 12 (war table board, card frames, heraldry, every moment in the juice table, `tools/fx.html`), encyclopedia, music and SFX, tutorial (coach), books (How to play, Codex), dark/cream paper menus, title screen, accessibility (domain patterns on tiles, colour-blind safe). |
| 8 | **Ship tooling** | The Windows Electron build, checked on Linux and the Steam Deck through Proton, demo edition (two domains, Skirmish only, LAN off), trailer director and shorts, store art. |

Milestones 0–2 are the core; after that 3–6 can overlap (cards and the AI feed each other through the sim).

---

## 14. Build plan with Claude Opus 5.5

How the game gets built with Claude Code running **Opus 5.5** (`claude-opus-5-5`): broken into work packages that each fit one or two sessions, with a check that proves each is done and a point where you review it.

### How we work
- **Source of truth:** this `PLAN.md` for design, plus a `CLAUDE.md` in Spillover's shape for how the code works. Every session reads both first and updates `CLAUDE.md` before it ends, so the next session starts warm.
- **Git from day one:** one branch per work package, and commits only when you say so. The repo stays separate from Spillover, which is only read and copied from, never written to.
- **Effort:** high for the rules engine, AI, online and balance; medium for UI, content and tooling.
- **Proving it works** (every package): `node --test tools/tests` passes, a sim smoke run (`node tools/duel-sim.js 200`) finishes clean, the game opens in the built-in browser preview with no console errors (its own `launch.json` entry on **port 8780**, away from Spillover's 8765 / 8766 / 8770), and screenshots of anything visual. `build.mjs --web` must still pass, and so must the bench and (from WP4) the perf replay.
- **Performance in every package:** each one meets the budgets in "Performance and optimization" (under "Architecture"). `node tools/bench.mjs` must stay within 15% of its baseline. Once the board exists, the perf replay must stay within the frame budget. Visual packages end with a profiling pass. Speed problems get fixed in the package that caused them, not saved for later.
- **No running costs after release:** nothing may depend on a server, account system, database or paid service that we run. Online play uses Steam's free lobbies and relay, LAN, direct connection, or community-run servers. Check every package against this.
- **Guardrails:** no dependencies in the game, every number in `BAL`, every ruling with a test, no rules logic in UI code, the dev panel stripped from player builds, and secrets (signing keys, Steam keys, server passwords) git-ignored.

### Work packages

| WP | Package | Needs | Done when | You review |
|---|---|---|---|---|
| 0 | **Scaffold:** repo, `CLAUDE.md`, `index.html`, `version.js`, fonts, `dev.js` gating, `build.mjs` (web + single file), `desktop/` Electron shell, `launch.json` | — | Empty title screen builds to web, single file and `.exe` | — |
| 1 | **Rules core:** state, turn, muster, move, clash/Counter, terrain, triangle, traits, win/loss, seeded RNG, replays, `view()` redaction | 0 | Rulings R1–R22, R31–R36 pass as tests; 10,000 random games end cleanly | Read the rulings and tests |
| 2 | **Effects:** ability vocabulary, Snares, Edicts, Arms, Oaths; ~30 test cards | 1 | R23–R30 pass; every verb has a test | — |
| 3 | **Sim + baseline AI:** `duel-sim.js`, random and greedy players, reports | 2 | Sim reports per section 10; greedy beats random 95%+ | First report |
| 4 | **Board and HUD:** canvas board, hand, previews, event animation queue, mouse/keyboard/pad, hotseat and vs greedy AI | 3 | Full match playable in the browser | **First play** |
| 5 | **Maps:** `MAPS`, `maps-check.mjs`, `genMap`, editor in dev panel | 1 | The 8 maps pass the checks; per-map sim report | Map feel |
| 6 | **Card set:** `cards-gen.mjs`, 300 drafts written to fit the catalogued figures, review page `tools/cards.html`, import to `cards.js` | 2, 7 (catalogue) | 300 cards in, DC formula checked, every ability uses known verbs | **Names and flavour, one domain at a time** |
| 7 | **Card art and look:** first `tools/art-slice.mjs`, the catalogue of every figure and `tools/art.html`; then (with WP6) a figure for every card, and tapestry domain frames | 0 | Every card has its own figure and renders; review page; any missing figures asked for by prompt | **Figure picks**, art direction |
| 8 | **Decks:** deck builder, Leader pick, saves, deck codes, starter decks | 4, 6 | Legal decks only (R36); codes round-trip | Builder flow |
| 9 | **AI levels + balance:** Squire / Knight / Warlord, AI deck builder (DC ≥ player's), balance loops with `TUNE` | 3, 6 | Section 10 targets met; Warlord beats Knight ~70% | **Balance report** |
| 10 | **Online (P2P, no running costs):** `net.js` protocol with lockstep, commit-and-reveal shuffles and cards, end-of-match verification and per-turn state hashes; LAN host and discovery; direct connect; reconnect by log replay; community lobby/relay server exe | 2, 4 | Two machines finish a match over LAN, direct connect and a community relay; tests show a tampered game is caught (stacked deck, faked reveal, over-cap deck); nothing depends on a server we run | **Two-machine test** |
| 11 | **Look and juice:** section 12 in full (including the tapestry repaint of the board and menus), `tools/fx.html` | 4, 7 | Every moment in the juice table; perf replay within budget on the Steam Deck through Proton | **Feel pass** |
| 12 | **Audio and music:** SFX, early-music scores (copy and adapt Spillover's score tools) | 4 | Every action has a sound; `music-check` passes | Listen |
| 13 | **Encyclopedia** (`tools/gdd/`): rules, rulings, cards, maps, calculator | 6 | Every page built from game data | Skim |
| 14 | **Menus, tutorial, books:** title, How to play, Codex, settings, coach | 8, 11 | New player finishes the tutorial without help | Watch someone play |
| 15 | **Trailer director + shorts** | 11, 12 | 30/45/60 s cuts record from scripted replays; vertical shorts record through the camera from the desktop layout (`board`, `clash`, `stack`, `inset` and `card` framing, safe zones, keyframes), and one OBS take gives both formats | Watch the cuts, landscape and vertical |
| 16 | **Ship (desktop, without Steam):** the Windows Electron build, tested on Linux and the Steam Deck through Proton (with a launch option to turn off GPU acceleration if Proton needs it), demo edition, server exe, store art | all above | Clean build of every output; the perf replay is within budget on both reference machines; the game is complete and releasable outside Steam (itch.io, direct download) | Release check |
| 17 | **Steam (last):** Steamworks through `steamworks.js` in Electron: lobbies with match settings in lobby data, quick match by lobby search, friend invites, and P2P over **Steam Datagram Relay** with `ISteamNetworkingMessages` behind the same `net.js` protocol (if `steamworks.js` doesn't expose it, a small native addon or a maintained fork), no Valve dedicated servers, Steam Cloud for the save folder, overlay, rich presence, optional achievements, depot upload script, store page assets | 16 + your Steam access | Invite a friend from Steam and play a match through the relay (no ports opened); quick match finds a lobby with matching settings; saves sync through Steam Cloud; a build uploads to a Steam branch | Steam test |

### Running sessions side by side
- **WP0–3 run one after another.** They set the engine's API (`newMatch`, `legal`, `apply`, `view`, the event list), which everything else builds on. After WP3 the API is frozen; a later change gets a note in `CLAUDE.md` and runs in its own session.
- **After WP3, three lanes can run as parallel sessions,** each in its own git worktree so they never edit the same files:
  - **A, play and feel:** WP4 → 11 → 14 (`board.js`, `ui.js`, `fx.js`, css).
  - **B, content:** WP5 → WP7 (slicer and catalogue) → 6 → 7 (assignment and frames) → 13 (`data.js` maps, `cards.js`, `icons.js`, `art/`, tools).
  - **C, online:** WP10 (`net.js`, `server/`). The Steam transport (SDR) waits for WP17.
- **Steam comes last (WP17),** after the desktop build is complete. Until then `net.js` keeps a `steam` adapter stub with the same interface, so nothing else has to change when it's filled in.
- WP9 (balance) starts once WP6 has a first full domain and reruns after every content batch.
- Each session's brief names its package, its files, the "done when" check, and what it must not touch, and the session reports back with test and sim results and screenshots.

### Your checkpoints
The "You review" column. The important ones: **after WP1** (do the rulings match what you want?), **WP4** (first play: is it fun at the core?), **WP6** (card names and flavour), **WP9** (balance report), **WP10** (two-machine online test), **WP11** (does it feel good?) and, last, **WP17** (Steam). Each checkpoint ends with a list of what changed and anything that needs your decision.

### Time (building with Claude)

Rough numbers for Claude Code on Opus 5.5 doing the building. "Claude hours" is the time sessions spend working (writing, testing, running the sim, checking in the browser); "your time" is reviewing and deciding. Yardstick: Spillover, built the same way, went from its v1 prototype to today's game with all its tooling in about **8 working days** (110 commits, 4–12 Dec 2026). Rivals of Iron is roughly 3× that scope.

| WP | Package | Sessions | Claude hours | Your time |
|---|---|---|---|---|
| 0 | Scaffold | 1 | ~1 | 15 min |
| 1 | Rules core | 2 | 4–6 | 1 h (read the rulings) |
| 2 | Effects | 1–2 | 3–4 | — |
| 3 | Sim + baseline AI | 1 | 2–3 | 15 min |
| 4 | Board and HUD | 2–3 | 5–8 | 1–2 h (first play) |
| 5 | Maps | 1 | ~2 | 30 min |
| 6 | 300 cards | 3–4 | 6–8 | **4–6 h** (names, flavour, abilities, one domain at a time) |
| 7 | Card art and look | 2–3 | 5–7 | 1–2 h (figure picks, any new Gemini sheets) |
| 8 | Decks | 1–2 | ~3 | 30 min |
| 9 | AI levels + balance | 2–3 | 5–8 (sim runs are most of it) | 1–2 h |
| 10 | Online (P2P with commit and reveal) | 3–4 | 8–11 | 1–2 h (two-machine test) |
| 11 | Look and juice | 2–3 | 5–8 | 1–2 h (feel pass) |
| 12 | Audio and music | 2 | 4–6 | 1 h (listen) |
| 13 | Encyclopedia | 1 | 2–3 | 15 min |
| 14 | Menus, tutorial, books | 2 | ~4 | 1 h |
| 15 | Trailer + vertical shorts | 2–3 | 5–7 | 1 h |
| 16 | Ship (desktop, without Steam) | 1–2 | 3–4 | 1 h |
| 17 | Steam (last) | 1–2 | 3–5 | 1 h, once you have access |
| | **Total** | **~30–40** | **~85–115** (includes ~10 h of benchmarking and profiling spread across the packages) | **~20–25 h** |

The calendar times below are to the complete desktop game (WP0–16). Steam (WP17) is added at the end, whenever you have access: about a day of Claude work, plus Steam's own review times.

**Calendar time:**
- **One session at a time:** ~85–115 Claude hours, which at a working day of sessions comes to about **2–3 weeks**.
- **Three lanes in parallel after WP3** (section 14): the critical path drops to roughly 40–55 Claude hours, so about **1.5–2 weeks** to a ship-ready desktop prototype, close to Spillover's pace for three times the game.
- **The real limits:** how quickly you get to the review checkpoints (each one can hold a lane until you answer), and your plan's usage limits, which cap how many Claude hours you get per day. Parallel sessions use them up faster.

**Not included:** Steam's own review times, generating any extra character sheets, commissioned art to replace the AI figures (months, done by people), and playtesting with real players, which usually sends the rules and balance round again for a few more sessions.


---

## 15. Decisions

### Open
None. The title still needs its trademark, Steam and domain check before it's announced (section 2).

### Settled
- **Title: Rivals of Iron** (section 2).
- **AI deck cost** is always ≥ the player's (section 7).
- **Numbers** are DOTR's ÷100, with Resolve tuned by the sim (section 3, "Number scale").
- **Desktop only**, no mobile (top of the plan).
- **Counter kill damage:** when a Counter-stance knight destroys its attacker, the attacker's owner loses the difference in Resolve (section 3, Clash).
- **Leader cost:** the Leader counts toward the deck cost cap, at its own **Leader Cost**, separate from its DC as a card (section 3, "Leader Cost").
- **No diagonal movement** (section 3, Movement; R7).
- **Clash close-up:** the two cards face off large, with the modifier chips flying in (section 12). No animated fighters.
