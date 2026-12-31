/**
 * The starting move sets. All of them can be edited in the game (Configure Settings →
 * Weapon Move Sets 5e → Edit move sets); an edited copy is saved in the world and the
 * originals here stay as they are, so "Reset" puts one back.
 *
 * baseItems   dnd5e base weapons (system.type.baseItem) that use the set unless the
 *             weapon picks another one.
 *
 * Each move:
 *   name, icon, role    role: light / heavy / utility / reaction / signature (sorting, colour)
 *   cost                { action, bonus, reaction } spent from the turn's 5 / 2 / 3
 *   attack              rolls to hit each target against its AC (false: no attack roll)
 *   attackBonus         added to the attack roll ("2", "-1", "1d4")
 *   damage              damage formula, rolled on a hit (or always, with no attack)
 *   damageType          blank: the weapon's own damage type
 *   save                { ability, dc, onSave }   dc blank: 8 + @prof + @mod
 *                       onSave: none (no damage) / half
 *   condition           a status the GM can put on the targets from the card (prone ...)
 *   move                feet the user moves as part of it
 *   range, area         text shown on the card ("Reach", "15 ft cone")
 *   trigger             reactions: when it can be used
 *   effect              anything else, for the table to apply
 *   mode, switchTo      only usable in that mode / puts the weapon in that mode
 *   spend, spendAll     resources it uses: { id: n } / { id, min } (see resources.mjs)
 *   gain                resources it builds: { id: formula }
 *
 * A set can also have `resources` ([{ id, label, max, icon, keep }]) and `modes`
 * ([{ id, label }]); each weapon keeps its own count and mode.
 *
 * Formulas use the actor's roll data, plus:
 *   @damage  the weapon's damage dice ("1d8")      @mod    the attack ability's modifier
 *   @prof    proficiency bonus (if proficient)     @magic  the weapon's magical bonus
 *   @spent   how much of a resource the move spent  @res.<id>  what the weapon had before it
 */

const COSTS = {
    light:     { action: 1, bonus: 0, reaction: 0 },
    heavy:     { action: 2, bonus: 0, reaction: 0 },
    utility:   { action: 1, bonus: 0, reaction: 0 },
    reaction:  { action: 0, bonus: 0, reaction: 1 },
    signature: { action: 3, bonus: 0, reaction: 0 }
};

const ICONS = {
    light: "fa-solid fa-hand-back-fist",
    heavy: "fa-solid fa-burst",
    utility: "fa-solid fa-khanda",
    reaction: "fa-solid fa-shield-halved",
    signature: "fa-solid fa-star"
};


function move(role, data) {

    const cost = { ...COSTS[role], ...(data.cost ?? {}) };

    return {
        icon: ICONS[role],
        attack: role !== "reaction" || !!data.damage,
        attackBonus: "",
        damage: "",
        damageType: "",
        save: { ability: "", dc: "", onSave: "none" },
        condition: "",
        move: 0,
        range: "",
        area: "",
        trigger: "",
        effect: "",
        description: "",
        ...data,
        role,
        cost
    };

}

const light = data => move("light", data);
const heavy = data => move("heavy", data);
const utility = data => move("utility", data);
const reaction = data => move("reaction", data);
const signature = data => move("signature", data);

/** A bonus-action utility move. */
const bonus = data => move("utility", { ...data, cost: { action: 0, bonus: 1, reaction: 0, ...(data.cost ?? {}) } });

const save = (ability, onSave = "none", dc = "") => ({ ability, dc, onSave });


