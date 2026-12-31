import { MODULE_ID, path, ECONOMY, ECONOMY_KINDS, MOVE_ROLES } from "./constants.mjs";
import { allMovesets, sortedMovesets, movesetKeyFor, movesetFor, chosenKey, chooseMoveset, sortMoves } from "./movesets.mjs";
import { costOf, combatantFor, economyOf, shortfall } from "./economy.mjs";
import { useMove, moveSummary } from "./use-move.mjs";
import { stateOf, hasState, blockedReason, setResource, setMode, resetState } from "./resources.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;


/**
 * The Move Bar: one window per actor with what it has left this turn and every
 * weapon's moves. Click a move to use it (Alt: advantage, Ctrl: disadvantage).
 */
export class MoveBar extends HandlebarsApplicationMixin(ApplicationV2) {

    static DEFAULT_OPTIONS = {

        classes: ["wms-move-bar"],

        window: {
            icon: "fa-solid fa-khanda",
            resizable: true
        },

        position: { width: 460, height: 620 },

        actions: {
            useMove: MoveBar.#onUseMove,
            editSets: MoveBar.#onEditSets,
            toggleUnequipped: MoveBar.#onToggleUnequipped,
            setMode: MoveBar.#onSetMode,
            setResource: MoveBar.#onSetResource,
            resetWeapon: MoveBar.#onResetWeapon
        }

    };


    static PARTS = {
        body: { template: path("templates/move-bar.hbs"), scrollable: [".wms-bar-weapons"] }
    };


    /** Open (or bring up) the bar for an actor. */
    static open(actor) {

        if (!actor) return ui.notifications.warn(game.i18n.localize("WMS.NOTIFY.NO_ACTOR"));

        const id = `wms-move-bar-${actor.uuid.replace(/[^\w-]/g, "-")}`;

        const app = foundry.applications.instances.get(id) ?? new MoveBar({ id, actor });

        app.render({ force: true });

        app.bringToFront?.();

        return app;

    }


    /** The actor of the controlled token, or the user's own character. */
    static openForSelection() {

        const actor = canvas?.tokens?.controlled[0]?.actor ?? game.user.character;

        return MoveBar.open(actor);

    }


    constructor({ actor, ...options } = {}) {

        super(options);

        this.actor = actor;

    }


    /** Unequipped weapons are folded away unless asked for. */
    showUnequipped = false;


    get title() {

        return game.i18n.format("WMS.BAR.TITLE", { name: this.actor?.name ?? "" });

    }


    async _prepareContext(options) {

        const context = await super._prepareContext(options);

        const actor = this.actor;

        const i18n = game.i18n;

        const combatant = combatantFor(actor);

        const economy = combatant ? economyOf(combatant) : null;

        context.inCombat = !!combatant;

        context.economy = economy ? ECONOMY_KINDS.map(kind => ({
            kind,
            label: i18n.localize(ECONOMY[kind].label),
            icon: ECONOMY[kind].icon,
            left: economy[kind].left,
            max: economy[kind].max,
            pips: Array.from({ length: economy[kind].max }, (_, i) => ({ full: i < economy[kind].left }))
        })) : [];

        const sets = allMovesets();

        const setOptions = sortedMovesets(sets).map(([key, set]) => ({ key, label: i18n.localize(set.label) || key }));

        const weapons = actor.itemTypes?.weapon ?? actor.items.filter(i => i.type === "weapon");

        const shown = weapons
            .filter(item => this.showUnequipped || item.system.equipped)
            .sort((a, b) => (Number(!!b.system.equipped) - Number(!!a.system.equipped)) || a.name.localeCompare(b.name));

        context.hiddenCount = weapons.length - shown.length;

        context.showUnequipped = this.showUnequipped;

        context.isGM = game.user.isGM;

        context.canEdit = actor.isOwner;

        context.weapons = shown.map(item => {

            const key = movesetKeyFor(item, sets);

            const set = key ? sets[key] : null;

            const chosen = chosenKey(item);

            const autoKey = chosen ? null : key;

            const state = set && hasState(set) ? stateOf(item, set) : null;

            const modeLabel = id => set.modes.find(m => m.id === id)?.label ?? id;

            // Moves for the mode the weapon is in come first.
            const ordered = set ? sortMoves(set.moves) : [];

            if (state?.mode) ordered.sort((a, b) => Number(!!a.mode && a.mode !== state.mode) - Number(!!b.mode && b.mode !== state.mode));

            return {
                id: item.id,
                name: item.name,
                img: item.img,
                equipped: !!item.system.equipped,
                setLabel: set ? i18n.localize(set.label) : null,
                state: state ? {
                    modes: set.modes.map(m => ({ id: m.id, label: m.label, active: m.id === state.mode })),
                    resources: set.resources.map(r => ({
                        id: r.id,
                        label: r.label,
                        icon: r.icon,
                        value: state.values[r.id],
                        max: r.max,
                        pips: Array.from({ length: r.max }, (_, i) => ({ index: i, full: i < state.values[r.id] }))
                    }))
                } : null,
                options: [
                    { key: "", label: autoKey ? i18n.format("WMS.BAR.AUTO_SET", { name: i18n.localize(sets[autoKey].label) }) : i18n.localize("WMS.BAR.AUTO_NONE"), selected: !chosen },
                    ...setOptions.map(o => ({ ...o, selected: chosen === o.key })),
                    { key: "none", label: i18n.localize("WMS.BAR.NO_SET"), selected: chosen === "none" }
                ],
                moves: ordered.map(move => {

                    const cost = costOf(move);

                    const blocked = state ? blockedReason(set, state, move) : null;

                    const otherMode = !!(state && move.mode && move.mode !== state.mode);

                    return {
                        id: move.id,
                        name: move.name,
                        icon: move.icon,
                        role: move.role,
                        roleLabel: i18n.localize(MOVE_ROLES[move.role].label),
                        chips: ECONOMY_KINDS.filter(k => cost[k]).map(k => ({ kind: k, count: cost[k], label: i18n.localize(ECONOMY[k].short) })),
                        free: !ECONOMY_KINDS.some(k => cost[k]),
                        summary: moveSummary(actor, item, move, state),
                        tooltip: (blocked ? `<strong>${foundry.utils.escapeHTML(blocked)}</strong><br>` : "") + tooltipFor(move),
                        modeTag: move.mode ? modeLabel(move.mode) : null,
                        resourceChips: state ? resourceChips(set, move) : [],
                        otherMode,
                        short: !!blocked || (combatant ? shortfall(combatant, cost).length > 0 : false)
                    };

                })
            };

        });

        return context;

    }


