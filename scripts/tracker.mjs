import { MODULE_ID, ECONOMY, ECONOMY_KINDS } from "./constants.mjs";
import { economyOf, setLeft } from "./economy.mjs";


/**
 * Pips under each combatant's name in the combat tracker: what it has left of its
 * actions, bonus actions and reactions. The GM and the combatant's owners can click a
 * pip to set the count by hand (click the last full one to empty it).
 */
export function registerTrackerHooks() {

    Hooks.on("renderCombatTracker", (app, html) => {

        if (!game.settings.get(MODULE_ID, "trackerPips")) return;

        const combat = app.viewed ?? game.combat;

        if (!combat?.started) return;

        const root = html instanceof HTMLElement ? html : html[0];

        for (const li of root?.querySelectorAll("li.combatant[data-combatant-id]") ?? []) {

            const combatant = combat.combatants.get(li.dataset.combatantId);

            if (!combatant || !combatant.testUserPermission(game.user, "OBSERVER")) continue;

            const economy = economyOf(combatant);

            const row = document.createElement("div");

            row.className = "wms-tracker";

            for (const kind of ECONOMY_KINDS) {

                const { max, left } = economy[kind];

                if (!max) continue;

                const group = document.createElement("span");

                group.className = `wms-tracker-group wms-economy-${kind}`;

                group.dataset.tooltip = `${game.i18n.localize(ECONOMY[kind].label)}: ${left} / ${max}`;

                for (let i = 0; i < max; i++) {

                    const pip = document.createElement("i");

                    pip.className = `${ECONOMY[kind].icon} ${i < left ? "full" : "spent"}`;

                    if (combatant.isOwner) {

                        pip.classList.add("clickable");

                        pip.addEventListener("click", event => {

                            event.preventDefault();

                            event.stopPropagation();

                            // Clicking the last full pip empties it; any other sets the count to it.
                            setLeft(combatant, kind, (i + 1 === left) ? i : i + 1);

                        });

                    }

                    group.append(pip);

                }

                row.append(group);

            }

            li.querySelector(".token-name")?.append(row);

        }

    });

}
