import { MODULE_ID } from "./constants.mjs";


/**
 * Weapon resources and modes. A move set can give its weapons:
 *   resources  [{ id, label, max, icon, keep }]  charges, energy, phials ... (whole numbers, 0 to max)
 *   modes      [{ id, label }]                    sword / axe ... (the first is where it starts)
 *
 * Each weapon keeps its own in `flags.weapon-movesets-5e.state` = { mode, values: { id: n } },
 * so charges carry over from turn to turn. When a combat ends, resources without
 * `keep` empty and the weapon goes back to its first mode.
 *
 * A move can then:
 *   mode       only be used in that mode
 *   switchTo   put the weapon in that mode afterwards
 *   spend      { id: n }       need and spend n
 *   spendAll   { id, min }     spend everything of one (at least min); @spent is how much
 *   gain       { id: formula } gain this much (after spending, so "floor(@spent / 2)" works)
 *
 * Formulas can use @spent and @res.<id> (how much there was before the move).
 */


/** The weapon's state for its set, every resource filled in. */
export function stateOf(item, set) {

    const stored = item?.getFlag(MODULE_ID, "state") ?? {};

    const modes = set?.modes ?? [];

    const mode = modes.some(m => m.id === stored.mode) ? stored.mode : modes[0]?.id ?? "";

    const values = {};

    const max = {};

    for (const r of set?.resources ?? []) {

        max[r.id] = r.max;

        values[r.id] = Math.clamp(Math.round(Number(stored.values?.[r.id]) || 0), 0, r.max);

    }

    return { mode, values, max };

}


export function hasState(set) {

    return !!(set?.resources?.length || set?.modes?.length);

}


/** How much a move would spend through "spend all", or its fixed spends added up. */
export function spentBy(state, move) {

    if (move.spendAll?.id && move.spendAll.id in state.values) return state.values[move.spendAll.id];

    return Object.entries(move.spend ?? {}).reduce((sum, [id, n]) => sum + (id in state.values ? n : 0), 0);

}


/**
 * Why a move can't be used right now (a localized sentence), or null if it can.
 */
export function blockedReason(set, state, move) {

    const i18n = game.i18n;

    const label = id => set.resources.find(r => r.id === id)?.label ?? id;

    if (move.mode && set.modes.some(m => m.id === move.mode) && move.mode !== state.mode) {

        return i18n.format("WMS.NOTIFY.WRONG_MODE", { mode: set.modes.find(m => m.id === move.mode).label });

    }

    for (const [id, n] of Object.entries(move.spend ?? {})) {

        if (n > 0 && id in state.values && state.values[id] < n) {

            return i18n.format("WMS.NOTIFY.NEED_RESOURCE", { amount: n, resource: label(id), left: state.values[id] });

        }

    }

    const all = move.spendAll;

    if (all?.id && all.id in state.values && state.values[all.id] < (all.min ?? 0)) {

        return i18n.format("WMS.NOTIFY.NEED_RESOURCE", { amount: all.min, resource: label(all.id), left: state.values[all.id] });

    }

    return null;

}


/** Roll data for a move's formulas: @spent and @res.<id>. */
export function resourceData(state, move) {

    return { spent: spentBy(state, move), res: { ...state.values } };

}


/**
 * After a move: spend, then gain, then switch mode. Saves it on the weapon and
 * returns what changed, for the card: [{ label, from, to }], and the mode change.
 */
export async function applyResources(item, set, state, move, data) {

    if (!hasState(set) || !item?.isOwner) return { changes: [], mode: null };

    const values = { ...state.values };

    for (const [id, n] of Object.entries(move.spend ?? {})) {

        if (id in values) values[id] = Math.max(0, values[id] - n);

    }

    if (move.spendAll?.id && move.spendAll.id in values) values[move.spendAll.id] = 0;

    for (const [id, formula] of Object.entries(move.gain ?? {})) {

        if (!(id in values) || !String(formula ?? "").trim()) continue;

        let amount = 0;

        try { amount = (await new Roll(String(formula), data).evaluate()).total; } catch { amount = Number(formula) || 0; }

        values[id] = Math.clamp(values[id] + Math.round(amount), 0, state.max[id]);

    }

    const mode = move.switchTo && set.modes.some(m => m.id === move.switchTo) ? move.switchTo : state.mode;

    await item.setFlag(MODULE_ID, "state", { mode, values });

    const changes = set.resources
        .filter(r => values[r.id] !== state.values[r.id])
        .map(r => ({ label: r.label, from: state.values[r.id], to: values[r.id], max: r.max }));

    const modeChange = mode !== state.mode ? set.modes.find(m => m.id === mode)?.label ?? mode : null;

    return { changes, mode: modeChange };

}


/** Set one resource by hand (clicking a pip). */
export async function setResource(item, set, id, value) {

    const state = stateOf(item, set);

    if (!(id in state.values)) return;

    state.values[id] = Math.clamp(value, 0, state.max[id]);

    return item.setFlag(MODULE_ID, "state", { mode: state.mode, values: state.values });

}


/** Switch mode by hand. */
export async function setMode(item, set, mode) {

    const state = stateOf(item, set);

    if (!set.modes.some(m => m.id === mode)) return;

    return item.setFlag(MODULE_ID, "state", { mode, values: state.values });

}


/** Back to the start: empty (except resources that keep) and the first mode. */
export async function resetState(item, set, { all = false } = {}) {

    const state = stateOf(item, set);

    const values = {};

    for (const r of set.resources) values[r.id] = (r.keep && !all) ? state.values[r.id] : 0;

    return item.setFlag(MODULE_ID, "state", { mode: set.modes[0]?.id ?? "", values });

}


/** When a combat ends, the GM resets the weapons of everyone who was in it. */
export function registerResourceHooks(movesetFor) {

    Hooks.on("deleteCombat", async combat => {

        if (!game.user.isActiveGM) return;

        for (const combatant of combat.combatants) {

            for (const item of combatant.actor?.items ?? []) {

                if (item.type !== "weapon" || !item.getFlag(MODULE_ID, "state")) continue;

                const set = movesetFor(item);

                if (set && hasState(set)) await resetState(item, set);

            }

        }

    });

}
