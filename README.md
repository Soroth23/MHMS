# Weapon Move Sets 5e

A Foundry VTT module for the D&D 5e system (Foundry v13, dnd5e 5.x). It gives each weapon a set of moves that run on an action economy of **5 actions, 2 bonus actions and 3 reactions** a turn. All three numbers can be changed in the settings.

## Installing

Copy the `weapon-movesets-5e` folder into your Foundry `Data/modules` folder. Then turn on **Weapon Move Sets 5e** in your world's module settings.

## Playing

- **Move Bar.** Open it from the sword button on the token HUD, or from the **Move Bar** button in an actor sheet's header. You can also bind a key to it in Configure Controls.
  - The bar shows what you have left this turn and each equipped weapon's moves.
  - Click a move to use it. Alt-click rolls with advantage; Ctrl-click rolls with disadvantage.
- **Which moves a weapon has.** A weapon gets the set whose base weapons include its dnd5e base weapon, so a Longsword gets the Longsword set.
  - The drop-down on each weapon in the Move Bar can pick any other set, or none.
- **Using a move:**
  1. The move spends its cost.
  2. It rolls to hit each targeted token against its AC. A natural 20, or the weapon's crit range, is a critical hit.
  3. It rolls damage on a hit, or always for moves with no attack roll. Damage is a normal dnd5e damage roll, so the GM gets dnd5e's own apply-damage buttons, with resistances applied.
- **Saves and conditions.**
  - A move with a save shows a **Save** button. It rolls the save for the tokens you have selected, or for the card's targets that you own.
  - A move with a condition gives the GM an **Apply** button for the targets.
- **The action economy.** It is only counted in a started combat.
  - Actions and bonus actions come back at the start of the creature's turn.
  - Reactions come back at the start of its turn too, or at the start of each round (setting).
  - The combat tracker shows pips for each combatant. The GM and the combatant's owners can click a pip to fix the count.
  - By default, players can't spend more than they have. The GM is asked instead, and can go ahead anyway.

## Charges, phials and modes

A move set can give its weapons **resources** (charges, energy, phials ...), each with a maximum, and **modes** (for example sword and axe). Each weapon keeps its own count and mode from turn to turn. When the combat ends, both reset, except resources marked "Keep after the fight".

- **Move Bar:** shows the weapon's mode and a pip row for each resource. Owners can click a pip or a mode to fix a mistake, and the arrow button resets the weapon.
- **What a move can do with them:**
  - **Only in mode:** usable only in that mode. Moves for the other mode are dimmed.
  - **Then switch to:** puts the weapon in that mode afterwards.
  - **Spend:** needs and spends a fixed amount.
  - **Spend all of:** spends everything of one resource, with a minimum. `@spent` is how much.
  - **Gain:** a number or formula, worked out after spending, so `floor(@spent / 2)` turns every 2 spent into 1.
- **Formulas:**
  - `@spent` is what the move spent.
  - `@res.<id>` is what the weapon had before it, e.g. `@res.boost`.
  - Example: `@damage + (@spent)d12 + @mod`.

**Greatsword:** **Build Charge** (1 action) stores 1 charge, up to 3. **Charged Cleave** (2 actions) spends all of them for +1d12 each, and **Earthsplitter** adds +1d10 per charge.

**Charge Blade** (pick it on the weapon in the Move Bar, as it has no dnd5e base weapon):

- **Sword mode:**
  - **Edge Slash** and **Rising Edge** build energy (up to 6).
  - **Load Phials** turns every 2 energy into a phial (up to 5).
  - **Boost the Shield** spends every phial. For the rest of the fight it gives +1 AC, stronger Guard Point blocks and +1d8 on discharges.
  - **Guard Point** and **Guard Burst** are reactions; Guard Burst spends 1 phial to hit back.
- **Axe mode:** **Element Discharge** (1 phial) and **Amped Discharge** (2 phials) deal force damage. **Overload Burst**, the signature, spends every phial for +2d8 each, then drops back to sword mode.
- **Switching:** Morph to Axe and Morph to Sword cost 1 bonus action. Morph Slash attacks as it switches.

## Editing move sets

Open **Configure Settings → Weapon Move Sets 5e → Edit move sets** (GM only). You can:

- Change any built-in set. It is saved as a copy in the world, and **Reset** puts the original back.
- Make new sets, and duplicate existing ones.
- Export a set to a `.json` file, and import it into another world.

Each move has these fields:

| Field | What it does |
|---|---|
| Cost | Actions, bonus actions and reactions it spends. Any mix, for example 3 actions + 1 bonus action. |
| Attack roll | Rolls d20 + ability modifier + proficiency + magic bonus + the to-hit bonus against each target's AC. |
| Damage, type | A damage formula, rolled on a hit. Leave the type blank to use the weapon's own. |
| Save, DC, on a save | A saving throw button. A blank DC means 8 + @prof + @mod. On a save, the target takes no damage or half. |
| Condition | A status the GM can apply from the card (prone, stunned ...). |
| Moves you, range, area, trigger, effect | Shown on the card for the table to apply. |

Formulas can use:

- `@damage`: the weapon's damage dice.
- `@mod`: the attack ability modifier.
- `@prof`: proficiency bonus, if the character is proficient.
- `@magic`: the weapon's magical bonus.
- Anything in the character's roll data, such as `@abilities.str.mod` or `@details.level`.

## Built-in sets

There are eight starter sets: Longsword, Greatsword, Dual Blades, Spear & Shield, Hammer, Great Axe, Bow and Crossbow. Each set has:

- a light attack (1 action);
- a heavy attack (2 actions);
- utility and bonus-action moves;
- one or two reactions;
- a signature move (3 actions, sometimes + 1 bonus action).

The numbers are only a starting point, so tune them to your game.

## For macros and other modules

`game.modules.get("weapon-movesets-5e").api` has:

- `openMoveBar(actor)` and `openEditor(key)`;
- `useMove(actor, item, moveId)`;
- `allMovesets()`, `getMoveset(key)`, `movesetFor(item)` and `chooseMoveset(item, key)`;
- `combatantFor(actor)`, `economyOf(combatant)`, `spend(combatant, cost)` and `refill(combatant)`.

After a move is used, the hook `weapon-movesets-5e.useMove` fires with `{ actor, item, move, attacks, damage, message }`.