    _onRender(context, options) {

        super._onRender(context, options);

        this.element.querySelectorAll("select[data-moveset-for]").forEach(select => {

            select.addEventListener("change", async () => {

                const item = this.actor.items.get(select.dataset.movesetFor);

                await chooseMoveset(item, select.value);

                this.render();

            });

        });

    }


    static #onUseMove(event, target) {

        const item = this.actor.items.get(target.closest("[data-weapon-id]")?.dataset.weaponId);

        if (!item) return;

        useMove(this.actor, item, target.dataset.moveId, { event });

    }


    /** The weapon a control in the bar belongs to, and its set. */
    #weaponOf(target) {

        const item = this.actor.items.get(target.closest("[data-weapon-id]")?.dataset.weaponId);

        const set = item ? movesetFor(item) : null;

        return item?.isOwner && set ? { item, set } : null;

    }


    /** Switching mode by hand (to fix a mistake: moves switch it themselves). */
    static async #onSetMode(event, target) {

        const found = this.#weaponOf(target);

        if (found) await setMode(found.item, found.set, target.dataset.mode);

    }


    /** Click a pip to set the count; click the last full one to empty it. */
    static async #onSetResource(event, target) {

        const found = this.#weaponOf(target);

        if (!found) return;

        const index = Number(target.dataset.index);

        const value = stateOf(found.item, found.set).values[target.dataset.resource] ?? 0;

        await setResource(found.item, found.set, target.dataset.resource, index + 1 === value ? index : index + 1);

    }


    static async #onResetWeapon(event, target) {

        const found = this.#weaponOf(target);

        if (found) await resetState(found.item, found.set, { all: true });

    }


    static #onEditSets() {

        game.modules.get(MODULE_ID)?.api?.openEditor();

    }


    static #onToggleUnequipped() {

        this.showUnequipped = !this.showUnequipped;

        this.render();

    }

}


/** Small chips for what a move does with the weapon's resources: "+1 Energy", "−2 Phials", "All Charge". */
function resourceChips(set, move) {

    const label = id => set.resources.find(r => r.id === id)?.label ?? id;

    const chips = [];

    for (const [id, n] of Object.entries(move.spend)) chips.push({ text: `−${n} ${label(id)}`, kind: "spend" });

    if (move.spendAll.id) chips.push({ text: game.i18n.format("WMS.BAR.SPEND_ALL", { resource: label(move.spendAll.id) }), kind: "spend" });

    for (const [id, f] of Object.entries(move.gain)) chips.push({ text: `+${/^\d+$/.test(f) ? f : "?"} ${label(id)}`, kind: "gain" });

    if (move.switchTo) chips.push({ text: `→ ${set.modes.find(m => m.id === move.switchTo)?.label ?? move.switchTo}`, kind: "mode" });

    return chips;

}


/** The hover text for a move: its trigger, description and effect. */
function tooltipFor(move) {

    const esc = foundry.utils.escapeHTML;

    const lines = [];

    if (move.trigger) lines.push(`<strong>${esc(game.i18n.localize("WMS.CARD.TRIGGER"))}</strong> ${esc(move.trigger)}`);

    if (move.description) lines.push(`<em>${esc(move.description)}</em>`);

    if (move.effect) lines.push(esc(move.effect));

    if (move.area) lines.push(`<i class="fa-solid fa-bullseye"></i> ${esc(move.area)}`);

    return lines.join("<br>");

}


/** Redraw open bars when what they show changes. */
export function registerMoveBarHooks() {

    const redraw = actor => {

        for (const app of foundry.applications.instances.values()) {

            if (!(app instanceof MoveBar) || !app.rendered) continue;

            if (!actor || app.actor === actor || app.actor?.uuid === actor.uuid) app.render();

        }

    };

    Hooks.on("updateCombatant", combatant => redraw(combatant.actor));

    Hooks.on("combatTurnChange", () => redraw(null));

    Hooks.on("combatStart", () => redraw(null));

    Hooks.on("deleteCombat", () => redraw(null));

    Hooks.on("createCombatant", combatant => redraw(combatant.actor));

    Hooks.on("deleteCombatant", combatant => redraw(combatant.actor));

    Hooks.on("updateActor", actor => redraw(actor));

    for (const hook of ["createItem", "updateItem", "deleteItem"]) {

        Hooks.on(hook, item => { if (item.parent) redraw(item.parent); });

    }

}
