import { MODULE_ID, path, ON_SAVE } from "./constants.mjs";
import { movesetFor } from "./movesets.mjs";
import { costOf, costLabel, combatantFor, shortfall, spend } from "./economy.mjs";
import { stateOf, hasState, blockedReason, resourceData, applyResources } from "./resources.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const { DialogV2 } = foundry.applications.api;


/* -------------------------------------------- */
/*  Numbers from the character and weapon       */
/* -------------------------------------------- */

function evaluateNumber(formula, data) {

    const text = String(formula ?? "").trim();

    if (!text) return 0;

    try { return Roll.create(text, data).evaluateSync({ strict: false }).total || 0; } catch { return Number(text) || 0; }

}


/**
 * What a weapon's moves roll with: the actor's roll data, plus
 *   @damage  the weapon's damage dice     @mod    its attack ability's modifier
 *   @prof    proficiency (if proficient)  @magic  its magical bonus
 * and `extra` (a move's @spent and @res.<id>).
 */
export function weaponNumbers(actor, item, extra = {}) {

    const data = foundry.utils.deepClone(item?.getRollData?.() ?? actor.getRollData());

    const sys = item?.system ?? {};

    const ability = item?.abilityMod ?? "str";

    const mod = actor.system.abilities?.[ability]?.mod ?? 0;

    const proficient = Number(sys.proficiencyMultiplier ?? 1) || 0;

    const prof = Math.floor((actor.system.attributes?.prof ?? 0) * proficient);

    const magic = evaluateNumber(sys.magicalBonus, data);

    const base = sys.damage?.base;

    const damage = base?.formula || (base?.denomination ? `${base.number || 1}d${base.denomination}` : "") || "1d4";

    const ranged = sys.attackType === "ranged";

    const bonuses = actor.system.bonuses?.[ranged ? "rwak" : "mwak"] ?? {};

    Object.assign(data, { damage, mod, prof, magic }, extra);

    return {
        data,
        ability,
        // Everything on the to-hit roll except the d20 and the move's own bonus.
        toHit: ["@mod", "@prof", magic ? "@magic" : "", bonuses.attack || ""].filter(Boolean).join(" + "),
        damageBonus: bonuses.damage || "",
        damageType: base?.types?.first?.() ?? [...(base?.types ?? [])][0] ?? "",
        properties: [...(sys.properties ?? [])],
        critAt: Math.min(20, Number(sys.criticalThreshold) || 20)
    };

}


/** "+5", "−1" */
const signed = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);


/** A short summary of a move for its button: to hit, damage, save DC. */
export function moveSummary(actor, item, move, state = null) {

    const n = weaponNumbers(actor, item, state ? resourceData(state, move) : {});

    const parts = [];

    if (move.attack) parts.push(`${signed(evaluateNumber(`${n.toHit}${move.attackBonus ? ` + ${move.attackBonus}` : ""}`, n.data))} ${game.i18n.localize("WMS.CARD.TO_HIT")}`);

    if (move.damage) {

        try {

            parts.push(new Roll(move.damage, n.data).formula);

        } catch {

            parts.push(move.damage);

        }

    }

    if (move.save.ability) parts.push(`${game.i18n.localize("WMS.CARD.DC")} ${saveDC(move, n.data)} ${abilityLabel(move.save.ability)}`);

    return parts.join(" · ");

}


function saveDC(move, data) {

    return evaluateNumber(move.save.dc || "8 + @prof + @mod", data);

}


function abilityLabel(key) {

    const a = CONFIG.DND5E?.abilities?.[key];

    return a ? game.i18n.localize(a.abbreviation ?? a.label) : key;

}


function conditionLabel(id) {

    const status = CONFIG.statusEffects.find(s => s.id === id);

    return status ? game.i18n.localize(status.name ?? status.label ?? id) : id;

}


/* -------------------------------------------- */
/*  Using a move                                */
/* -------------------------------------------- */

/**
 * Use one of a weapon's moves: spend its cost (in combat), roll to hit each target,
 * roll damage, and post the card.
 * @param {Actor} actor
 * @param {Item} item       the weapon
 * @param {string} moveId
 * @param {object} [options]
 * @param {Event} [options.event]   Alt-click: advantage. Ctrl-click: disadvantage.
 */
