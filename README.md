# Emberfall Tactics — The Sunken Crown

[![Make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![Rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Jhoni1098/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![Reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Jhoni1098/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics campaign in the browser: six heroes, three
battlefields, and Warlord Vex wearing a drowned crown.

## The game

- **Three chapters** — retake the ford at Emberfall, save a burning village
  from an ember cult, then face Warlord Vex in the Sunken Ruins. Enemy
  reinforcements arrive mid-battle in later chapters.
- **Six hero classes**, each with a signature ability on a 3-turn cooldown:
  Knight (Shieldwall), Archer (Arrow Volley), Ember Mage (Fireball),
  Cleric (Mend), Cavalier (Lance Charge) and Rogue (Venom Strike).
- **Seven enemy types** with a thinking AI: spearmen brace against cavalry,
  wolves hunt the wounded, archers keep their distance, shamans mend allies,
  and the Warlord blasts clustered heroes with Cinder Nova.
- **Terrain matters**: forests and ruins give cover (DEF + evade), hills
  extend ranged weapons, rivers block movement except at bridges, villages
  heal, ash drifts spoil aim, crags are impassable.
- **Honest combat**: every attack shows a forecast — damage, hit %, crit %,
  and whether the enemy will counterattack — before you commit. Turn order,
  threat range overlay (T), battle log, damage numbers, particles and
  synthesized sound effects included. Victory is graded S/A/B/C.

## How to play

Click a hero (blue ring) — blue tiles show where they can move, red enemies
are in weapon range. Click a blue tile to move, then click a red enemy to
attack, use the Ability button, or Wait. Press **E** (or END TURN) when every
hero has acted; then the enemy phase plays out.

Keyboard: arrows/WASD move the cursor, Enter confirms, Tab cycles heroes,
A attack, Q ability, Space wait, T threat range, M mute, Esc cancel.
On the title screen, press 1–3 to jump to a chapter.

## Run it

Static files, no build step, no network:

```sh
node serve.ts          # then open http://localhost:8080
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory
and writes `dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshot scenes: `?shot=battle|title|ability|victory&seed=7`.
