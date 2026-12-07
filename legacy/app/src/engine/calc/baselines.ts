// Empirical calibration anchors are intentionally role-aware: frontline tanks
// create damage through rotations and space, while enchanters create most of
// their value through healing/shielding rather than raw damage.
export const ENGINE_20M_DAMAGE_BASELINES = {
  Marksman: 37000,
  Mage: 33000,
  Fighter: 30000,
  Slayer: 32000,
  Tank: 26000,
  Enchanter: 9000,
  Catcher: 16000,
} as const;
