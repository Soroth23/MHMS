/** The module's id: its flag scope, setting namespace and folder name. */
export const MODULE_ID = "weapon-movesets-5e";

export const path = file => `modules/${MODULE_ID}/${file}`;


/**
 * The three kinds of action a move can spend. `setting` is the world setting with how
 * many a creature gets each turn (5, 2 and 3 to start with).
 */
export const ECONOMY = {
    action:   { label: "WMS.ECONOMY.ACTION",   short: "WMS.ECONOMY.ACTION_SHORT",   icon: "fa-solid fa-circle",  setting: "actions",   default: 5 },
    bonus:    { label: "WMS.ECONOMY.BONUS",    short: "WMS.ECONOMY.BONUS_SHORT",    icon: "fa-solid fa-play",    setting: "bonus",     default: 2 },
    reaction: { label: "WMS.ECONOMY.REACTION", short: "WMS.ECONOMY.REACTION_SHORT", icon: "fa-solid fa-rotate-left", setting: "reactions", default: 3 }
};

export const ECONOMY_KINDS = Object.keys(ECONOMY);


/** Labels for a move's role in its set (only for sorting and the colour of its card). */
export const MOVE_ROLES = {
    light:     { label: "WMS.ROLES.LIGHT",     icon: "fa-solid fa-hand-back-fist" },
    heavy:     { label: "WMS.ROLES.HEAVY",     icon: "fa-solid fa-burst" },
    utility:   { label: "WMS.ROLES.UTILITY",   icon: "fa-solid fa-khanda" },
    reaction:  { label: "WMS.ROLES.REACTION",  icon: "fa-solid fa-shield-halved" },
    signature: { label: "WMS.ROLES.SIGNATURE", icon: "fa-solid fa-star" }
};


/** What happens to a move's damage when the target makes its save. */
export const ON_SAVE = {
    none: "WMS.ON_SAVE.NONE",
    half: "WMS.ON_SAVE.HALF"
};


export function registerSettings() {

    for (const [kind, e] of Object.entries(ECONOMY)) {

        game.settings.register(MODULE_ID, e.setting, {
            name: `WMS.SETTINGS.${kind.toUpperCase()}.NAME`,
            hint: `WMS.SETTINGS.${kind.toUpperCase()}.HINT`,
            scope: "world",
            config: true,
            type: Number,
            range: { min: 0, max: 10, step: 1 },
            default: e.default,
            onChange: () => ui.combat?.render()
        });

    }

    game.settings.register(MODULE_ID, "reactionRefresh", {
        name: "WMS.SETTINGS.REACTION_REFRESH.NAME",
        hint: "WMS.SETTINGS.REACTION_REFRESH.HINT",
        scope: "world",
        config: true,
        type: String,
        choices: {
            turn: "WMS.SETTINGS.REACTION_REFRESH.TURN",
            round: "WMS.SETTINGS.REACTION_REFRESH.ROUND"
        },
        default: "turn"
    });

    game.settings.register(MODULE_ID, "enforce", {
        name: "WMS.SETTINGS.ENFORCE.NAME",
        hint: "WMS.SETTINGS.ENFORCE.HINT",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    game.settings.register(MODULE_ID, "trackerPips", {
        name: "WMS.SETTINGS.TRACKER.NAME",
        hint: "WMS.SETTINGS.TRACKER.HINT",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: () => ui.combat?.render()
    });

}


/** How many of a kind a creature gets each turn. */
export function allowance(kind) {

    try { return Number(game.settings.get(MODULE_ID, ECONOMY[kind].setting)) || 0; } catch { return ECONOMY[kind]?.default ?? 0; }

}
