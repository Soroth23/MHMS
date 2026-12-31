import { MODULE_ID, path, ECONOMY, ECONOMY_KINDS, MOVE_ROLES, ON_SAVE } from "./constants.mjs";
import {
    allMovesets, sortedMovesets, getMoveset, normalizeMoveset, normalizeMove,
    saveMoveset, removeMoveset, isBuiltIn, weaponsChoosing, resourceId
} from "./movesets.mjs";
import { costLabel } from "./economy.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;


/** Fields holding a roll formula (checked on Save). */
const FORMULA_FIELDS = ["attackBonus", "damage", "save.dc"];

/** Icons offered for a new resource. */
const RESOURCE_ICON = "fa-solid fa-bolt";

/** Stand-ins so formulas can be checked without a character. */
const TEST_DATA = { damage: "1d8", mod: 3, prof: 2, magic: 0 };


function validFormula(formula) {

    try {

        const text = formula.replace(/@[\w.]+/g, match => (match.slice(1) in TEST_DATA ? String(TEST_DATA[match.slice(1)]) : "1"));

        return Roll.validate(text);

    } catch {

        return false;

    }

}


/**
 * The GM's editor: change the built-in move sets or make new ones. Changes go to a
 * working copy and are kept with Save (in a world setting, see movesets.mjs).
 */
export class MovesetEditor extends HandlebarsApplicationMixin(ApplicationV2) {

    static DEFAULT_OPTIONS = {

        id: "wms-moveset-editor",

        classes: ["wms-editor"],

        window: {
            title: "WMS.EDITOR.TITLE",
            icon: "fa-solid fa-pen-ruler",
            resizable: true
        },

        position: { width: 1000, height: 780 },

        actions: {
            selectSet: MovesetEditor.#onSelectSet,
            newSet: MovesetEditor.#onNewSet,
            duplicateSet: MovesetEditor.#onDuplicateSet,
            deleteSet: MovesetEditor.#onDeleteSet,
            resetSet: MovesetEditor.#onResetSet,
            exportSet: MovesetEditor.#onExportSet,
            importSet: MovesetEditor.#onImportSet,
            addMove: MovesetEditor.#onAddMove,
            deleteMove: MovesetEditor.#onDeleteMove,
            shiftMove: MovesetEditor.#onShiftMove,
            pickIcon: MovesetEditor.#onPickIcon,
            addResource: MovesetEditor.#onAddResource,
            removeResource: MovesetEditor.#onRemoveResource,
            addMode: MovesetEditor.#onAddMode,
            removeMode: MovesetEditor.#onRemoveMode,
            revert: MovesetEditor.#onRevert,
            save: MovesetEditor.#onSave
        }

    };


    static PARTS = {
        body: { template: path("templates/editor.hbs"), scrollable: [".wms-ed-list", ".wms-ed-main"] }
    };


    static open(key = null) {

        if (!game.user.isGM) return null;

        const app = foundry.applications.instances.get("wms-moveset-editor") ?? new MovesetEditor();

        if (key && key !== app.key) app.#load(key);

        else if (!app.key) app.#load(sortedMovesets()[0]?.[0] ?? null);

        app.render({ force: true });

        app.bringToFront?.();

        return app;

    }


    key = null;

    draft = null;

    isNew = false;

    dirty = false;


    #load(key) {

        const set = getMoveset(key);

        this.key = set ? key : null;

        this.isNew = false;

        this.dirty = false;

        this.draft = set ? foundry.utils.deepClone(normalizeMoveset(set)) : null;

