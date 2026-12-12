// Boats, harbour projects, upgrades, supplies and paints (pure data). Fish species live in ./species.
import type { BaitKind, BoatDef, BoatId, Paint, Project, Supply, Upgrade, UpgradeCategory, UpgradeKey } from './types';

export { SPECIES, SP, pickSpecies, activeAt, fmtKg } from './species';

export const BOATS: BoatDef[] = [
  { id: 'row',     name: 'Rowboat',      cost: 0,    speed: 1.0,  accel: 1.0, turn: 1.0,  hold: 4,  hp: 100, L: 13.5, B: 5.8, prop: 'OARS',   sonar: 0, net: 0, what: 'Quiet oars give you 60% longer to strike perfectly' },
  { id: 'skiff',   name: 'Sail Skiff',   cost: 450,  speed: 1.45, accel: 0.9, turn: 0.95, hold: 7,  hp: 140, L: 16.5, B: 6.4, prop: 'SAIL',   sonar: 0, net: 0, what: 'Catch a crosswind for top speed' },
  { id: 'boatdev', name: 'boat.dev Sloop', cost: 900, speed: 1.7, accel: 1.15, turn: 1.15, hold: 8, hp: 150, L: 15, B: 5.5, prop: 'SAIL', sonar: 1, net: 0, what: 'The boat.dev sloop comes with sonar and quick sails' },
  { id: 'launch',  name: 'Motor Launch', cost: 1800, speed: 1.95, accel: 1.5, turn: 1.05, hold: 10, hp: 210, L: 17.5, B: 7,   prop: 'ENGINE', sonar: 0, net: 0, what: 'Fast in any wind. Slow near schools to avoid scaring fish' },
  { id: 'trawler', name: 'Trawler',      cost: 5000, speed: 2.15, accel: 0.8, turn: 0.75, hold: 18, hp: 360, L: 23,   B: 9,   prop: 'ENGINE', sonar: 1, net: 3, deck: 1, what: 'A working boat with room for sea giants', req: 'pier' },
  { id: 'speedboat', name: 'Speedboat',  cost: 7500, speed: 2.75, accel: 2.0, turn: 1.15, hold: 9,  hp: 240, L: 15,   B: 5.5, prop: 'ENGINE', sonar: 0, net: 0, special: 'boost', what: 'Small hold, twin engines. [K] Boost for a burst of speed', req: 'pier' },
  { id: 'catamaran', name: 'Catamaran',  cost: 11000, speed: 2.55, accel: 1.1, turn: 0.9, hold: 16, hp: 320, L: 20,   B: 9,   prop: 'SAIL',   sonar: 0, net: 0, keel: 1, gale: true, what: 'Steady in a gale. Strong winds make this the fastest storm sail', req: 'pier' },
  // the big ships: unlocked by restoring Alderhaven's harbour, not by money alone
  { id: 'schooner', name: 'Schooner',     cost: 15000, speed: 2.4, accel: 0.85, turn: 0.62, hold: 26, hp: 520, L: 32, B: 10, prop: 'SAIL', sonar: 1, net: 0, crew: 1, deck: 1, reach: true, what: 'Two masts. Outruns even the racing yacht in a crosswind', req: 'drydock' },
  { id: 'drifter',  name: 'Steam Drifter', cost: 25000, speed: 2.3, accel: 0.7, turn: 0.62, hold: 34, hp: 700, L: 36, B: 11, prop: 'ENGINE', sonar: 2, net: 3, keel: 1, deck: 1, what: 'Steady steam power in rough weather', req: 'drydock' },
  { id: 'research', name: 'Research Vessel', cost: 32000, speed: 2.2, accel: 0.9, turn: 0.75, hold: 22, hp: 560, L: 28, B: 9, prop: 'ENGINE', sonar: 3, net: 0, deck: 1, special: 'ping', what: 'Sonar shows species and stars legends. [K] Ping to chart schools within 150 m and find the closest', req: 'drydock' },
  { id: 'flagship', name: 'Flagship',      cost: 50000, speed: 2.6, accel: 0.75, turn: 0.62, hold: 50, hp: 1000, L: 46, B: 14, prop: 'ENGINE', sonar: 3, net: 3, keel: 2, crew: 2, harpoon: 1, deck: 2, command: 0.5, what: 'Space for the biggest fish. While you sail it, your fleet earns 50% more', req: 'lights' },
  { id: 'icebreaker', name: 'Icebreaker',  cost: 70000, speed: 2.0, accel: 0.6, turn: 0.55, hold: 36, hp: 1500, L: 34, B: 11.5, prop: 'ENGINE', sonar: 2, net: 0, keel: 2, deck: 2, ice: true, what: 'A reinforced bow clears northern ice', req: 'lights' },
  { id: 'yacht',    name: 'Sailing Yacht', cost: 85000, speed: 2.85, accel: 0.95, turn: 0.7, hold: 24, hp: 700, L: 30, B: 8, prop: 'SAIL', sonar: 1, net: 0, crew: 1, luxury: 0.15, point: true, what: 'Fastest downwind and sails close to the wind. Catch value +15%', req: 'lights' },
  // fighting ships: guns built in, crews drilled to reload fast, tough hulls and small holds
  { id: 'cutter', name: 'Revenue Cutter', cost: 3200, speed: 1.85, accel: 1.2, turn: 1.15, hold: 6, hp: 300, L: 17, B: 6.2, prop: 'SAIL', sonar: 0, net: 0, point: true, arms: { cannon: 1, swivel: 1 }, gunnery: 0.8, signature: 'chaser', what: 'Fast upwind with a bow chaser, swivel and side guns' },
  { id: 'patrol', name: 'Coast Guard Cutter', cost: 16000, speed: 2.3, accel: 1.1, turn: 0.85, hold: 10, hp: 720, L: 26, B: 7.5, prop: 'ENGINE', sonar: 1, net: 0, crew: 1, arms: { cannon: 2, swivel: 1, kegs: 1 }, gunnery: 0.75, marque: 0.5, signature: 'boarders', what: 'Fast patrol boat with a boarding crew. Pirate bounties pay 50% more', req: 'drydock' },
  { id: 'gunboat', name: 'Rocket Gunboat', cost: 26000, speed: 2.2, accel: 1.0, turn: 0.8, hold: 8, hp: 850, L: 22, B: 7, prop: 'ENGINE', sonar: 1, net: 0, crew: 1, arms: { cannon: 1, swivel: 1, mortar: 2 }, gunnery: 0.8, marque: 0.25, signature: 'barrage', what: 'Steel hull, three rockets per volley, light guns and a swivel', req: 'drydock' },
  { id: 'dreadnought', name: 'Dreadnought', cost: 110000, speed: 2.3, accel: 0.6, turn: 0.5, hold: 18, hp: 3200, L: 46, B: 11, prop: 'ENGINE', sonar: 2, net: 0, crew: 3, keel: 2, arms: { swivel: 2, ram: 1 }, armour: 0.4, gunnery: 0.7, marque: 0.25, signature: 'turret', what: 'Three turrets and a ram. Fireproof armour cuts damage by 40%. Weakened pirates surrender', req: 'lights' },
  { id: 'destroyer', name: 'Destroyer', cost: 180000, speed: 2.8, accel: 1.3, turn: 0.95, hold: 8, hp: 1100, L: 32, B: 6.5, prop: 'ENGINE', sonar: 2, net: 0, crew: 2, keel: 1, arms: { cannon: 1, swivel: 2 }, gunnery: 0.6, marque: 0.25, signature: 'torpedo', what: 'Fastest warship, with heavy torpedoes and quick guns', req: 'grand' },
  { id: 'missile', name: 'Missile Cruiser', cost: 320000, speed: 2.6, accel: 1.0, turn: 0.75, hold: 14, hp: 2600, L: 40, B: 9, prop: 'ENGINE', sonar: 3, net: 0, crew: 3, keel: 2, arms: { swivel: 2 }, armour: 0.25, gunnery: 0.6, marque: 0.25, signature: 'missile', what: 'Armoured cruiser with guided missiles', req: 'grand' },
  { id: 'carrier', name: 'Aircraft Carrier', cost: 480000, speed: 2.45, accel: 0.6, turn: 0.45, hold: 16, hp: 3600, L: 58, B: 13, prop: 'ENGINE', sonar: 3, net: 0, crew: 3, keel: 2, arms: { swivel: 2 }, armour: 0.2, gunnery: 0.7, marque: 0.25, signature: 'air', what: 'Three jets reach pirates up to 110 m away. Light deck guns', req: 'grand' },
  // the yachts of a kingdom
  { id: 'motoryacht', name: 'Motor Yacht', cost: 60000, speed: 2.7, accel: 1.0, turn: 0.65, hold: 34, hp: 1000, L: 38, B: 11, prop: 'ENGINE', sonar: 2, net: 0, crew: 2, deck: 1, luxury: 0.2, lights: true, what: 'Night lights reveal fish and bring earlier bites. Catch value +20%', req: 'drydock' },
  { id: 'superyacht', name: 'Superyacht', cost: 650000, speed: 2.85, accel: 0.9, turn: 0.6, hold: 50, hp: 1800, L: 52, B: 13, prop: 'ENGINE', sonar: 3, net: 0, keel: 2, crew: 2, harpoon: 1, deck: 2, luxury: 0.4, special: 'heli', what: 'Catch value +40%. [K] Heli sells your catch at the nearest charted port', req: 'grand' },
  { id: 'liner', name: 'Ocean Liner', cost: 1500000, speed: 2.9, accel: 0.55, turn: 0.4, hold: 64, hp: 2600, L: 70, B: 15, prop: 'ENGINE', sonar: 3, net: 0, keel: 2, crew: 2, harpoon: 1, deck: 2, luxury: 0.5, fares: 1.5, what: 'Catch value +50%. Carry passengers between ports at least 50 m apart. Longer trips pay more', req: 'grand' },
];
/** What a spare boat brings in per minute while you sail another one (the Fleet Office), and how many minutes it can hold. */
export const FLEET_PER_MIN: Record<BoatId, number> = {
  row: 8, skiff: 18, boatdev: 25, launch: 35, trawler: 70, speedboat: 50, catamaran: 85, schooner: 110, drifter: 160, research: 150,
  flagship: 240, icebreaker: 210, yacht: 220, motoryacht: 300, superyacht: 520, liner: 800, cutter: 22, patrol: 90, gunboat: 80, dreadnought: 220, destroyer: 240, missile: 300, carrier: 340,
};
export const FLEET_HOLD_MIN = 10;
/**
 * Upgrades fitted to a boat rather than carried by you: each boat keeps its own levels of these, and a new boat comes
 * bare. Your fishing gear and crew (rod, reel, line, tackle, spyglass, sextant, deckhand, cook) go with you to any boat.
 */
