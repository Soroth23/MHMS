import { MODULE_ID, ECONOMY_KINDS, MOVE_ROLES } from "./constants.mjs";
import { DEFAULT_MOVESETS } from "./default-movesets.mjs";


/**
 * The world's move sets. The GM's own and edited ones are kept in a world setting,
 * { [key]: set }: an edited built-in set keeps its key (so weapons using it keep
 * working), and resetting it removes the copy.
 */
const SETTING = "movesets";

/** Roles in the order a set lists them. */
const ROLE_ORDER = Object.keys(MOVE_ROLES);


export function registerMovesetSetting() {

    game.settings.register(MODULE_ID, SETTING, {
        scope: "world",
        config: false,
        type: Object,
        default: {},
        onChange: () => {

            for (const app of foundry.applications.instances.values()) {

                if (app.rendered && app.options?.classes?.includes("wms-move-bar")) app.render();

            }

        }
    });

}


/** One move with every field there. */
export function normalizeMove(move = {}) {

    const cost = {};

    for (const kind of ECONOMY_KINDS) cost[kind] = Math.max(0, Math.round(Number(move.cost?.[kind]) || 0));

    const role = MOVE_ROLES[move.role] ? move.role : "utility";

    return {
        id: move.id || foundry.utils.randomID(8),
        name: move.name ?? "",
        icon: move.icon || MOVE_ROLES[role].icon,
        role,
        cost,
        attack: move.attack !== false,
        attackBonus: String(move.attackBonus ?? "").trim(),
        damage: String(move.damage ?? "").trim(),
        damageType: move.damageType ?? "",
        save: {
            ability: move.save?.ability ?? "",
            dc: String(move.save?.dc ?? "").trim(),
            onSave: move.save?.onSave === "half" ? "half" : "none"
        },
        condition: move.condition ?? "",
        move: Math.max(0, Number(move.move) || 0),
        range: move.range ?? "",
        area: move.area ?? "",
        trigger: move.trigger ?? "",
        effect: move.effect ?? "",
        description: move.description ?? "",
        // Weapon resources and modes (see resources.mjs).
        mode: move.mode ?? "",
        switchTo: move.switchTo ?? "",
        gain: Object.fromEntries(Object.entries(move.gain ?? {})
            .map(([id, f]) => [id, String(f ?? "").trim()]).filter(([, f]) => f && f !== "0")),
        spend: Object.fromEntries(Object.entries(move.spend ?? {})
            .map(([id, n]) => [id, Math.max(0, Math.round(Number(n) || 0))]).filter(([, n]) => n > 0)),
        spendAll: { id: move.spendAll?.id ?? "", min: Math.max(0, Math.round(Number(move.spendAll?.min) || 0)) }
    };

}


/** A resource id from its name: "Edge Energy" → "edgeEnergy". */
export function resourceId(label, taken = []) {

    const base = String(label ?? "").trim().toLowerCase()
        .replace(/[^a-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : "")) || "resource";

    let id = base;

    for (let n = 2; taken.includes(id); n++) id = `${base}${n}`;

    return id;

}


function normalizeList(list, extra) {

    const seen = [];

    return (list ?? []).filter(Boolean).map(entry => {

        const label = String(entry.label ?? "").trim();

        const id = entry.id && !seen.includes(entry.id) ? entry.id : resourceId(label, seen);

        seen.push(id);

        return { id, label, ...extra(entry) };

    });

}


