import { MODULE_ID, ECONOMY, ECONOMY_KINDS, allowance } from "./constants.mjs";


/**
 * The action economy. In a started combat each combatant keeps what it has spent this
 * turn in `flags.weapon-movesets-5e.spent` ({ action, bonus, reaction }). Owners can
 * update their own combatant's flags, so players spend without needing the GM.
 *
 * Actions and bonus actions come back at the start of the creature's turn; reactions
 * do too, or at the start of each round (world setting). Outside combat nothing is
 * counted: moves just roll.
 */


/** A move's cost, every kind filled in: { action, bonus, reaction }. */
export function costOf(move) {

    const cost = {};

    for (const kind of ECONOMY_KINDS) cost[kind] = Math.max(0, Math.round(Number(move?.cost?.[kind]) || 0));

    return cost;

}


/** "2 Actions, 1 Reaction", or "Free". */
export function costLabel(cost) {

    const i18n = game.i18n;

    const parts = ECONOMY_KINDS.filter(k => cost[k]).map(k => `${cost[k]} ${i18n.localize(ECONOMY[k].short)}`);

    return parts.length ? parts.join(" + ") : i18n.localize("WMS.ECONOMY.FREE");

}


/** The combatant for an actor in the current, started combat (or null). */
export function combatantFor(actor) {

    const combat = game.combat;

    if (!actor || !combat?.started) return null;

    return combat.getCombatantsByActor?.(actor)?.[0]
        ?? combat.combatants.find(c => c.actor?.uuid === actor.uuid)
        ?? null;

}


function spentOf(combatant) {

    const stored = combatant?.getFlag(MODULE_ID, "spent") ?? {};

    const spent = {};

    for (const kind of ECONOMY_KINDS) spent[kind] = Math.max(0, Number(stored[kind]) || 0);

    return spent;

}


/** What a combatant has left: { action: { max, left }, ... }. */
export function economyOf(combatant) {

    const spent = spentOf(combatant);

    const economy = {};

    for (const kind of ECONOMY_KINDS) {

        const max = allowance(kind);

        economy[kind] = { max, left: Math.max(0, max - spent[kind]) };

    }

    return economy;

}


/** The kinds a cost needs more of than the combatant has left (empty when it can pay). */
export function shortfall(combatant, cost) {

    if (!combatant) return [];

    const economy = economyOf(combatant);

    return ECONOMY_KINDS.filter(kind => cost[kind] > economy[kind].left);

}


/** Spend a cost (negative numbers give it back). */
export async function spend(combatant, cost) {

    if (!combatant) return;

    const spent = spentOf(combatant);

    for (const kind of ECONOMY_KINDS) {

        spent[kind] = Math.clamp(spent[kind] + (cost[kind] ?? 0), 0, allowance(kind));

    }

    return combatant.setFlag(MODULE_ID, "spent", spent);

}


/** Give back everything of some kinds (all three if none are named). */
export async function refill(combatant, kinds = ECONOMY_KINDS) {

    if (!combatant) return;

    const spent = spentOf(combatant);

    for (const kind of kinds) spent[kind] = 0;

    return combatant.setFlag(MODULE_ID, "spent", spent);

}


/** Set one kind's remaining amount directly (the GM clicking a pip in the tracker). */
export async function setLeft(combatant, kind, left) {

    if (!combatant || !ECONOMY[kind]) return;

    const spent = spentOf(combatant);

    spent[kind] = Math.clamp(allowance(kind) - left, 0, allowance(kind));

    return combatant.setFlag(MODULE_ID, "spent", spent);

}


export function registerEconomyHooks() {

    // A fresh start: nobody has spent anything.
    Hooks.on("combatStart", combat => {

        if (!game.user.isGM) return;

        const updates = combat.combatants.map(c => ({ _id: c.id, [`flags.${MODULE_ID}.-=spent`]: null }));

        if (updates.length) combat.updateEmbeddedDocuments("Combatant", updates);

    });

    // Every client hears the turn change; only the active GM makes the updates.
    Hooks.on("combatTurnChange", async (combat, previous, current) => {

        if (!game.user.isActiveGM || !combat.started) return;

        const perRound = game.settings.get(MODULE_ID, "reactionRefresh") === "round";

        // A new round: everyone's reactions come back.
        if (perRound && current.round !== previous.round) {

            const updates = combat.combatants.map(c => {

                const spent = { ...spentOf(c), reaction: 0 };

                return { _id: c.id, [`flags.${MODULE_ID}.spent`]: spent };

            });

            if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);

        }

        // The creature whose turn it now is gets its actions back.
        const combatant = combat.combatants.get(current.combatantId);

        if (combatant && (current.combatantId !== previous.combatantId || current.round !== previous.round)) {

            await refill(combatant, perRound ? ["action", "bonus"] : ECONOMY_KINDS);

        }

    });

}