export const BOAT_PARTS: readonly UpgradeKey[] = ['prop', 'hull', 'hold', 'bilge', 'anchor', 'net', 'ice', 'sonar', 'lantern', 'radio', 'quarter', 'pots', 'keel', 'harpoon', 'bell', 'cannon', 'swivel', 'mortar', 'kegs', 'ram'];
// Restoring Alderhaven: the long goal. Each project takes coins and donated fish, unlocks something, and the last one ends the story.
// need: { any: n } fish of any kind; { kinds: n } different species; { trophy: n } trophy fish; { sp: id, n } a particular species
export const PROJECTS: Project[] = [
  { id: 'pier', name: 'Mend the pier', cost: 250, need: { any: 4 }, gives: 'The shipyard can build the Trawler', what: 'Pay the carpenters and bring fish for the crew.' },
  { id: 'market', name: 'Raise the fish market', cost: 1500, need: { kinds: 6 }, gives: 'Fleet at every port. Send spare boats fishing.', what: 'Build a covered stall for each kind of fish.' },
  { id: 'drydock', name: 'Build the dry dock', cost: 4000, need: { trophy: 3 }, gives: 'The Schooner, Steam Drifter and 4 dry dock upgrades', what: 'Bring trophy fish to open a dock for larger ships.' },
  { id: 'lights', name: 'Light the coast', cost: 10000, need: { sp: 'beacon', n: 3 }, gives: 'The Flagship, and every nearby lighthouse charted', what: 'Catch Beaconfish below the towers at night. Their oil lights the coast.' },
  { id: 'grand', name: 'The Grand Harbour', cost: 30000, need: { sp: 'oldone', n: 1 }, gives: 'The greatest harbour on the coast, and the finale', what: 'Bring the Old One to the harbour gate for the festival. Find its lair on your chart.' },
];
/** What each level of these upgrades adds: top speed and hull (fractions), fish carried, line strain and sale value. */
export const UPGRADE_STEP = { prop: 0.12, hull: 0.25, hold: 2, line: 0.12, ice: 0.05 } as const;
// Upgrade tracks, grouped into shop categories. `lv[i]` says, in plain words, what owning level i+1 does;
// the shop adds the exact before and after numbers (see upgradeStat in game/rules).
export const UPGRADES: Record<UpgradeKey, Upgrade> = {
  prop:     { name: b => ({ OARS: 'Oars', SAIL: 'Sails', ENGINE: 'Engine' } as const)[b.prop], cat: 'VESSEL', costs: [60, 200, 1000, 4000], lv: ['Top speed +12%', 'Top speed +24%', 'Top speed +36%', 'Top speed +48%'] },
  hull:     { name: () => 'Plating', cat: 'VESSEL', costs: [70, 220, 900, 3000], lv: ['Copper: +25% hull, 12% less crash damage', 'Iron: +50% hull, 24% less crash damage, and a pump patches the hull at sea', 'Steel: +75% hull, 36% less crash damage, a faster pump', 'Gilded: +100% hull, 48% less crash damage, the fastest pump'] },
  hold:     { name: () => 'Hold', cat: 'VESSEL', costs: [50, 170, 800, 3000], lv: ['Carry 2 more fish', 'Carry 4 more fish', 'Carry 6 more fish', 'Carry 8 more fish'] },
  bilge:    { name: () => 'Bilge Pump', cat: 'VESSEL', costs: [200, 1000], lv: ['Repairs 1 hull point every 4 seconds at sea', 'Repairs 1 hull point every 1.4 seconds at sea'] },
  anchor:   { name: () => 'Anchor', cat: 'VESSEL', costs: [150], lv: ['Hold still in storms while stopped or fishing'] },
  net:      { name: () => 'Drift Net', cat: 'VESSEL', costs: [200, 600, 1500], lv: ['Drift over small fish to net one every 3.6 seconds', 'Catches one every 2.9 seconds', 'Catches one every 2.2 seconds'] },
  rod:      { name: () => 'Rod', cat: 'TACKLE', costs: [80, 260, 1200, 4000], lv: ['Level 2 rod: crabs, squid, cod and more', 'Level 3 rod: offshore fish like halibut and salmon', 'Level 4 rod: ocean giants like tuna', 'Level 5 rod: marlin, swordfish and the legends'] },
  reel:     { name: () => 'Reel', cat: 'TACKLE', costs: [120, 600, 3000], lv: ['Reeling lands fish 12% faster', 'Reeling lands fish 24% faster', 'Reeling lands fish 36% faster'] },
  line:     { name: () => 'Braided Line', cat: 'TACKLE', costs: [130, 600, 3000], lv: ['12% more strain before the line snaps', '24% more strain before it snaps', '36% more strain before it snaps'] },
  tackle:   { name: () => 'Tackle Box', cat: 'TACKLE', costs: [120, 600, 3000], lv: ['Bites come 12% sooner', 'Bites come 24% sooner, and 0.05 s more for a perfect strike', 'Bites come 36% sooner, and 0.1 s more for a perfect strike'] },
  ice:      { name: () => 'Ice Box', cat: 'TACKLE', costs: [100, 500, 2500], lv: ['Every fish sells for 5% more', 'Every fish sells for 10% more', 'Every fish sells for 15% more'] },
  sonar:    { name: () => 'Sonar', cat: 'NAVIGATION', costs: [150, 600, 2000], lv: ['Shows schools of fish on your minimap and chart', 'Colours each school by species', 'Marks legendary fish with a star on the chart'] },
  lantern:  { name: () => 'Lantern', cat: 'NAVIGATION', costs: [100, 400, 1200], lv: ['See 1.9× as far at night', 'Night light reaches 2.8 times as far', 'Night light reaches 3.7 times as far'] },
  spyglass: { name: () => 'Spyglass', cat: 'NAVIGATION', costs: [140, 600], lv: ['Chart places from 1.5 times as far away', 'Double charting range and identify nearby schools'] },
  sextant:  { name: () => 'Sextant', cat: 'NAVIGATION', costs: [200, 800], lv: ['Your minimap points to the nearest uncharted place', 'Your chart also marks every uncharted place in open waters'] },
  radio:    { name: () => 'Radio', cat: 'NAVIGATION', costs: [250, 1500], lv: ['Feeding frenzies come 25% more often', 'Also shows the weather forecast while you sail'] },
  deckhand: { name: () => 'Deckhand', cat: 'CREW', costs: [300, 2000], lv: ['25% chance of a second, smaller fish. Switch off in Ship', '40% chance. Hooks fish if you strike late'] },
  cook:     { name: () => 'Cook', cat: 'CREW', costs: [350, 2500], lv: ['Smokes your catch: every sale pays 10% more', 'Every sale pays 20% more'] },
  quarter:  { name: () => 'Quartermaster', cat: 'CREW', costs: [250, 1200], lv: ['Hold 4 contracts at once; contracts pay 15% more', 'Hold 5 contracts at once; contracts pay 30% more'] },
  // dry dock upgrades (need the dry dock project)
  pots:     { name: () => 'Crab Pots', cat: 'VESSEL', req: 'drydock', costs: [800, 3000, 12000], lv: ['Hauls a crab into your hold every 4 minutes', 'Hauls a crab every 2.5 minutes', 'Hauls a crab every minute'] },
  keel:     { name: () => 'Storm Keel', cat: 'VESSEL', req: 'drydock', costs: [2000, 10000], lv: ['Halve storm drift. Catch Thunder Eel, Oarfish and Crystal Squid', 'No storm drift. Hull +25%'] },
  harpoon:  { name: () => 'Harpoon Gun', cat: 'TACKLE', req: 'drydock', costs: [3000, 14000], lv: ['Land ocean giants and legends 25% faster; they pull 12% less', 'Land them 50% faster; they pull 24% less'] },
  bell:     { name: () => 'Diving Bell', cat: 'NAVIGATION', req: 'drydock', costs: [2500, 12000], lv: ['Dive on each salvaged wreck once a day for another 60% of its loot', 'Daily dives bring up 120% of the loot'] },
  // arms, for the pirates of the far waters (game/arms.ts, game/pirates.ts)
  cannon:   { name: () => 'Broadside Guns', cat: 'ARMS', costs: [450, 2200, 9000], lv: ['A gun on each rail: R fires the side facing a pirate, if she\'s in its arc abeam. Each side reloads on its own', 'Two guns a side, harder hitting, quicker to reload', 'Three heavy guns a side with a longer reach'] },
  swivel:   { name: () => 'Bow Swivel', cat: 'ARMS', costs: [600, 3000], lv: ['A swivel gun on the bow that fires by itself at any pirate ahead of you', 'Harder hitting, faster, with a wider arc and reach'] },
  mortar:   { name: () => 'Mortar', cat: 'ARMS', costs: [2500, 9000], lv: ['T lobs a shell onto the nearest pirate 120 to 300 away, over anything between: a big splash, and it sets her alight. Slow to reload', 'Heavier shells, a wider burst, a longer reach and a quicker reload'] },
  kegs:     { name: () => 'Powder Kegs', cat: 'ARMS', costs: [700, 3200], lv: ['V rolls a powder keg off the stern: it floats and blows up any pirate that comes close. Carry 2', 'Carry 4, made up faster, with a bigger blast'] },
  ram:      { name: () => 'Iron Ram', cat: 'ARMS', costs: [1500], lv: ['An iron prow: running into a pirate does her 2.5 times the damage, and you far less'] },
};
/** Upgrades no longer sold: kept in the table so old saves still read, but out of the shop and the goals. Bilge
 *  pumps are part of Plating now (game/save.ts refunds what they cost). */