export async function useMove(actor, item, moveId, { event = null } = {}) {

    const i18n = game.i18n;

    const set = movesetFor(item);

    const move = set?.moves.find(m => m.id === moveId);

    if (!move) return null;

    // The weapon's mode and resources (charges, phials ...).
    const state = stateOf(item, set);

    const blocked = hasState(set) ? blockedReason(set, state, move) : null;

    if (blocked) {

        if (!game.user.isGM) {

            ui.notifications.warn(`${move.name}: ${blocked}`);

            return null;

        }

        const ok = await DialogV2.confirm({
            window: { title: move.name },
            content: `<p>${foundry.utils.escapeHTML(blocked)}</p><p>${i18n.localize("WMS.NOTIFY.GM_ANYWAY")}</p>`
        });

        if (!ok) return null;

    }

    // The action economy.
    const cost = costOf(move);

    const combatant = combatantFor(actor);

    const short = shortfall(combatant, cost);

    if (short.length) {

        const missing = short.map(kind => i18n.localize(`WMS.ECONOMY.${kind.toUpperCase()}_PLURAL`)).join(", ");

        const enforce = game.settings.get(MODULE_ID, "enforce");

        if (enforce && !game.user.isGM) {

            ui.notifications.warn(i18n.format("WMS.NOTIFY.NOT_ENOUGH", { move: move.name, missing }));

            return null;

        }

        const ok = await DialogV2.confirm({
            window: { title: move.name },
            content: `<p>${i18n.format("WMS.NOTIFY.USE_ANYWAY", { missing: foundry.utils.escapeHTML(missing) })}</p>`
        });

        if (!ok) return null;

    }

    const n = weaponNumbers(actor, item, resourceData(state, move));

    const mode = event?.altKey ? "advantage" : (event?.ctrlKey || event?.metaKey) ? "disadvantage" : "normal";

    const d20 = mode === "advantage" ? "2d20kh" : mode === "disadvantage" ? "2d20kl" : "1d20";

    const targets = [...game.user.targets].filter(t => t.actor);

    const rolls = [];

    // Attacks: one roll per target (or one with no target, for the GM to judge).
    const attacks = [];

    if (move.attack) {

        const formula = [d20, n.toHit, move.attackBonus].filter(Boolean).join(" + ");

        for (const token of targets.length ? targets : [null]) {

            const roll = await new Roll(formula, n.data).evaluate();

            rolls.push(roll);

            const natural = roll.dice[0]?.total ?? 0;

            const ac = token?.actor.system.attributes?.ac?.value ?? null;

            const crit = natural >= n.critAt;

            const fumble = natural === 1;

            const hit = token ? !fumble && (crit || roll.total >= ac) : null;

            attacks.push({
                name: token?.name ?? null,
                uuid: token?.actor?.uuid ?? null,
                tokenUuid: token?.document?.uuid ?? null,
                total: roll.total,
                natural,
                ac,
                crit: crit && hit !== false,
                fumble,
                hit,
                result: !token
                    ? (crit ? "crit" : fumble ? "fumble" : "rolled")
                    : (crit && hit ? "crit" : hit ? "hit" : "miss")
            });

        }

    }

    const hits = attacks.filter(a => a.hit !== false);

    // Damage: on a hit, or always for a move with no attack roll.
    let damage = null;

    let critDamage = null;

    const type = move.damageType || n.damageType;

    if (move.damage && (!move.attack || hits.length)) {

        const formula = [move.damage, move.attack && n.damageBonus ? n.damageBonus : ""].filter(Boolean).join(" + ");

        const crits = hits.filter(a => a.crit);

        const allCrit = move.attack && crits.length && crits.length === hits.length;

        const DamageRoll = CONFIG.Dice.DamageRoll ?? Roll;

        const make = isCritical => new DamageRoll(formula, n.data, {
            type, properties: n.properties, isCritical,
            critical: {
                multiplyNumeric: game.settings.get("dnd5e", "criticalDamageModifiers"),
                powerfulCritical: game.settings.get("dnd5e", "criticalDamageMaxDice")
            }
        });

        damage = await make(!!allCrit).evaluate();

        // Some crits and some plain hits: the crits get their own roll, on its own card,
        // so the GM can apply each to the right targets.
        if (crits.length && !allCrit) critDamage = { roll: await make(true).evaluate(), names: crits.map(c => c.name) };

    }

    if (damage) rolls.push(damage);

    // Spend the cost now that the move happened, and the weapon's resources.
    if (combatant) await spend(combatant, cost);

    const resources = await applyResources(item, set, state, move, n.data);

    const dc = move.save.ability ? saveDC(move, n.data) : null;

    const content = await renderTemplate(path("templates/move-card.hbs"), {
        move,
        weapon: item.name,
        img: item.img,
        cost: costLabel(cost),
        mode: mode === "normal" ? null : i18n.localize(`WMS.CARD.${mode.toUpperCase()}`),
        attacks,
        missedAll: move.attack && targets.length && !hits.length,
        damageType: type ? (CONFIG.DND5E?.damageTypes?.[type]?.label ?? type) : "",
        save: dc ? {
            ability: abilityLabel(move.save.ability),
            dc,
            onSave: i18n.localize(ON_SAVE[move.save.onSave])
        } : null,
        condition: move.condition ? conditionLabel(move.condition) : null,
        moveFeet: move.move,
        hasDamage: !!damage,
        critSplit: !!critDamage,
        resourceChanges: resources.changes,
        modeChange: resources.mode,
        spent: (move.spendAll?.id && n.data.spent) ? n.data.spent : null
    });

    const speaker = ChatMessage.getSpeaker({ actor });

    const flags = {
        [MODULE_ID]: {
            actor: actor.uuid,
            item: item.uuid,
            move: move.id,
            save: dc ? { ability: move.save.ability, dc } : null,
            condition: move.condition || null,
            targets: (move.attack ? hits.filter(h => h.uuid).map(h => h.tokenUuid) : targets.map(t => t.document.uuid))
        }
    };

    const message = await ChatMessage.create({ speaker, content, rolls, flags, sound: CONFIG.sounds.dice });

    if (critDamage) {

        await ChatMessage.create({
            speaker,
            content: `<p class="wms-crit-note"><strong>${foundry.utils.escapeHTML(move.name)}</strong>: ${i18n.format("WMS.CARD.CRIT_DAMAGE", { names: foundry.utils.escapeHTML(critDamage.names.join(", ")) })}</p>`,
            rolls: [critDamage.roll],
            flags: { [MODULE_ID]: { ...flags[MODULE_ID], targets: hits.filter(h => h.crit).map(h => h.tokenUuid) } }
        });

    }

    Hooks.callAll(`${MODULE_ID}.useMove`, { actor, item, move, attacks, damage, message });

    return message;

}