export const DEFAULT_MOVESETS = {

    /* ------------------------------------------------------------------ */
    longsword: {
        label: "WMS.SETS.LONGSWORD",
        baseItems: ["longsword", "rapier"],
        moves: [
            light({ id: "cut", name: "Cut", damage: "@damage + @mod",
                description: "A quick, clean cut." }),
            heavy({ id: "overheadCleave", name: "Overhead Cleave", damage: "@damage + 1d8 + @mod",
                description: "Both hands on the hilt, the whole blade brought down from above." }),
            utility({ id: "thrust", name: "Thrust", icon: "fa-solid fa-arrow-right-long", attackBonus: "2", damage: "@damage + @mod",
                effect: "Ignores half cover.",
                description: "Straight through the gap in their guard." }),
            bonus({ id: "shiftingGuard", name: "Shifting Guard", icon: "fa-solid fa-person-running", attack: false, move: 10,
                effect: "This movement doesn't provoke opportunity attacks.",
                description: "Blade up, feet moving: you circle to a better angle." }),
            reaction({ id: "riposte", name: "Riposte", icon: "fa-solid fa-shield-halved", attack: false,
                trigger: "A creature you can see makes a melee attack against you.",
                effect: "+2 AC against that attack. If it misses, make a Cut against the attacker without spending an action.",
                description: "Turn their blade aside and answer it." }),
            signature({ id: "risingCrescent", name: "Rising Crescent", damage: "@damage + 3d8 + @mod",
                save: save("dex"), condition: "prone",
                effect: "On a hit, the target makes a Dexterity save or is knocked prone.",
                description: "An upward cut that carries all the way through, lifting them off their feet." })
        ]
    },

    /* ------------------------------------------------------------------ */
    greatsword: {
        label: "WMS.SETS.GREATSWORD",
        baseItems: ["greatsword"],
        resources: [{ id: "charge", label: "Charge", max: 3, icon: "fa-solid fa-bolt" }],
        moves: [
            light({ id: "heavySwing", name: "Heavy Swing", damage: "@damage + @mod",
                description: "Even a quick swing of this blade lands hard." }),
            utility({ id: "buildCharge", name: "Build Charge", icon: "fa-solid fa-bolt", attack: false,
                gain: { charge: "1" },
                effect: "Store 1 charge (up to 3). Charges stay until you spend them or the fight ends.",
                description: "Shoulders wound, blade dragging behind you, the strength building." }),
            heavy({ id: "chargedCleave", name: "Charged Cleave", damage: "@damage + (@spent)d12 + @mod",
                spendAll: { id: "charge", min: 1 },
                effect: "Spends every stored charge: +1d12 damage for each.",
                description: "Everything you've held back, at once." }),
            utility({ id: "shoulderTackle", name: "Shoulder Tackle", icon: "fa-solid fa-person-walking-arrow-right", attack: false,
                damage: "1d6 + @mod", damageType: "bludgeoning", save: save("str"), condition: "prone",
                effect: "Strength save. On a failure, the target takes the damage, is pushed 5 ft and knocked prone.",
                description: "Close the gap and drive your shoulder into them." }),
            bonus({ id: "braceBlade", name: "Brace the Blade", icon: "fa-solid fa-person-shelter", attack: false,
                effect: "Until the start of your next turn you can't be pushed or knocked prone.",
                description: "Point down, feet wide, weight behind the steel." }),
            reaction({ id: "flatGuard", name: "Flat Guard", icon: "fa-solid fa-shield", attack: false,
                trigger: "You're hit by an attack you can see.",
                effect: "Take 1d10 + your Strength modifier less damage from it.",
                description: "Get the flat of the blade between you and the blow." }),
            signature({ id: "earthsplitter", name: "Earthsplitter", damage: "@damage + 4d10 + (@spent)d10 + @mod",
                cost: { action: 3, bonus: 1 }, spendAll: { id: "charge", min: 0 },
                effect: "Spends every stored charge for +1d10 each. Every other creature within 5 ft of the target takes 2d6 bludgeoning from the impact.",
                description: "A blow that doesn't stop at them: the ground cracks where it lands." })
        ]
    },

    /* ------------------------------------------------------------------ */
    /*  Charge Blade: sword mode builds energy, loads it into phials;      */
    /*  axe mode spends phials on discharges. Boosting the shield (all     */
    /*  phials) strengthens guards and discharges for the rest of the      */
    /*  fight. No dnd5e base weapon: pick it on the weapon in the Move Bar. */
    /* ------------------------------------------------------------------ */
    chargeBlade: {
        label: "WMS.SETS.CHARGE_BLADE",
        baseItems: [],
        resources: [
            { id: "energy", label: "Energy", max: 6, icon: "fa-solid fa-bolt" },
            { id: "phials", label: "Phials", max: 5, icon: "fa-solid fa-flask" },
            { id: "boost", label: "Shield Boost", max: 1, icon: "fa-solid fa-shield-heart" }
        ],
        modes: [
            { id: "sword", label: "Sword" },
            { id: "axe", label: "Axe" }
        ],
        moves: [
            // Sword mode
            light({ id: "edgeSlash", name: "Edge Slash", mode: "sword", damage: "@damage + @mod",
                gain: { energy: "1" },
                effect: "+1 energy.",
                description: "A quick cut that charges the blade." }),
            heavy({ id: "risingEdge", name: "Rising Edge", mode: "sword", damage: "@damage + 1d8 + @mod",
                gain: { energy: "2" },
                effect: "+2 energy.",
                description: "A long upward cut, sparks running along the edge." }),
            utility({ id: "loadPhials", name: "Load Phials", icon: "fa-solid fa-flask", mode: "sword", attack: false,
                spendAll: { id: "energy", min: 2 }, gain: { phials: "floor(@spent / 2)" },
                effect: "Drives the blade into the shield: every 2 energy becomes 1 phial (up to 5).",
                description: "Blade into the shield, and the phials glow." }),
            utility({ id: "boostShield", name: "Boost the Shield", icon: "fa-solid fa-shield-heart", mode: "sword", attack: false,
                cost: { action: 2 }, spendAll: { id: "phials", min: 1 }, gain: { boost: "1" },
                effect: "Spends every phial. Until the fight ends, the shield is boosted: +1 AC, Guard Point blocks more, and discharges deal +1d8.",
                description: "The phials empty into the shield, and it hums with power." }),
            bonus({ id: "morphAxe", name: "Morph to Axe", icon: "fa-solid fa-right-left", mode: "sword", attack: false,
                switchTo: "axe",
                description: "Shield and blade lock together into a great axe." }),
            utility({ id: "morphSlash", name: "Morph Slash", icon: "fa-solid fa-right-left", mode: "sword", damage: "@damage + @mod",
                switchTo: "axe",
                description: "Swing as it changes, and finish in axe form." }),
            reaction({ id: "guardPoint", name: "Guard Point", icon: "fa-solid fa-shield", mode: "sword", attack: false,
                trigger: "You're hit by an attack you can see.",
                effect: "Take 1d10 + your Constitution modifier less damage (2d10 + Con while the shield is boosted).",
                description: "The shield comes round to meet it." }),
            reaction({ id: "guardBurst", name: "Guard Burst", icon: "fa-solid fa-burst", mode: "sword", attack: false,
                damage: "2d8 + (@res.boost)d8", damageType: "force", spend: { phials: 1 },
                trigger: "You use Guard Point against a creature within 5 ft.",
                effect: "Spends 1 phial. The attacker takes the damage.",
                description: "The blocked blow sets off a phial, right in their face." }),

            // Axe mode
            light({ id: "axeSwing", name: "Axe Swing", mode: "axe", damage: "@damage + 1d4 + @mod",
                description: "A heavy chop with the whole weapon." }),
            heavy({ id: "elementDischarge", name: "Element Discharge", icon: "fa-solid fa-bolt-lightning", mode: "axe",
                damage: "@damage + 2d8 + (@res.boost)d8 + @mod", damageType: "force", spend: { phials: 1 },
                effect: "Spends 1 phial.",
                description: "The phial bursts along the axe head as it lands." }),
            heavy({ id: "ampedDischarge", name: "Amped Discharge", icon: "fa-solid fa-bolt-lightning", mode: "axe",
                damage: "@damage + 4d8 + (@res.boost)d8 + @mod", damageType: "force", cost: { action: 3 }, spend: { phials: 2 },
                effect: "Spends 2 phials.",
                description: "Two phials at once, and the blast throws you back a step." }),
            bonus({ id: "morphSword", name: "Morph to Sword", icon: "fa-solid fa-right-left", mode: "axe", attack: false,
                switchTo: "sword",
                description: "The axe splits back into sword and shield." }),
            signature({ id: "overloadBurst", name: "Overload Burst", icon: "fa-solid fa-explosion", mode: "axe",
                damage: "@damage + (@spent * 2)d8 + (@res.boost)d8 + @mod", damageType: "force",
                cost: { action: 3, bonus: 1 }, spendAll: { id: "phials", min: 1 }, switchTo: "sword", area: "15 ft line",
                effect: "Spends every phial: +2d8 for each. Every other creature in the line takes half. Then the weapon falls back into sword mode.",
                description: "Every phial at once, in one blinding blast down the length of the axe." })
        ]
    },

    /* ------------------------------------------------------------------ */
    dualBlades: {
        label: "WMS.SETS.DUAL_BLADES",
        baseItems: ["dagger", "shortsword", "scimitar", "sickle", "handaxe"],
        moves: [
            light({ id: "twinSlash", name: "Twin Slash", damage: "@damage + @mod",
                description: "One blade, then the other, almost too fast to see." }),
            heavy({ id: "bladeFlurry", name: "Blade Flurry", damage: "@damage + @damage + @damage + @mod",
                description: "A storm of short cuts." }),
            utility({ id: "hamstring", name: "Hamstring", icon: "fa-solid fa-shoe-prints", damage: "@damage",
                effect: "On a hit, the target's speed is halved until the end of its next turn.",
                description: "Low, behind the knee." }),
            bonus({ id: "quickstep", name: "Quickstep", icon: "fa-solid fa-person-running", attack: false, move: 15,
                effect: "This movement doesn't provoke opportunity attacks.",
                description: "You're somewhere else before they've turned." }),
            reaction({ id: "slipAside", name: "Slip Aside", icon: "fa-solid fa-wind", attack: false, move: 5,
                trigger: "A creature you can see attacks you.",
                effect: "The attack has disadvantage, and you move 5 ft without provoking.",
                description: "Not there when it lands." }),
            signature({ id: "whirlwindDance", name: "Whirlwind Dance", icon: "fa-solid fa-tornado", attack: false,
                damage: "4d6 + @mod", save: save("dex", "half"), area: "Every creature within 5 ft",
                description: "You spin through them, both blades out." })
        ]
    },

    /* ------------------------------------------------------------------ */
    spearShield: {
        label: "WMS.SETS.SPEAR_SHIELD",
        baseItems: ["spear", "lance", "pike", "trident", "javelin"],
        moves: [
            light({ id: "lanceThrust", name: "Lance Thrust", damage: "@damage + @mod",
                description: "Out from behind the shield and back again." }),
            heavy({ id: "drivingCharge", name: "Driving Charge", icon: "fa-solid fa-person-walking-arrow-right", damage: "@damage + 1d10 + @mod", move: 20,
                effect: "Move up to 20 ft in a straight line toward the target first.",
                description: "Shield up, point forward, and don't stop." }),
            bonus({ id: "shieldWall", name: "Shield Wall", icon: "fa-solid fa-shield", attack: false,
                effect: "+2 AC until the start of your next turn.",
                description: "Set the shield and settle in behind it." }),
            reaction({ id: "braceCounter", name: "Brace and Counter", icon: "fa-solid fa-arrows-to-dot", damage: "@damage + @mod",
                trigger: "A creature moves into your reach.",
                description: "They come to you, and the point is already there." }),
            reaction({ id: "block", name: "Block", icon: "fa-solid fa-shield-halved", attack: false,
                trigger: "You're hit by an attack while holding a shield.",
                effect: "Take 2d6 + your Constitution modifier less damage from it.",
                description: "Take it on the shield." }),
            signature({ id: "breakthrough", name: "Breakthrough", icon: "fa-solid fa-arrows-left-right-to-line", attack: false,
                damage: "4d8 + @mod", save: save("dex", "half"), area: "30 ft line", move: 30,
                effect: "You move to the end of the line.",
                description: "Through all of them, shield first." })
        ]
    },

    /* ------------------------------------------------------------------ */
    hammer: {
        label: "WMS.SETS.HAMMER",
        baseItems: ["warhammer", "maul", "mace", "lighthammer", "flail", "morningstar", "greatclub", "club"],
        moves: [
            light({ id: "hammerBlow", name: "Hammer Blow", damage: "@damage + @mod",
                description: "Short and heavy." }),
            heavy({ id: "overheadSmash", name: "Overhead Smash", damage: "@damage + 1d8 + @mod",
                effect: "On a critical hit, the target is stunned until the end of your next turn.",
                description: "Raise it high and bring it down on their head." }),
            utility({ id: "concussiveSwing", name: "Concussive Swing", icon: "fa-solid fa-head-side-virus", damage: "@damage + @mod",
                save: save("con"), condition: "incapacitated",
                effect: "On a hit, the target makes a Constitution save or is incapacitated until the start of its next turn.",
                description: "A ringing blow to the head." }),
            bonus({ id: "windUp", name: "Wind Up", icon: "fa-solid fa-rotate", attack: false,
                effect: "Your next hammer attack this turn deals an extra 1d8.",
                description: "Let the weight swing and gather." }),
            reaction({ id: "shoveOff", name: "Shove Off", icon: "fa-solid fa-hand", attack: false,
                save: save("str"),
                trigger: "A creature ends its move within 5 ft of you.",
                effect: "Strength save, or it's pushed 10 ft away.",
                description: "The haft in their chest, and a shove." }),
            signature({ id: "meteorDrop", name: "Meteor Drop", icon: "fa-solid fa-meteor", damage: "@damage + 4d8 + @mod",
                save: save("con"), condition: "stunned",
                effect: "On a hit, the target makes a Constitution save or is stunned until the end of your next turn.",
                description: "A leap, and the whole hammer comes down with you." })
        ]
    },

    /* ------------------------------------------------------------------ */
    greatAxe: {
        label: "WMS.SETS.GREAT_AXE",
        baseItems: ["greataxe", "battleaxe", "halberd", "glaive", "warpick"],
        moves: [
            light({ id: "hack", name: "Hack", damage: "@damage + @mod",
                description: "A short, brutal chop." }),
            heavy({ id: "reapingArc", name: "Reaping Arc", icon: "fa-solid fa-rotate", damage: "@damage + 1d6 + @mod",
                effect: "Target up to two creatures within reach: roll to hit each.",
                description: "One wide sweep through everything in front of you." }),
            utility({ id: "hookPull", name: "Hook and Pull", icon: "fa-solid fa-anchor", attack: false,
                save: save("str"), condition: "prone",
                effect: "Strength save, or the target is pulled 10 ft toward you and knocked prone.",
                description: "Catch them with the beard of the axe and drag." }),
            bonus({ id: "haftSweep", name: "Haft Sweep", icon: "fa-solid fa-wind", attack: false,
                damage: "1d4", damageType: "bludgeoning", save: save("dex"), condition: "prone",
                effect: "Dexterity save, or the target takes the damage and is knocked prone.",
                description: "The butt of the haft, low across their ankles." }),
            reaction({ id: "haftCheck", name: "Haft Check", icon: "fa-solid fa-ban", damage: "@damage + @mod",
                trigger: "A creature leaves your reach.",
                effect: "On a hit, its speed is 0 for the rest of its turn.",
                description: "The haft drops across their path." }),
            signature({ id: "executionersFall", name: "Executioner's Fall", icon: "fa-solid fa-skull", damage: "@damage + 3d12 + @mod",
                effect: "If the target is below half its hit points, it takes an extra 2d12.",
                description: "One blow, meant to end it." })
        ]
    },

    /* ------------------------------------------------------------------ */
    bow: {
        label: "WMS.SETS.BOW",
        baseItems: ["longbow", "shortbow", "sling"],
        moves: [
            light({ id: "quickShot", name: "Quick Shot", damage: "@damage + @mod",
                description: "Nock, draw, loose." }),
            heavy({ id: "drawnShot", name: "Full Draw", attackBonus: "2", damage: "@damage + 1d10 + @mod",
                description: "Draw to the ear, and hold, and hold." }),
            utility({ id: "arcVolley", name: "Arc Volley", icon: "fa-solid fa-cloud-showers-heavy", attack: false,
                damage: "2d6", save: save("dex", "half"), area: "10 ft radius",
                description: "A handful of arrows into the sky, coming down together." }),
            bonus({ id: "reposition", name: "Reposition", icon: "fa-solid fa-person-running", attack: false, move: 10,
                description: "Find a better line." }),
            reaction({ id: "snapShot", name: "Snap Shot", icon: "fa-solid fa-crosshairs", damage: "@damage + @mod",
                trigger: "A creature you can see within range moves.",
                effect: "The attack has disadvantage.",
                description: "No time to aim. Loose anyway." }),
            signature({ id: "piercingStarshot", name: "Piercing Starshot", icon: "fa-solid fa-star", attack: false,
                damage: "5d8 + @mod", save: save("dex", "half"), area: "60 ft line",
                description: "One arrow, and it goes through everything in its way." })
        ]
    },

    /* ------------------------------------------------------------------ */
    crossbow: {
        label: "WMS.SETS.CROSSBOW",
        baseItems: ["lightcrossbow", "heavycrossbow", "handcrossbow", "musket", "pistol"],
        moves: [
            light({ id: "bolt", name: "Bolt", damage: "@damage + @mod",
                description: "Aim, squeeze." }),
            heavy({ id: "spreadBolt", name: "Spread Shot", icon: "fa-solid fa-burst", attack: false,
                damage: "2d8 + @mod", save: save("dex", "half"), area: "15 ft cone",
                description: "A bolt that breaks apart as it leaves." }),
            utility({ id: "pinningBolt", name: "Pinning Bolt", icon: "fa-solid fa-thumbtack", damage: "@damage + @mod",
                save: save("str"), condition: "restrained",
                effect: "On a hit, the target makes a Strength save or is restrained until it uses an action to pull free.",
                description: "Through their clothes and into the wall behind." }),
            bonus({ id: "braceReload", name: "Brace and Reload", icon: "fa-solid fa-hand-holding", attack: false,
                effect: "Your next attack this turn has +2 to hit.",
                description: "Crank, set, and steady it on your arm." }),
            reaction({ id: "coveringFire", name: "Covering Fire", icon: "fa-solid fa-user-shield", attack: false,
                trigger: "An ally within 30 ft of you is attacked.",
                effect: "The attack has disadvantage.",
                description: "A bolt past their ear at the right moment." }),
            signature({ id: "siegeBarrage", name: "Siege Barrage", icon: "fa-solid fa-explosion", attack: false,
                damage: "6d6", save: save("dex", "half"), area: "20 ft radius, within 120 ft", cost: { action: 3, bonus: 1 },
                description: "Everything loaded, all at once, on one spot." })
        ]
    }

};
