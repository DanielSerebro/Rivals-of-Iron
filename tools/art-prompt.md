# Character sheet prompt (Gemini)

The template for asking for more card figures (PLAN "From sheets to cards"). Use the cached style `@medieval_tapestry_weave`. Keep the critical rules as they are and swap in the sheets wanted. Save the results to `CharacterSheets/` as `characterSheet_<next number>.jpeg`.

This is the prompt that made sheets 1–10:

```text
Using @medieval_tapestry_weave, generate 10 separate images in this turn (10 distinct 4x2 sprite sheets, 80 completely unique characters total).

CRITICAL RULES FOR EVERY IMAGE:
1. Use @medieval_tapestry_weave strictly for the woven linen texture, spun wool dye colors, bold dark outlines, and flat 2D medieval tapestry look. Do NOT copy any characters, poses, or silhouettes from previous images or the style reference image.
2. Every single image must be a clean, strictly aligned 4x2 grid of 8 brand-new medieval fantasy characters on a plain, unpatterned aged parchment-cream woven background (#E9E2D0) with zero borders, zero frames, and zero text.
3. Every character must be strictly centered in their invisible cell with generous, equal margin padding around their head, feet, and weapons so they can be cleanly cropped with zero overlap.
4. No character archetype, pose, weapon, or silhouette may repeat across these 10 sheets or match earlier batches. Give every character fresh silhouettes, headgear, armor/clothing, and weapons.
5. Keep all imagery secular and fantasy-focused without depicting distinct real-world religions or ecclesiastical symbols.

Write a separate, detailed 8-character prompt for each of the 10 sheets aligned with Rivals of Iron domains (Plains, Woodland, Highlands, Tidelands, Badlands, Stronghold, Gravemoor), classes (Sword, Bow, Wing, Lore), and traits (Mounted, Pike, Heavy, Wraith, Siege, Undead):
- Sheet 61: Plains Herald-Lords & War-Riders (8 distinct Plains characters: gilded-helm warlord on armored charger, double-bladed bill-guard, composite-bow steppe-scout, crimson-pennant vanguard, heavy-greave sword-knight, coiled-lasso outrider, feathered-crest bowman, wagon-train ward-knight)
- Sheet 62: Woodland Bow-Masters & Glade-Keepers (8 distinct Woodland characters: great-bow marksman, twin-hatchet forest-runner, antler-crowned wing-scout, briar-bow skirmisher, mossy-mail sword-warden, bark-buckler hunter, root-staff lore-keeper, dappled-steed ranger)
- Sheet 63: Highlands Peak-Wardens & Sky-Lancers (8 distinct Highlands characters: highland-claymore champion, cliff-glider wing-knight, recurve-horn mountain-archer, crag-pike sentinel, heavy-tartan brute, stone-sling tracker, storm-rune lore-speaker, ridge-pony skirmisher)
- Sheet 64: Tidelands Corsair-Captains & Reef-Skirmishers (8 distinct Tidelands characters: boarding-pike deck-guard, tide-wing sea-hawk rider, short-bow mast-lookout, heavy-shell juggernaut, anchor-chain brawler, brine-scroll lore-weaver, sabre-and-lantern raider, coastal-skiff archer)
- Sheet 65: Badlands Iron-Clads & Cinder-Skirmishers (8 distinct Badlands characters: scorched-plate siege-warden, spiked-maul reaver, heavy-crossbow cinder-shot, jagged-glaive brute, dust-charger lancer, slag-lore pyromancer, iron-buckler duelist, canyon-bow scout)
- Sheet 66: Stronghold Citadel-Guards & Siege-Wardens (8 distinct Stronghold characters: gate-halberd bastion-guard, heavy-pavise arbalestier, winged-crest keep-knight, battering-hammer heavy, portcullis-pike warden, sigil-codex lore-master, tower-shield sword-knight, wall-mounted bow-sentinel)
- Sheet 67: Gravemoor Barrow-Lords & Spectral-Kin (8 distinct Gravemoor characters: grave-scythe wraith-knight, bone-crested wing-spectre, hollow-bow barrow-stalker, iron-collar undead brute, tomb-pike revenant, ash-censer lore-necromancer, rusted-sabre ghoul-knight, pale-lantern wraith-caster)
- Sheet 68: Arms-Bearers & Relic/Mount Specialists (8 distinct characters showcasing weapons, mounts, and relics across domains: war-banner standard-knight, heavy-lance joust-champion, griffon-saddled sky-warden, tower-shield bulwark, longbow-quiver sharpshooter, siege-ram vanguard, runic-relic lore-bearer, war-hound handler)
- Sheet 69: Snare & Edict Tacticians (8 distinct characters evoking traps, snares, and tactical edicts: net-and-bolas trapper, spike-barricade engineer, decree-scroll herald, ember-flask saboteur, shackle-chain warden, truce-banner envoy, pitfall-scout, rally-horn tactician)
- Sheet 70: Legendary House Lieges & Grand Champions (8 distinct high-tier sovereigns and champions across domains: iron-crowned liege-lord, twin-winged sky-sovereign, great-warhammer war-king, ancient-lore arch-sage, barrow-sovereign wraith-lord, fortress-warden grand-knight, wild-bow sovereign, storm-lance high-champion)

Generate all 10 images now.
```
