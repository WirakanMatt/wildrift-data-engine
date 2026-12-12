export interface BaronBuildDna {
  archetype: string
  coreAhead: [string, string, string]
  coreBehind: [string, string, string]
  altCore: [string, string, string]
  bootsAhead: string
  keystone: string
  kitNotes: string
}

/** Curated Patch 7.3h Baron Lane Build DNA (kit-driven, target-dummy-free). */
export const BARON_BUILD_DNA: Record<string, BaronBuildDna> = {
  "aatrox": {
    "archetype": "Drain-Tank AD Caster",
    "coreAhead": [
      "eclipse",
      "sundered_sky",
      "deaths_dance"
    ],
    "coreBehind": [
      "black_cleaver",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "eclipse",
      "spear_of_shojin",
      "deaths_dance"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "High AD, haste, and Eclipse/Sundered Sky procs amplify Q sweet-spot damage and sustain through World Ender."
  },
  "akali": {
    "archetype": "AP Burst Assassin",
    "coreAhead": [
      "lich_bane",
      "infinity_orb",
      "riftmaker"
    ],
    "coreBehind": [
      "riftmaker",
      "infinity_orb",
      "zhonyas_hourglass"
    ],
    "altCore": [
      "infinity_orb",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "electrocute",
    "kitNotes": "Flat pen, Lich Bane procs on passive autos, and Infinity Orb crits maximize Electrocute burst and R2 executes."
  },
  "ambessa": {
    "archetype": "High-Mobility AD Skirmisher",
    "coreAhead": [
      "eclipse",
      "deaths_dance",
      "sundered_sky"
    ],
    "coreBehind": [
      "black_cleaver",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "eclipse",
      "spear_of_shojin",
      "seryldas_grudge"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Bonus AD, haste, and Eclipse shields pair with Repudiation and built-in R armor pen for nonstop dash weaving."
  },
  "camille": {
    "archetype": "True-Damage Diver",
    "coreAhead": [
      "trinity_force",
      "sundered_sky",
      "deaths_dance"
    ],
    "coreBehind": [
      "divine_sunderer",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "trinity_force",
      "hullbreaker",
      "steraks_gage"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Spellblade damage converts into true damage on Q2 while Sundered Sky and Death's Dance sustain deep Hookshot dives."
  },
  "chogath": {
    "archetype": "AP-Bruiser Juggernaut",
    "coreAhead": [
      "heartsteel",
      "riftmaker",
      "liandrys_torment"
    ],
    "coreBehind": [
      "rod_of_ages",
      "riftmaker",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "dusk_and_dawn",
      "riftmaker"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Feast and Heartsteel health scale Riftmaker AP conversion and R true damage while AP-bruiser items boost Q/W/E burst."
  },
  "darius": {
    "archetype": "Bleed Reset Juggernaut",
    "coreAhead": [
      "trinity_force",
      "steraks_gage",
      "deaths_dance"
    ],
    "coreBehind": [
      "black_cleaver",
      "steraks_gage",
      "amaranths_twinguard"
    ],
    "altCore": [
      "stridebreaker",
      "steraks_gage",
      "deaths_dance"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Attack and movement speed from Trinity Force accelerate five-stack bleed while Sterak's and Death's Dance enable R resets."
  },
  "dr_mundo": {
    "archetype": "HP-Scaling Regen Juggernaut",
    "coreAhead": [
      "heartsteel",
      "titanic_hydra",
      "overlords_bloodmail"
    ],
    "coreBehind": [
      "heartsteel",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "titanic_hydra",
      "mantle_of_the_twelfth_hour"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Bonus health from Heartsteel scales passive regen, Maximum Dosage healing, E bonus AD, and Titanic or Bloodmail damage."
  },
  "fiora": {
    "archetype": "Vital True-Damage Duelist",
    "coreAhead": [
      "trinity_force",
      "hullbreaker",
      "deaths_dance"
    ],
    "coreBehind": [
      "divine_sunderer",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "trinity_force",
      "blade_of_the_ruined_king",
      "deaths_dance"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Trinity Force Spellblade and speed supercharge Lunge vital pokes while Hullbreaker and Death's Dance dominate 1v2 split-pushing."
  },
  "garen": {
    "archetype": "Execute Spin Juggernaut",
    "coreAhead": [
      "black_cleaver",
      "trinity_force",
      "steraks_gage"
    ],
    "coreBehind": [
      "black_cleaver",
      "amaranths_twinguard",
      "steraks_gage"
    ],
    "altCore": [
      "stridebreaker",
      "black_cleaver",
      "deaths_dance"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Judgment rapidly stacks Black Cleaver shred and Conqueror while Trinity or Stridebreaker sticks to targets for R executes."
  },
  "gnar": {
    "archetype": "Transform Kite Bruiser",
    "coreAhead": [
      "trinity_force",
      "black_cleaver",
      "steraks_gage"
    ],
    "coreBehind": [
      "black_cleaver",
      "frozen_heart",
      "amaranths_twinguard"
    ],
    "altCore": [
      "trinity_force",
      "blade_of_the_ruined_king",
      "steraks_gage"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "fleet_footwork",
    "kitNotes": "Attack speed and movement speed fuel Mini Gnar's Hyper kiting while bonus health and Sterak's empower Mega Gnar engages."
  },
  "gragas": {
    "archetype": "AP-Bruiser Disengage Tank",
    "coreAhead": [
      "rod_of_ages",
      "lich_bane",
      "rabadons_deathcap"
    ],
    "coreBehind": [
      "rod_of_ages",
      "riftmaker",
      "cosmic_drive"
    ],
    "altCore": [
      "rod_of_ages",
      "dusk_and_dawn",
      "liandrys_torment"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "phase_rush",
    "kitNotes": "Rod of Ages solves early mana and HP needs while AP-bruiser haste and Lich Bane or Dusk and Dawn supercharge W-E-Q trades."
  },
  "gwen": {
    "archetype": "AP Tank-Shredder Skirmisher",
    "coreAhead": [
      "nashors_tooth",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "coreBehind": [
      "riftmaker",
      "nashors_tooth",
      "zhonyas_hourglass"
    ],
    "altCore": [
      "dusk_and_dawn",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "conqueror",
    "kitNotes": "Nashor's attack speed stacks Snip Snip fast while high AP and Riftmaker omnivamp amplify Thousand Cuts and W resistances."
  },
  "irelia": {
    "archetype": "On-Hit Reset Diver",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "trinity_force",
      "deaths_dance"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "wits_end",
      "deaths_dance"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "terminus",
      "steraks_gage"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Blade of the Ruined King guarantees caster-minion Bladesurge resets while Trinity Force and Death's Dance sustain Lethal Tempo dives."
  },
  "jax": {
    "archetype": "Hybrid Scaling Split-Duelist",
    "coreAhead": [
      "dusk_and_dawn",
      "blade_of_the_ruined_king",
      "riftmaker"
    ],
    "coreBehind": [
      "trinity_force",
      "sundered_sky",
      "deaths_dance"
    ],
    "altCore": [
      "trinity_force",
      "blade_of_the_ruined_king",
      "hullbreaker"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Dusk and Dawn plus Riftmaker amplify Jax's hybrid Empower, Counter Strike, and Grandmaster-At-Arms scalings alongside BotRK on-hit shred."
  },
  "jayce": {
    "archetype": "Poke-Burst Stance Assassin",
    "coreAhead": [
      "manamune",
      "the_collector",
      "lord_dominiks_regards"
    ],
    "coreBehind": [
      "eclipse",
      "black_cleaver",
      "deaths_dance"
    ],
    "altCore": [
      "eclipse",
      "seryldas_grudge",
      "the_collector"
    ],
    "bootsAhead": "boots_of_dynamism",
    "keystone": "first_strike",
    "kitNotes": "Muramana procs, flat lethality, and crit-penetration from The Collector and Lord Dominik's turn Shock Blasts and Hyper Charge into one-shots."
  },
  "kalista": {
    "archetype": "On-Hit Marksman Skirmisher",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "runaans_hurricane",
      "terminus"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "wits_end",
      "immortal_shieldbow"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "guinsoos_rageblade",
      "terminus"
    ],
    "bootsAhead": "berserkers_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Attack speed scales Martial Poise hops and Rend stacking while BotRK and Terminus shred Baron bruisers."
  },
  "kayle": {
    "archetype": "Hyper-Scaling On-Hit Carry",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "guinsoos_rageblade",
      "terminus"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "wits_end",
      "terminus"
    ],
    "altCore": [
      "nashors_tooth",
      "dusk_and_dawn",
      "rabadons_deathcap"
    ],
    "bootsAhead": "berserkers_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "AD on-hit gives an earlier BotRK spike and shreds tanks with Rageblade and Terminus, while AP alt maximizes late burst."
  },
  "kennen": {
    "archetype": "Ranged AP Teamfight Flanker",
    "coreAhead": [
      "infinity_orb",
      "rabadons_deathcap",
      "zhonyas_hourglass"
    ],
    "coreBehind": [
      "liandrys_torment",
      "zhonyas_hourglass",
      "void_staff"
    ],
    "altCore": [
      "liandrys_torment",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "fleet_footwork",
    "kitNotes": "Flat magic pen and AP burst amplify Slicing Maelstrom flanks while Fleet Footwork sustains short-range lane poke."
  },
  "ksante": {
    "archetype": "Resistance-Scaling Warden Skirmisher",
    "coreAhead": [
      "dawnshroud",
      "thornmail",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "dawnshroud",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "dawnshroud",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Q cooldown, damage, and All Out AD scale directly off bonus Armor and MR, making Dawnshroud and Twinguard far stronger than Sheen items."
  },
  "malphite": {
    "archetype": "Armor-Scaling Engage Vanguard",
    "coreAhead": [
      "dawnshroud",
      "thornmail",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "dawnshroud",
      "mantle_of_the_twelfth_hour",
      "frozen_heart"
    ],
    "altCore": [
      "heartsteel",
      "sunfire_aegis",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "W passive multiplies bonus Armor and scales W and E damage, so Dawnshroud, Thornmail, and Twinguard maximize frontline durability and AoE disruption."
  },
  "mordekaiser": {
    "archetype": "AP Juggernaut Duelist",
    "coreAhead": [
      "riftmaker",
      "rylais_crystal_scepter",
      "liandrys_torment"
    ],
    "coreBehind": [
      "rylais_crystal_scepter",
      "riftmaker",
      "amaranths_twinguard"
    ],
    "altCore": [
      "riftmaker",
      "bloodletters_curse",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "conqueror",
    "kitNotes": "Darkness Rise continuously applies Rylai's slow and Liandry's burn while Riftmaker omnivamp and Conqueror sustain extended Realm of Death duels."
  },
  "nasus": {
    "archetype": "Stacking Split-Push Juggernaut",
    "coreAhead": [
      "trinity_force",
      "amaranths_twinguard",
      "frozen_heart"
    ],
    "coreBehind": [
      "divine_sunderer",
      "frozen_heart",
      "mantle_of_the_twelfth_hour"
    ],
    "altCore": [
      "divine_sunderer",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "bootsAhead": "mercurys_treads",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Siphoning Strike supplies scaling damage, so one Sheen item plus haste and heavy resistances lets Nasus survive CC and drain-tank during ult."
  },
  "nautilus": {
    "archetype": "Lockdown Vanguard Tank",
    "coreAhead": [
      "sunfire_aegis",
      "dawnshroud",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "dawnshroud",
      "thornmail",
      "mantle_of_the_twelfth_hour"
    ],
    "altCore": [
      "heartsteel",
      "sunfire_aegis",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Every spell triggers Dawnshroud's CC burst and pins foes in Sunfire burn while bonus HP directly scales Titan's Wrath shielding."
  },
  "olaf": {
    "archetype": "CC-Immune Berserker Diver",
    "coreAhead": [
      "trinity_force",
      "deaths_dance",
      "steraks_gage"
    ],
    "coreBehind": [
      "black_cleaver",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "stridebreaker",
      "deaths_dance",
      "amaranths_twinguard"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Trinity Force or Stridebreaker sticks through Undertow chains while Death's Dance and Sterak's keep Olaf alive at low HP for Berserker Rage."
  },
  "ornn": {
    "archetype": "Scaling Engage Vanguard",
    "coreAhead": [
      "heartsteel",
      "dawnshroud",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "dawnshroud",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "altCore": [
      "sunfire_aegis",
      "thornmail",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Living Forge multiplies bonus HP, Armor, and MR so Heartsteel, Dawnshroud, and Twinguard scale exponentially and trigger AoE damage on Brittle knockups."
  },
  "pantheon": {
    "archetype": "Burst-Skirmisher Diver",
    "coreAhead": [
      "eclipse",
      "hullbreaker",
      "sundered_sky"
    ],
    "coreBehind": [
      "black_cleaver",
      "sundered_sky",
      "deaths_dance"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "hullbreaker",
      "black_cleaver"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "conqueror",
    "kitNotes": "Empowered W's instant 3-hit rapidly stacks Conqueror, Cleaver, BotRK, and Hullbreaker's 5-hit proc while Eclipse and Sundered Sky fuel trade burst and sustain."
  },
  "poppy": {
    "archetype": "Anti-Mobility Warden Tank",
    "coreAhead": [
      "dawnshroud",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "dawnshroud",
      "thornmail",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "dawnshroud",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "W passive amplifies bonus Armor and MR (doubling below 40% HP), making Dawnshroud, Mantle, and Twinguard scale far better than Iceborn Gauntlet."
  },
  "renekton": {
    "archetype": "Early-Game Fury Bruiser",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "hullbreaker",
      "goredrinker"
    ],
    "coreBehind": [
      "black_cleaver",
      "steraks_gage",
      "deaths_dance"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "black_cleaver",
      "steraks_gage"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Empowered W hits three times instantly to stack BotRK, Hullbreaker, Black Cleaver, and Conqueror while Gluttonous Greaves and Goredrinker sustain his lane dominance."
  },
  "riven": {
    "archetype": "High-Haste AD Skirmisher",
    "coreAhead": [
      "eclipse",
      "sundered_sky",
      "deaths_dance"
    ],
    "coreBehind": [
      "black_cleaver",
      "deaths_dance",
      "steraks_gage"
    ],
    "altCore": [
      "black_cleaver",
      "sundered_sky",
      "spear_of_shojin"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Pure AD and Ability Haste scale Valor's shield and Q-cycle uptime while Eclipse, Sundered Sky, and Death's Dance fuel lethal burst and dive survivability."
  },
  "rumble": {
    "archetype": "AP Lane Bully & Zone Controller",
    "coreAhead": [
      "liandrys_torment",
      "infinity_orb",
      "rabadons_deathcap"
    ],
    "coreBehind": [
      "liandrys_torment",
      "riftmaker",
      "zhonyas_hourglass"
    ],
    "altCore": [
      "liandrys_torment",
      "bloodletters_curse",
      "riftmaker"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "phase_rush",
    "kitNotes": "Flamespitter and The Equalizer tick continuously to apply Liandry's burn and Bloodletter's MR shred, while Phase Rush lets immobile Rumble kite Danger Zone trades."
  },
  "sett": {
    "archetype": "HP-Scaling Juggernaut Brawler",
    "coreAhead": [
      "hullbreaker",
      "spear_of_shojin",
      "overlords_bloodmail"
    ],
    "coreBehind": [
      "heartsteel",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "titanic_hydra",
      "overlords_bloodmail"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Sett's rapid double-punch cadence stacks Hullbreaker's 5-hit proc fast, Spear of Shojin boosts Q/W uptime, and Overlord's Bloodmail converts bonus HP into huge Haymaker true damage."
  },
  "shen": {
    "archetype": "Global Warden Tank",
    "coreAhead": [
      "heartsteel",
      "titanic_hydra",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "sunfire_aegis",
      "dawnshroud",
      "mantle_of_the_twelfth_hour"
    ],
    "altCore": [
      "heartsteel",
      "sunfire_aegis",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Bonus health from Heartsteel and Titanic Hydra scales Shen's shields and fixes his waveclear."
  },
  "singed": {
    "archetype": "AP Disruption Skirmisher",
    "coreAhead": [
      "rylais_crystal_scepter",
      "liandrys_torment",
      "riftmaker"
    ],
    "coreBehind": [
      "rylais_crystal_scepter",
      "force_of_nature",
      "amaranths_twinguard"
    ],
    "altCore": [
      "liandrys_torment",
      "cosmic_drive",
      "bloodletters_curse"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "phase_rush",
    "kitNotes": "Poison Trail constantly applies Rylai's slow, Liandry's burn, and Riftmaker omnivamp during ult."
  },
  "sion": {
    "archetype": "HP-Stacking Juggernaut Tank",
    "coreAhead": [
      "heartsteel",
      "titanic_hydra",
      "amaranths_twinguard"
    ],
    "coreBehind": [
      "sunfire_aegis",
      "dawnshroud",
      "mantle_of_the_twelfth_hour"
    ],
    "altCore": [
      "heartsteel",
      "sunfire_aegis",
      "mantle_of_the_twelfth_hour"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Soul Furnace infinite HP scaling compounds directly with Heartsteel, Titanic Hydra, and Mantle."
  },
  "skarner": {
    "archetype": "HP-Scaling Vanguard Tank",
    "coreAhead": [
      "heartsteel",
      "dawnshroud",
      "mantle_of_the_twelfth_hour"
    ],
    "coreBehind": [
      "dawnshroud",
      "mantle_of_the_twelfth_hour",
      "amaranths_twinguard"
    ],
    "altCore": [
      "heartsteel",
      "titanic_hydra",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "grasp_of_the_undying",
    "kitNotes": "Heartsteel scales Skarner's Q boulder damage and W shield while Dawnshroud triggers off E/R CC and Mantle locks in frontline survivability."
  },
  "smolder": {
    "archetype": "Scaling Spellcaster Marksman",
    "coreAhead": [
      "essence_reaver",
      "spear_of_shojin",
      "mortal_reminder"
    ],
    "coreBehind": [
      "essence_reaver",
      "spear_of_shojin",
      "immortal_shieldbow"
    ],
    "altCore": [
      "essence_reaver",
      "spear_of_shojin",
      "rapid_firecannon"
    ],
    "bootsAhead": "boots_of_dynamism",
    "keystone": "fleet_footwork",
    "kitNotes": "Essence Reaver sustains constant Q stacking while Spear of Shojin amplifies Q ability damage."
  },
  "sylas": {
    "archetype": "AP Bruiser Skirmisher",
    "coreAhead": [
      "lich_bane",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "coreBehind": [
      "rod_of_ages",
      "riftmaker",
      "zhonyas_hourglass"
    ],
    "altCore": [
      "riftmaker",
      "cosmic_drive",
      "bloodletters_curse"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "conqueror",
    "kitNotes": "Lich Bane and Riftmaker pair with Petricite Burst weaving for burst and second-rotation W healing."
  },
  "teemo": {
    "archetype": "AP On-Hit Marksman",
    "coreAhead": [
      "liandrys_torment",
      "nashors_tooth",
      "infinity_orb"
    ],
    "coreBehind": [
      "liandrys_torment",
      "nashors_tooth",
      "zhonyas_hourglass"
    ],
    "altCore": [
      "nashors_tooth",
      "riftmaker",
      "rabadons_deathcap"
    ],
    "bootsAhead": "boots_of_mana",
    "keystone": "fleet_footwork",
    "kitNotes": "Liandry's extends Toxic Shot and shroom burns while Nashor's Tooth multiplies on-hit AP DPS."
  },
  "tryndamere": {
    "archetype": "Crit Split-Push Skirmisher",
    "coreAhead": [
      "the_collector",
      "infinity_edge",
      "immortal_shieldbow"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "phantom_dancer",
      "infinity_edge"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "infinity_edge",
      "mortal_reminder"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Battle Fury crit pairs with Collector, Infinity Edge, and Lethal Tempo for lethal ult bursts."
  },
  "urgot": {
    "archetype": "Ranged Juggernaut",
    "coreAhead": [
      "black_cleaver",
      "hullbreaker",
      "steraks_gage"
    ],
    "coreBehind": [
      "black_cleaver",
      "steraks_gage",
      "deaths_dance"
    ],
    "altCore": [
      "black_cleaver",
      "deaths_dance",
      "amaranths_twinguard"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "empowerment",
    "kitNotes": "Purge's rapid-fire autos stack Empowerment and Black Cleaver instantly while Hullbreaker anchors side-lane brawls."
  },
  "vayne": {
    "archetype": "On-Hit Anti-Tank Marksman",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "guinsoos_rageblade",
      "terminus"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "wits_end",
      "terminus"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "phantom_dancer",
      "immortal_shieldbow"
    ],
    "bootsAhead": "berserkers_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "BotRK, Rageblade, and Terminus maximize Silver Bolts true-damage procs with lifesteal and mixed resistances."
  },
  "vladimir": {
    "archetype": "Scaling Battlemage",
    "coreAhead": [
      "cosmic_drive",
      "infinity_orb",
      "rabadons_deathcap"
    ],
    "coreBehind": [
      "riftmaker",
      "cosmic_drive",
      "bloodletters_curse"
    ],
    "altCore": [
      "riftmaker",
      "rabadons_deathcap",
      "bloodletters_curse"
    ],
    "bootsAhead": "ionian_boots",
    "keystone": "phase_rush",
    "kitNotes": "Haste and speed from Cosmic Drive and Phase Rush fuel Crimson Rush uptime while AP scales bonus HP."
  },
  "volibear": {
    "archetype": "Hybrid AP/AD Juggernaut",
    "coreAhead": [
      "dusk_and_dawn",
      "riftmaker",
      "nashors_tooth"
    ],
    "coreBehind": [
      "dusk_and_dawn",
      "riftmaker",
      "bloodletters_curse"
    ],
    "altCore": [
      "divine_sunderer",
      "black_cleaver",
      "steraks_gage"
    ],
    "bootsAhead": "plated_steelcaps",
    "keystone": "conqueror",
    "kitNotes": "Dusk and Dawn plus Riftmaker supercharge passive AP attack speed and E shields alongside W2 sustain."
  },
  "wukong": {
    "archetype": "Teamfight Diver Fighter",
    "coreAhead": [
      "trinity_force",
      "sundered_sky",
      "seryldas_grudge"
    ],
    "coreBehind": [
      "trinity_force",
      "sundered_sky",
      "black_cleaver"
    ],
    "altCore": [
      "trinity_force",
      "black_cleaver",
      "steraks_gage"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "conqueror",
    "kitNotes": "Trinity Force amplifies Crushing Blow's range and shred while Sundered Sky and Conqueror sustain Wukong through double Cyclone."
  },
  "yasuo": {
    "archetype": "Melee Crit Skirmisher",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "immortal_shieldbow",
      "infinity_edge"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "immortal_shieldbow",
      "deaths_dance"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "phantom_dancer",
      "infinity_edge"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Blade of the Ruined King caps Q cooldown early before Shieldbow and Infinity Edge unlock Yasuo's doubled 100% crit spike."
  },
  "yone": {
    "archetype": "Melee Crit Skirmisher",
    "coreAhead": [
      "blade_of_the_ruined_king",
      "immortal_shieldbow",
      "infinity_edge"
    ],
    "coreBehind": [
      "blade_of_the_ruined_king",
      "immortal_shieldbow",
      "deaths_dance"
    ],
    "altCore": [
      "blade_of_the_ruined_king",
      "wits_end",
      "infinity_edge"
    ],
    "bootsAhead": "gluttonous_greaves",
    "keystone": "lethal_tempo",
    "kitNotes": "Blade of the Ruined King supplies attack speed and sustain for Soul Unbound trades before Shieldbow and Infinity Edge hit 100% crit."
  }
}
