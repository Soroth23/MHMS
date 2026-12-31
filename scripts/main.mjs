import { MODULE_ID, registerSettings } from "./constants.mjs";
import { registerMovesetSetting, allMovesets, getMoveset, movesetFor, chooseMoveset } from "./movesets.mjs";
import { registerEconomyHooks, combatantFor, economyOf, spend, refill } from "./economy.mjs";
import { registerChatHooks, useMove } from "./use-move.mjs";
import { MoveBar, registerMoveBarHooks } from "./move-bar.mjs";
import { MovesetEditor, registerEditorMenu } from "./editor.mjs";
import { registerTrackerHooks } from "./tracker.mjs";
import { registerResourceHooks, stateOf, setResource, setMode, resetState } from "./resources.mjs";


Hooks.once("init", () => {

    registerSettings();

    registerMovesetSetting();

    registerEditorMenu();

    game.keybindings.register(MODULE_ID, "openMoveBar", {
        name: "WMS.KEYBINDINGS.OPEN.NAME",
        hint: "WMS.KEYBINDINGS.OPEN.HINT",
        editable: [],
        onDown: () => {
            MoveBar.openForSelection();
            return true;
        }
    });

    // For macros and other modules: game.modules.get("weapon-movesets-5e").api
    game.modules.get(MODULE_ID).api = {
        openMoveBar: actor => MoveBar.open(actor ?? canvas?.tokens?.controlled[0]?.actor ?? game.user.character),
        openEditor: key => MovesetEditor.open(key),
        useMove,
        allMovesets,
        getMoveset,
        movesetFor,
        chooseMoveset,
        combatantFor,
        economyOf,
        spend,
        refill,
        // A weapon's resources and mode: stateOf(item, movesetFor(item)) ...
        stateOf,
        setResource,
        setMode,
        resetState
    };

    registerEconomyHooks();

    registerChatHooks();

    registerMoveBarHooks();

    registerTrackerHooks();

    // Charges and modes go back to the start when a fight ends.
    registerResourceHooks(movesetFor);

});


Hooks.once("ready", () => {

    if (game.system.id !== "dnd5e") {

        ui.notifications.error(game.i18n.localize("WMS.NOTIFY.NOT_DND5E"), { permanent: true });

    }

});


/* -------------------------------------------- */
/*  Ways to open the Move Bar                   */
/* -------------------------------------------- */

// A button on the token HUD.
Hooks.on("renderTokenHUD", (hud, html) => {

    const actor = hud.object?.actor;

    if (!actor?.isOwner) return;

    const root = html instanceof HTMLElement ? html : html[0];

    const column = root?.querySelector(".col.right");

    if (!column) return;

    const button = document.createElement("button");

    button.type = "button";

    button.className = "control-icon wms-hud-button";

    button.dataset.tooltip = game.i18n.localize("WMS.BAR.OPEN");

    button.innerHTML = `<i class="fa-solid fa-khanda"></i>`;

    button.addEventListener("click", event => {

        event.preventDefault();

        event.stopPropagation();

        MoveBar.open(actor);

    });

    column.append(button);

});


// A button in the header of actor sheets (dnd5e's sheets are document sheets, so this covers them).
Hooks.on("getHeaderControlsDocumentSheetV2", (app, controls) => {

    const actor = app.document;

    if (!(actor instanceof Actor) || !actor.isOwner || !["character", "npc"].includes(actor.type)) return;

    controls.push({
        icon: "fa-solid fa-khanda",
        label: "WMS.BAR.OPEN",
        action: "wmsOpenMoveBar",
        onClick: () => MoveBar.open(actor)
    });

});