/** A set in one shape. Moves keep the order given (the editor's arrows set it). */
export function normalizeMoveset(set = {}) {

    const resources = normalizeList(set.resources, r => ({
        max: Math.clamp(Math.round(Number(r.max) || 0), 1, 20),
        icon: r.icon || "fa-solid fa-bolt",
        keep: !!r.keep
    }));

    const modes = normalizeList(set.modes, () => ({}));

    const ids = resources.map(r => r.id);

    const modeIds = modes.map(m => m.id);

    const moves = (set.moves ?? []).filter(Boolean).map(normalizeMove).map(move => {

        // Drop anything about resources or modes the set doesn't have (any more).
        for (const field of ["gain", "spend"]) {

            for (const id of Object.keys(move[field])) if (!ids.includes(id)) delete move[field][id];

        }

        if (!ids.includes(move.spendAll.id)) move.spendAll = { id: "", min: 0 };

        if (!modeIds.includes(move.mode)) move.mode = "";

        if (!modeIds.includes(move.switchTo)) move.switchTo = "";

        return move;

    });

    return {
        label: set.label ?? "",
        baseItems: [...new Set((set.baseItems ?? []).map(String).filter(Boolean))],
        resources,
        modes,
        moves
    };

}


export function customMovesets() {

    try { return game.settings.get(MODULE_ID, SETTING) ?? {}; } catch { return {}; }

}


/** Every set: built-in (or the GM's edited copy), then the GM's own. { label, baseItems, moves, builtIn, edited }. */
export function allMovesets() {

    const custom = customMovesets();

    const all = {};

    for (const [key, set] of Object.entries(DEFAULT_MOVESETS)) {

        all[key] = { ...normalizeMoveset(custom[key] ?? set), builtIn: true, edited: !!custom[key] };

    }

    for (const [key, set] of Object.entries(custom)) {

        if (!DEFAULT_MOVESETS[key] && set) all[key] = { ...normalizeMoveset(set), builtIn: false, edited: false };

    }

    return all;

}


export function getMoveset(key) {

    return key ? allMovesets()[key] ?? null : null;

}


/** [[key, set], ...] by name. */
export function sortedMovesets(sets = allMovesets()) {

    const name = set => game.i18n.localize(set.label ?? "");

    return Object.entries(sets).sort(([, a], [, b]) => name(a).localeCompare(name(b)));

}


/** Moves grouped for display: light, heavy, utility, reaction, signature. */
export function sortMoves(moves) {

    return [...moves].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

}


export async function saveMoveset(key, set) {

    const custom = foundry.utils.deepClone(customMovesets());

    custom[key] = normalizeMoveset(set);

    return game.settings.set(MODULE_ID, SETTING, custom);

}


export async function removeMoveset(key) {

    const custom = foundry.utils.deepClone(customMovesets());

    delete custom[key];

    return game.settings.set(MODULE_ID, SETTING, custom);

}


export function isBuiltIn(key) {

    return !!DEFAULT_MOVESETS[key];

}


/* -------------------------------------------- */
/*  Which set a weapon uses                     */
/* -------------------------------------------- */

/**
 * A weapon's choice is kept in `flags.weapon-movesets-5e.moveset`:
 *   unset or ""   automatic: the set whose base weapons include this one's
 *   "none"        no moves
 *   anything else the key of a set
 */
export function chosenKey(item) {

    return item?.getFlag(MODULE_ID, "moveset") ?? "";

}


/** The key of the set a weapon uses now, or null. */
export function movesetKeyFor(item, sets = allMovesets()) {

    const chosen = chosenKey(item);

    if (chosen === "none") return null;

    if (chosen && sets[chosen]) return chosen;

    const base = item?.system?.type?.baseItem;

    if (!base) return null;

    return Object.entries(sets).find(([, set]) => set.baseItems.includes(base))?.[0] ?? null;

}


export function movesetFor(item) {

    const sets = allMovesets();

    const key = movesetKeyFor(item, sets);

    return key ? { key, ...sets[key] } : null;

}


export async function chooseMoveset(item, key) {

    if (!item?.isOwner) return;

    return key ? item.setFlag(MODULE_ID, "moveset", key) : item.unsetFlag(MODULE_ID, "moveset");

}


/** Weapons in the world (sidebar and on actors) set to a set by hand. */
export function weaponsChoosing(key) {

    const items = [...game.items, ...game.actors.contents.flatMap(a => a.items.contents)];

    return items.filter(i => i.type === "weapon" && chosenKey(i) === key);

}