const RETIRED = new Set<string>(['bilge']);
/** Every upgrade key, in shop order. */
export const UPGRADE_KEYS = (Object.keys(UPGRADES) as UpgradeKey[]).filter(k => !RETIRED.has(k));
/** What a retired upgrade's levels cost, refunded once to saves that bought them. */
export const retiredRefund = (up: Partial<Record<UpgradeKey, number>>): number =>
  [...RETIRED].reduce((t, k) => t + UPGRADES[k as UpgradeKey].costs.slice(0, up[k as UpgradeKey] || 0).reduce((a, c) => a + c, 0), 0);
export const UP_CATS: UpgradeCategory[] = ['VESSEL', 'TACKLE', 'NAVIGATION', 'CREW', 'ARMS'];
export const BAIT_KINDS: BaitKind[] = ['shrimp', 'glow', 'chum'];
export const SUPPLIES: Record<BaitKind, Supply> = {
  shrimp: { name: 'Shrimp Bait', n: 5, cost: 25, what: 'Use one per cast. Bites come 25% sooner. Trophy chance +5%' },
  glow: { name: 'Glow Lures', n: 3, cost: 60, what: 'Use one per cast. Bites come 25% sooner by day and twice as fast at night. Trophy chance +12%' },
  chum: { name: 'Chum Bucket', n: 2, cost: 80, what: '[C] Chum: 45 seconds of feeding, at least 6 fish. Bites come 2.5× as fast. Trophy chance +10%' },
};
export const PAINTS: Paint[] = [
  { id: 'classic', name: 'Classic', cost: 0 },
  { id: 'seafoam', name: 'Seafoam', cost: 120, ramp: ['#3f7a6a', '#5fa38c', '#8ac7ae'] },
  { id: 'crimson', name: 'Crimson', cost: 140, ramp: ['#6e2420', '#a2342c', '#c8503e'] },
  { id: 'midnight', name: 'Midnight', cost: 160, ramp: ['#141c2c', '#22304a', '#34486a'] },
  { id: 'sunny', name: 'Sunflower', cost: 160, ramp: ['#a47f22', '#d9ae3e', '#f0cf6a'] },
  { id: 'gold', name: 'Gilded', cost: 5000, ramp: ['#8a6a1e', '#c49a32', '#f0cf6a'] },
  { id: 'pearl', name: 'Pearl', cost: 0, earn: 'Catch 5 different kinds of variant', ramp: ['#b8b4ac', '#dcd8cf', '#f4f1ea'] },
  { id: 'trophyred', name: 'Trophy Red', cost: 0, earn: 'Land a trophy of 10 different species', ramp: ['#5e1f1a', '#8f2c22', '#c0493a'] },
  { id: 'kingfisher', name: 'Kingfisher', cost: 0, earn: 'Reach Gold mastery (100 catches) with 10 species', ramp: ['#1d4f6e', '#2f86a8', '#e08a3c'] },
  { id: 'blacksails', name: 'Black Sails', cost: 0, earn: 'Sink 5 pirate ships', ramp: ['#16161a', '#26262c', '#3a3a42'] },
];
