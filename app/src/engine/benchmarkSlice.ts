import { isBootItem } from "./optimize/itemPredicates";
import type { BuildConfig, Item } from "./types";

/**
 * Returns a copy of `build` containing only the first `count` completed
 * non-boot items in inventory order (boots are dropped). Used for the
 * "1-item" and "2-item" burst columns so they evaluate partial inventories.
 */
export function sliceBuildToItemCount(
  build: BuildConfig,
  itemMap: ReadonlyMap<string, Item>,
  count: number
): BuildConfig {
  const kept: string[] = [];
  for (const id of build.itemIds) {
    const item = itemMap.get(id);
    if (!item || isBootItem(item)) continue;
    if (kept.length >= count) break;
    kept.push(id);
  }
  return { ...build, itemIds: kept };
}