        // Built-in names are translation keys: edit them as the words they show.
        if (this.draft) this.draft.label = game.i18n.localize(this.draft.label);

    }


    async #okToLeave() {

        if (!this.dirty) return true;

        return DialogV2.confirm({
            window: { title: "WMS.EDITOR.DISCARD.TITLE" },
            content: `<p>${game.i18n.localize("WMS.EDITOR.DISCARD.BODY")}</p>`
        });

    }


    async _prepareContext(options) {

        const context = await super._prepareContext(options);

        const i18n = game.i18n;

        context.sets = sortedMovesets().map(([key, set]) => ({
            key,
            label: i18n.localize(set.label) || key,
            tag: i18n.localize(set.builtIn ? (set.edited ? "WMS.EDITOR.TAGS.EDITED" : "WMS.EDITOR.TAGS.BUILT_IN") : "WMS.EDITOR.TAGS.CUSTOM"),
            count: set.moves.length,
            selected: key === this.key
        }));

        if (this.isNew && this.draft) context.sets.push({
            key: this.key, label: this.draft.label || i18n.localize("WMS.EDITOR.UNNAMED"),
            tag: i18n.localize("WMS.EDITOR.TAGS.UNSAVED"), count: this.draft.moves.length, selected: true
        });

        context.dirty = this.dirty;

        context.roles = Object.entries(MOVE_ROLES).map(([value, r]) => ({ value, label: i18n.localize(r.label) }));

        const draft = this.draft;

        if (!draft) return context;

        const stored = this.isNew ? null : getMoveset(this.key);

        const abilities = Object.entries(CONFIG.DND5E?.abilities ?? {}).map(([value, a]) => ({ value, label: i18n.localize(a.label) }));

        const conditions = CONFIG.statusEffects
            .filter(s => s.id)
            .map(s => ({ value: s.id, label: i18n.localize(s.name ?? s.label ?? s.id) }))
            .sort((a, b) => a.label.localeCompare(b.label));

        const damageTypes = Object.entries(CONFIG.DND5E?.damageTypes ?? {}).map(([value, d]) => ({ value, label: i18n.localize(d.label) }));

        const select = (list, current) => list.map(o => ({ ...o, selected: o.value === current }));

        const baseWeapons = Object.keys(CONFIG.DND5E?.weaponIds ?? {}).sort();

        const resources = draft.resources ?? [];

        const modes = draft.modes ?? [];

        const modeOptions = (current, blank) => select([{ value: "", label: i18n.localize(blank) }, ...modes.map(m => ({ value: m.id, label: m.label || m.id }))], current);

        context.draft = {
            ...draft,
            key: this.key,
            builtIn: !!stored?.builtIn,
            edited: !!stored?.edited,
            isNew: this.isNew,
            baseItemsText: draft.baseItems.join(", "),
            unknownBases: draft.baseItems.filter(b => baseWeapons.length && !baseWeapons.includes(b)),
            usedBy: this.isNew ? 0 : weaponsChoosing(this.key).length,
            resources: resources.map((r, index) => ({ ...r, index })),
            modes: modes.map((m, index) => ({ ...m, index })),
            hasState: !!(resources.length || modes.length),
            moves: draft.moves.map((move, index) => ({
                ...move,
                index,
                first: index === 0,
                last: index === draft.moves.length - 1,
                costText: costLabel(move.cost),
                costs: ECONOMY_KINDS.map(kind => ({ kind, value: move.cost[kind], label: i18n.localize(ECONOMY[kind].label) })),
                roles: select(context.roles, move.role),
                abilities: select([{ value: "", label: i18n.localize("WMS.EDITOR.NO_SAVE") }, ...abilities], move.save.ability),
                onSaves: select(Object.entries(ON_SAVE).map(([value, label]) => ({ value, label: i18n.localize(label) })), move.save.onSave),
                conditions: select([{ value: "", label: i18n.localize("WMS.EDITOR.NO_CONDITION") }, ...conditions], move.condition),
                damageTypes: select([{ value: "", label: i18n.localize("WMS.EDITOR.WEAPON_TYPE") }, ...damageTypes], move.damageType),
                modeOptions: modeOptions(move.mode ?? "", "WMS.EDITOR.ANY_MODE"),
                switchOptions: modeOptions(move.switchTo ?? "", "WMS.EDITOR.NO_SWITCH"),
                resourceRows: resources.map(r => ({
                    id: r.id,
                    label: r.label || r.id,
                    gain: move.gain?.[r.id] ?? "",
                    spend: move.spend?.[r.id] ?? 0
                })),
                spendAllOptions: select([{ value: "", label: i18n.localize("WMS.EDITOR.NO_SPEND_ALL") }, ...resources.map(r => ({ value: r.id, label: r.label || r.id }))], move.spendAll?.id ?? ""),
                spendAllMin: move.spendAll?.min ?? 0
            }))
        };

        context.baseWeapons = baseWeapons.join(", ");

        return context;

    }


    _onFirstRender(context, options) {

        super._onFirstRender(context, options);

        // Typing changes the working copy straight away, without redrawing.
        const read = event => {

            const input = event.target.closest("[data-field]");

            if (!input || !this.draft) return;

            const field = input.dataset.field;

            let value = input.type === "checkbox" ? input.checked : input.value;

            if (input.dataset.dtype === "Number") value = value === "" ? 0 : Number(value) || 0;

            if (field === "baseItems") value = value.split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

            const index = input.dataset.move;

            const target = index !== undefined ? this.draft.moves[Number(index)] : this.draft;

            if (!target) return;

            foundry.utils.setProperty(target, field, value);

            if (!this.dirty) {

                this.dirty = true;

                this.element.querySelector(".wms-ed-save")?.removeAttribute("disabled");

                this.element.querySelector(".wms-ed-revert")?.removeAttribute("disabled");

                this.element.querySelector(".wms-ed-unsaved")?.classList.add("shown");

            }

            if (event.type === "change" && input.dataset.rerender) this.render();

        };

        this.element.addEventListener("input", read);

        this.element.addEventListener("change", read);

    }


    async close(options = {}) {

        if (!(await this.#okToLeave())) return this;

        this.dirty = false;

        return super.close(options);

    }


    #changed() {

        this.dirty = true;

        this.render();

    }


    #startNew(draft) {

        this.key = `custom-${foundry.utils.randomID(8)}`;

        this.isNew = true;

        this.dirty = true;

        this.draft = normalizeMoveset(draft);

        this.render();

    }


    /* ---------------------------------------- */
    /*  Sets                                    */
    /* ---------------------------------------- */

    static async #onSelectSet(event, target) {

        const key = target.dataset.key;

        if (key === this.key || !(await this.#okToLeave())) return;

        this.#load(key);

        this.render();

    }


    static async #onNewSet() {

        if (!(await this.#okToLeave())) return;

        const name = role => game.i18n.localize(MOVE_ROLES[role].label);

        this.#startNew({
            label: game.i18n.localize("WMS.EDITOR.NEW_NAME"),
            baseItems: [],
            moves: [
                newMove("light", { name: name("light"), damage: "@damage + @mod" }),
                newMove("heavy", { name: name("heavy"), damage: "@damage + 1d8 + @mod" }),
                newMove("utility", { name: name("utility"), attack: false, cost: { action: 0, bonus: 1, reaction: 0 } }),
                newMove("reaction", { name: name("reaction"), attack: false }),
                newMove("signature", { name: name("signature"), damage: "@damage + 3d8 + @mod" })
            ]
        });

    }


    static #onDuplicateSet() {

        if (!this.draft) return;

        const copy = foundry.utils.deepClone(this.draft);

        copy.label = game.i18n.format("WMS.EDITOR.COPY_NAME", { name: copy.label });

        // A copy shouldn't take the original's weapons.
        copy.baseItems = [];

        copy.moves.forEach(m => { m.id = foundry.utils.randomID(8); });

        this.#startNew(copy);

    }


    static async #onDeleteSet() {

        if (!this.draft) return;

        if (this.isNew) {

            this.dirty = false;

            this.#load(sortedMovesets()[0]?.[0] ?? null);

            return this.render();

        }

        if (isBuiltIn(this.key)) return;

        const used = weaponsChoosing(this.key).length;

        const ok = await DialogV2.confirm({
            window: { title: "WMS.EDITOR.DELETE.TITLE" },
            content: `<p>${game.i18n.format("WMS.EDITOR.DELETE.BODY", { name: foundry.utils.escapeHTML(this.draft.label) })}</p>`
                + (used ? `<p>${game.i18n.format("WMS.EDITOR.DELETE.USED", { count: used })}</p>` : "")
        });

        if (!ok) return;

        await removeMoveset(this.key);

        this.dirty = false;

        this.#load(sortedMovesets()[0]?.[0] ?? null);

        this.render();

    }


    static async #onResetSet() {

        if (!isBuiltIn(this.key)) return;

        const ok = await DialogV2.confirm({
            window: { title: "WMS.EDITOR.RESET.TITLE" },
            content: `<p>${game.i18n.format("WMS.EDITOR.RESET.BODY", { name: foundry.utils.escapeHTML(this.draft?.label ?? "") })}</p>`
        });

        if (!ok) return;

        await removeMoveset(this.key);

        this.#load(this.key);

        this.render();

    }


    /** Save the set as a .json file, to share or back up. */
    static #onExportSet() {

        if (!this.draft) return;

        const name = (this.draft.label || "moveset").replace(/[^\p{L}\p{N}_-]+/gu, "-");

        foundry.utils.saveDataToFile(JSON.stringify({ [MODULE_ID]: 1, set: this.draft }, null, 2), "application/json", `moveset-${name}.json`);

    }


    /** Load a set from a .json file as a new one. */
    static async #onImportSet() {

        if (!(await this.#okToLeave())) return;

        const input = document.createElement("input");

        input.type = "file";

        input.accept = ".json,application/json";

        input.addEventListener("change", async () => {

            const file = input.files?.[0];

            if (!file) return;

            try {

                const json = JSON.parse(await file.text());

                const set = json?.set ?? json;

                if (!Array.isArray(set?.moves)) throw new Error("no moves");

                this.#startNew(set);

            } catch (err) {

                console.warn(`${MODULE_ID} | Couldn't import a move set`, err);

                ui.notifications.error(game.i18n.localize("WMS.EDITOR.IMPORT_FAILED"));

            }

        });

        input.click();

    }


    static #onRevert() {

        if (this.isNew) return MovesetEditor.#onDeleteSet.call(this);

        this.#load(this.key);

        this.render();

    }


    static async #onSave() {

        if (!this.draft) return;

        const i18n = game.i18n;

        const draft = normalizeMoveset(foundry.utils.deepClone(this.draft));

        draft.label = draft.label.trim() || i18n.localize("WMS.EDITOR.UNNAMED");

        const broken = [];

        for (const move of draft.moves) {

            move.name = move.name.trim() || i18n.localize("WMS.EDITOR.UNNAMED_MOVE");

            for (const field of FORMULA_FIELDS) {

                const formula = String(foundry.utils.getProperty(move, field) ?? "").trim();

                if (formula && !validFormula(formula)) broken.push(`${move.name}: ${formula}`);

            }

        }

        if (broken.length) ui.notifications.warn(i18n.format("WMS.EDITOR.BAD_FORMULA", { list: broken.join("; ") }));

        // Another set already claiming a base weapon: the first by name wins, so say so.
        const clashes = [];

        for (const [key, set] of Object.entries(allMovesets())) {

            if (key === this.key) continue;

            for (const base of draft.baseItems) if (set.baseItems.includes(base)) clashes.push(`${base} (${i18n.localize(set.label)})`);

        }

        if (clashes.length) ui.notifications.warn(i18n.format("WMS.EDITOR.BASE_CLASH", { list: clashes.join(", ") }));

        await saveMoveset(this.key, draft);

        this.isNew = false;

        this.dirty = false;

        this.draft = foundry.utils.deepClone(draft);

        ui.notifications.info(i18n.format("WMS.EDITOR.SAVED", { name: draft.label }));

        this.render();

    }


    /* ---------------------------------------- */
    /*  Moves                                   */
    /* ---------------------------------------- */

    static #onAddMove(event, target) {

        if (!this.draft) return;

        const role = MOVE_ROLES[target.dataset.role] ? target.dataset.role : "utility";

        this.draft.moves.push(newMove(role, { name: game.i18n.localize(MOVE_ROLES[role].label) }));

        this.#changed();

    }


    static async #onPickIcon(event, target) {

        const index = Number(target.closest("[data-move-index]")?.dataset.moveIndex);

        const move = this.draft?.moves[index];

        if (!move) return;

        const icon = await DialogV2.prompt({
            window: { title: "WMS.EDITOR.ICON.TITLE" },
            content: `<p>${game.i18n.localize("WMS.EDITOR.ICON.HINT")}</p>
                <input type="text" name="icon" value="${foundry.utils.escapeHTML(move.icon)}" autofocus>`,
            ok: { callback: (event, button) => button.form.elements.icon.value.trim() }
        }).catch(() => null);

        if (!icon || this.draft?.moves[index] !== move) return;

        move.icon = icon;

        this.#changed();

    }


    /* ---------------------------------------- */
    /*  Resources and modes                     */
    /* ---------------------------------------- */

    static #onAddResource() {

        if (!this.draft) return;

        const label = game.i18n.localize("WMS.EDITOR.RESOURCES.NEW");

        this.draft.resources ??= [];

        const id = resourceId(label, this.draft.resources.map(r => r.id));

        this.draft.resources.push({ id, label, max: 3, icon: RESOURCE_ICON, keep: false });

        this.#changed();

    }


    static #onRemoveResource(event, target) {

        const index = Number(target.dataset.index);

        if (!this.draft?.resources?.[index]) return;

        this.draft.resources.splice(index, 1);

        // Moves lose what they did with it.
        this.draft = normalizeMoveset(this.draft);

        this.#changed();

    }


    static #onAddMode() {

        if (!this.draft) return;

        this.draft.modes ??= [];

        // A set with modes gets two to start with.
        const names = this.draft.modes.length ? [game.i18n.localize("WMS.EDITOR.MODES.NEW")]
            : [game.i18n.localize("WMS.EDITOR.MODES.FIRST"), game.i18n.localize("WMS.EDITOR.MODES.SECOND")];

        for (const label of names) {

            this.draft.modes.push({ id: resourceId(label, this.draft.modes.map(m => m.id)), label });

        }

        this.#changed();

    }


    static #onRemoveMode(event, target) {

        const index = Number(target.dataset.index);

        if (!this.draft?.modes?.[index]) return;

        this.draft.modes.splice(index, 1);

        this.draft = normalizeMoveset(this.draft);

        this.#changed();

    }


    static async #onDeleteMove(event, target) {

        const index = Number(target.closest("[data-move-index]")?.dataset.moveIndex);

        const move = this.draft?.moves[index];

        if (!move) return;

        const ok = await DialogV2.confirm({
            window: { title: "WMS.EDITOR.DELETE_MOVE.TITLE" },
            content: `<p>${game.i18n.format("WMS.EDITOR.DELETE_MOVE.BODY", { name: foundry.utils.escapeHTML(move.name) })}</p>`
        });

        if (!ok) return;

        this.draft.moves.splice(index, 1);

        this.#changed();

    }


    static #onShiftMove(event, target) {

        const index = Number(target.closest("[data-move-index]")?.dataset.moveIndex);

        const to = index + (target.dataset.dir === "up" ? -1 : 1);

        const moves = this.draft?.moves;

        if (!moves?.[index] || !moves[to]) return;

        [moves[index], moves[to]] = [moves[to], moves[index]];

        this.#changed();

    }

}


const DEFAULT_COSTS = {
    light: { action: 1 },
    heavy: { action: 2 },
    utility: { action: 1 },
    reaction: { reaction: 1 },
    signature: { action: 3 }
};


function newMove(role, data = {}) {

    return normalizeMove({
        role,
        icon: MOVE_ROLES[role].icon,
        attack: true,
        ...data,
        cost: { action: 0, bonus: 0, reaction: 0, ...DEFAULT_COSTS[role], ...(data.cost ?? {}) }
    });

}


/** Configure Settings → "Edit move sets". */
class MovesetEditorMenu extends ApplicationV2 {

    async render() {

        MovesetEditor.open();

        return this;

    }

}


export function registerEditorMenu() {

    game.settings.registerMenu(MODULE_ID, "editor", {
        name: "WMS.EDITOR.MENU.NAME",
        label: "WMS.EDITOR.MENU.LABEL",
        hint: "WMS.EDITOR.MENU.HINT",
        icon: "fa-solid fa-pen-ruler",
        type: MovesetEditorMenu,
        restricted: true
    });

}