/* -------------------------------------------- */
/*  The card's buttons                          */
/* -------------------------------------------- */

/** Tokens a button on the card acts on: the user's controlled tokens, else the card's targets they own. */
function tokensFor(message, { ownedOnly = true } = {}) {

    const controlled = canvas?.tokens?.controlled ?? [];

    if (controlled.length) return controlled.map(t => t.actor).filter(Boolean);

    const uuids = message.getFlag(MODULE_ID, "targets") ?? [];

    return uuids
        .map(uuid => { try { return fromUuidSync(uuid)?.actor; } catch { return null; } })
        .filter(actor => actor && (!ownedOnly || actor.isOwner));

}


async function onSaveButton(message) {

    const save = message.getFlag(MODULE_ID, "save");

    if (!save) return;

    const actors = tokensFor(message);

    if (!actors.length) return ui.notifications.warn(game.i18n.localize("WMS.NOTIFY.NO_SAVER"));

    for (const actor of actors) {

        await actor.rollSavingThrow?.({ ability: save.ability, target: save.dc });

    }

}


async function onConditionButton(message) {

    const id = message.getFlag(MODULE_ID, "condition");

    if (!id || !game.user.isGM) return;

    const actors = tokensFor(message, { ownedOnly: false });

    if (!actors.length) return ui.notifications.warn(game.i18n.localize("WMS.NOTIFY.NO_TARGETS"));

    for (const actor of actors) await actor.toggleStatusEffect(id, { active: true });

    ui.notifications.info(game.i18n.format("WMS.NOTIFY.CONDITION", {
        condition: conditionLabel(id),
        names: actors.map(a => a.name).join(", ")
    }));

}


export function registerChatHooks() {

    Hooks.on("renderChatMessageHTML", (message, html) => {

        if (!message.getFlag(MODULE_ID, "move")) return;

        const condition = html.querySelector("[data-wms-action=condition]");

        if (condition && !game.user.isGM) condition.remove();

        html.querySelectorAll("[data-wms-action]").forEach(button => {

            button.addEventListener("click", event => {

                event.preventDefault();

                event.stopPropagation();

                if (button.dataset.wmsAction === "save") onSaveButton(message);

                if (button.dataset.wmsAction === "condition") onConditionButton(message);

            });

        });

    });

}
