/**
 * Real food photos for the seeded menu — one square JPEG per BASE dish
 * under public/food/<key>.jpg (fetched from web image search, resized offline).
 *
 * Variants share a photo: (Regular)/(Large)/(Half)/(Full) map to the same base
 * dish image. Items the owner adds later in Admin have no photo — the UI then
 * falls back to the stall's emoji gradient tile, so the grid never looks broken.
 *
 * KEEP IN SYNC with lib/menu-data.ts (names must match the seed exactly).
 */

/** exact item name -> photo key */
const KEY_BY_NAME: Record<string, string> = {
  // ============ CART 1 — C3L Desserts ============
  "Choco Dip Little Hearts": "choco-dip-little-hearts",
  "Choco Dip Marshmallow": "choco-dip-marshmallow",
  "Choco Dip Strawberry": "choco-dip-strawberry",
  "Choco Strawberry (Regular)": "choco-strawberry",
  "Choco Strawberry (Large)": "choco-strawberry",
  "Choco Apple (Regular)": "choco-apple",
  "Choco Apple (Large)": "choco-apple",
  "Choco Banana (Regular)": "choco-banana",
  "Choco Banana (Large)": "choco-banana",
  "Classic Bun Maska": "bun-maska",
  "Chocolate Maska Bun": "chocolate-bun",
  "Banana Chocolate Bun": "banana-chocolate-bun",
  "Choco Brownie (Regular)": "brownie",
  "Choco Brownie (Large)": "brownie",
  "Choco Red Velvet (Regular)": "red-velvet",
  "Choco Red Velvet (Large)": "red-velvet",
  "Choco Plain Cake (Regular)": "plain-choco-cake",
  "Choco Plain Cake (Large)": "plain-choco-cake",
  "Oreo Stick": "oreo-stick",
  "Apple Stick": "apple-stick",
  "Banana Stick": "banana-stick",
  "Brownie Stick": "brownie-stick",
  "Marshmallow Stick": "marshmallow-stick",
  "Strawberry Stick": "strawberry-stick",
  "Fusion Stick": "fusion-stick",
  "Choco Fill Marshmallow (Regular)": "choco-fill-marshmallow",
  "Choco Fill Marshmallow (Large)": "choco-fill-marshmallow",
  "Choco Fill Oreo (Regular)": "choco-fill-oreo",
  "Choco Fill Oreo (Large)": "choco-fill-oreo",
  "Choco Fill Wafers (Regular)": "choco-fill-wafers",
  "Choco Fill Wafers (Large)": "choco-fill-wafers",
  "Choco Fill Little Hearts (Regular)": "choco-dip-little-hearts",
  "Choco Fill Little Hearts (Large)": "choco-dip-little-hearts",
  "Fruit Choco Delight": "fruit-choco-delight",
  "Crunchy Choco Brownie": "crunchy-brownie",
  "Triple Cake Delight": "triple-cake",
  "Tiramisu": "tiramisu",
  "Berry Brownie Delight": "berry-brownie",
  "Choco Fusion Platter": "choco-platter",
  "Tea": "tea",
  "Coffee": "coffee",

  // ============ CART 2 — C3L Chaats ============
  "Pani Puri (6 pcs)": "pani-puri",
  "Bhel Puri": "bhel-puri",
  "Masala Puri": "masala-puri",
  "Corn Chat": "corn-chaat",
  "Nippat Masala": "nippat-masala",
  "Sev Puri": "sev-puri",
  "Dhahi Puri": "dahi-puri",
  "Fruit Chaat": "fruit-chaat",
  "Pav Bhaji (2 Pavs)": "pav-bhaji",
  "Cheese Pav Bhaji": "cheese-pav-bhaji",
  "Extra Pav": "extra-pav",
  "Extra Cheese": "cheese",

  // ============ CART 3 — C3L Fast Food and Biryani ============
  "Veg Fried Rice (Half)": "veg-fried-rice",
  "Veg Fried Rice (Full)": "veg-fried-rice",
  "Gobi Fried Rice (Half)": "gobi-fried-rice",
  "Gobi Fried Rice (Full)": "gobi-fried-rice",
  "Chicken Fried Rice (Half)": "chicken-fried-rice",
  "Chicken Fried Rice (Full)": "chicken-fried-rice",
  "Egg Fried Rice (Half)": "egg-fried-rice",
  "Egg Fried Rice (Full)": "egg-fried-rice",
  "Chicken Schezwan Fried Rice": "chicken-schezwan-rice",
  "Egg Schezwan Fried Rice": "egg-schezwan-rice",
  "Gobi Manchurian (Half)": "gobi-manchurian",
  "Gobi Manchurian (Full)": "gobi-manchurian",
  "Egg Chilli (Half)": "egg-chilli",
  "Egg Chilli (Full)": "egg-chilli",
  "Egg Bhurji": "egg-bhurji",
  "Chilli Chicken Dry (Full)": "chilli-chicken-dry",
  "Chilli Chicken Gravy (Full)": "chilli-chicken-gravy",
  "Chicken Schezwan Chilli": "chicken-schezwan-chilli",
  "Veg Noodles": "veg-noodles",
  "Gobi Noodles": "gobi-noodles",
  "Chicken Noodles": "chicken-noodles",
  "Egg Noodles": "egg-noodles",
  "Biryani": "biryani",
  "Kabab (Half)": "kabab",
  "Kabab (Full)": "kabab",

  // ============ CART 4 — C3L Crumb Rasoi ============
  "Veg Classic Burger": "veg-burger",
  "Paneer Burger": "paneer-burger",
  "Veg Roll": "veg-roll",
  "Mushroom Roll": "mushroom-roll",
  "Paneer Roll": "paneer-roll",
  "Corn Roll": "corn-roll",
  "Classic French Fries": "french-fries",
  "Peri Peri French Fries": "peri-peri-fries",
  "Cheese Loaded Fries": "cheese-fries",
  "Potato Garlic Shots": "potato-shots",
  "Pizza Pocket": "pizza-pocket",
  "Spring Rolls": "spring-rolls",
  "Veg Nuggets": "veg-nuggets",
  "Corn Cheese Balls": "corn-cheese-balls",
  "Mint Mojito": "mint-mojito",
  "Blue Curaçao Mojito": "blue-mojito",
  "Watermelon Mojito": "watermelon-mojito",
  "Veg Sandwich": "veg-sandwich",
  "Paneer Sandwich": "paneer-sandwich",
  "Corn Sandwich": "corn-sandwich",
  "Nutella Sandwich": "nutella-sandwich",
  "Peanut Butter Banana Sandwich": "pb-banana-sandwich",
  "Double Chocolate Pancake": "choco-pancake",
  "Triple Chocolate Pancake": "choco-pancake",
  "Nutella Pancake": "nutella-pancake",
  "Kiwi Pancake": "kiwi-pancake",
  "Banana Pancake": "banana-pancake",
  "Strawberry Pancake": "strawberry-pancake",
  "Blueberry Pancake": "blueberry-pancake",
  "Biscoff Pancake": "biscoff-pancake",
  "Oreo Milkshake": "oreo-shake",
  "Chocolate Milkshake": "chocolate-shake",
  "Vanilla Shake": "vanilla-shake",
  "KitKat Shake": "kitkat-shake",
};

/** case-insensitive lookup map (survives owner tweaks to capitalisation) */
const LOOKUP = new Map<string, string>(
  Object.entries(KEY_BY_NAME).map(([name, key]) => [name.toLowerCase(), key])
);

/** Photo URL for a menu item name, or null when it has no photo yet. */
export function foodImageFor(name: string): string | null {
  const key = LOOKUP.get((name ?? "").trim().toLowerCase());
  return key ? `/food/${key}.jpg` : null;
}
