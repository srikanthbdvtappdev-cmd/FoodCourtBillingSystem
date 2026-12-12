/**
 * C3L Food Court — menu data extracted from the uploaded menu board photos.
 * This module is the single source of truth used to:
 *   1. seed the local demo SQLite database (scripts/seed-sqlite.ts)
 *   2. generate the Supabase setup SQL (scripts/gen-supabase-sql.ts)
 *
 * Extraction notes (from the photos):
 *  - Cart 1 C3L Desserts, Cart 2 C3L Chaats, Cart 3 C3L Fast Food and Biryani, Cart 4 C3L Crumb Rasoi.
 *  - Several item names on the boards are blacked out / unreadable; those are NOT invented here.
 *    (Listed at the bottom as REDACTED_ITEMS — the owner adds them in Admin.)
 *  - Where the board prints two prices with no size label (desserts, fried rice), the stall's own
 *    Half/Full convention (printed on the same boards) is used: lower price = base/Half/Regular,
 *    higher price = Full/Large. The owner can rename variants in Admin.
 */

export type FoodType = "veg" | "egg" | "nonveg";

export interface SeedStall {
  id: number;
  name: string;
  tagline: string;
  emoji: string;
  sort: number;
}

export interface SeedItem {
  stall_id: number;
  name: string; // display name (as on the board, plus variant suffix)
  price: number; // INR
  category: string; // section header from the board
  type: FoodType;
}

export const SEED_STALLS: SeedStall[] = [
  { id: 1, name: "C3L Desserts", tagline: "Choco3Licious • Fresh • Tasty • Delicious", emoji: "🍫", sort: 1 },
  { id: 2, name: "C3L Chaats", tagline: "Fresh • Tasty • Delicious", emoji: "🥗", sort: 2 },
  { id: 3, name: "C3L Fast Food and Biryani", tagline: "Good Food • Great Taste", emoji: "🍜", sort: 3 },
  { id: 4, name: "C3L Crumb Rasoi", tagline: "Burgers • Rolls • Pancakes • Shakes", emoji: "🍔", sort: 4 },
];

const S1 = 1, S2 = 2, S3 = 3, S4 = 4;

export const SEED_ITEMS: SeedItem[] = [
  // ============ CART 1 — C3L Desserts ============
  // CHOCO DIPS
  { stall_id: S1, name: "Choco Dip Little Hearts", price: 15, category: "Choco Dips", type: "veg" },
  { stall_id: S1, name: "Choco Dip Marshmallow", price: 20, category: "Choco Dips", type: "veg" },
  { stall_id: S1, name: "Choco Dip Strawberry", price: 25, category: "Choco Dips", type: "veg" },
  // CHOCO FRUITS (two prices on board; Regular = lower, Large = higher)
  { stall_id: S1, name: "Choco Strawberry (Regular)", price: 89, category: "Choco Fruits", type: "veg" },
  { stall_id: S1, name: "Choco Strawberry (Large)", price: 109, category: "Choco Fruits", type: "veg" },
  { stall_id: S1, name: "Choco Apple (Regular)", price: 69, category: "Choco Fruits", type: "veg" },
  { stall_id: S1, name: "Choco Apple (Large)", price: 89, category: "Choco Fruits", type: "veg" },
  { stall_id: S1, name: "Choco Banana (Regular)", price: 59, category: "Choco Fruits", type: "veg" },
  { stall_id: S1, name: "Choco Banana (Large)", price: 79, category: "Choco Fruits", type: "veg" },
  // MASKA AND SPECIAL BUNS (readable items only)
  { stall_id: S1, name: "Classic Bun Maska", price: 39, category: "Maska and Special Buns", type: "veg" },
  { stall_id: S1, name: "Chocolate Maska Bun", price: 49, category: "Maska and Special Buns", type: "veg" },
  { stall_id: S1, name: "Banana Chocolate Bun", price: 59, category: "Maska and Special Buns", type: "veg" },
  // CHOCO CAKES
  { stall_id: S1, name: "Choco Brownie (Regular)", price: 79, category: "Choco Cakes", type: "veg" },
  { stall_id: S1, name: "Choco Brownie (Large)", price: 99, category: "Choco Cakes", type: "veg" },
  { stall_id: S1, name: "Choco Red Velvet (Regular)", price: 79, category: "Choco Cakes", type: "veg" },
  { stall_id: S1, name: "Choco Red Velvet (Large)", price: 99, category: "Choco Cakes", type: "veg" },
  { stall_id: S1, name: "Choco Plain Cake (Regular)", price: 59, category: "Choco Cakes", type: "veg" },
  { stall_id: S1, name: "Choco Plain Cake (Large)", price: 79, category: "Choco Cakes", type: "veg" },
  // CHOCO STICKS
  { stall_id: S1, name: "Oreo Stick", price: 79, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Apple Stick", price: 49, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Banana Stick", price: 59, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Brownie Stick", price: 59, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Marshmallow Stick", price: 69, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Strawberry Stick", price: 99, category: "Choco Sticks", type: "veg" },
  { stall_id: S1, name: "Fusion Stick", price: 119, category: "Choco Sticks", type: "veg" },
  // CHOCO FILLS (two prices; Regular/Large)
  { stall_id: S1, name: "Choco Fill Marshmallow (Regular)", price: 49, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Marshmallow (Large)", price: 69, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Oreo (Regular)", price: 49, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Oreo (Large)", price: 69, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Wafers (Regular)", price: 49, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Wafers (Large)", price: 69, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Little Hearts (Regular)", price: 49, category: "Choco Fills", type: "veg" },
  { stall_id: S1, name: "Choco Fill Little Hearts (Large)", price: 69, category: "Choco Fills", type: "veg" },
  // CHOCO3LICIOUS SPECIAL (readable items only)
  { stall_id: S1, name: "Fruit Choco Delight", price: 119, category: "Choco3Licious Special", type: "veg" },
  { stall_id: S1, name: "Crunchy Choco Brownie", price: 119, category: "Choco3Licious Special", type: "veg" },
  { stall_id: S1, name: "Triple Cake Delight", price: 149, category: "Choco3Licious Special", type: "veg" },
  { stall_id: S1, name: "Tiramisu", price: 149, category: "Choco3Licious Special", type: "veg" },
  { stall_id: S1, name: "Berry Brownie Delight", price: 149, category: "Choco3Licious Special", type: "veg" },
  { stall_id: S1, name: "Choco Fusion Platter", price: 199, category: "Choco3Licious Special", type: "veg" },
  // BEVERAGE
  { stall_id: S1, name: "Tea", price: 20, category: "Beverage", type: "veg" },
  { stall_id: S1, name: "Coffee", price: 25, category: "Beverage", type: "veg" },

  // ============ CART 2 — C3L Chaats ============
  // CHAATS (price rows verified line-by-line; one redacted row above Pani puri not included)
  { stall_id: S2, name: "Pani Puri (6 pcs)", price: 30, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Bhel Puri", price: 39, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Masala Puri", price: 49, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Corn Chat", price: 59, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Nippat Masala", price: 59, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Sev Puri", price: 69, category: "Chaats", type: "veg" },
  { stall_id: S2, name: "Dhahi Puri", price: 69, category: "Chaats", type: "veg" },
  // SPECIAL CHAATS (readable item only)
  { stall_id: S2, name: "Fruit Chaat", price: 99, category: "Special Chaats", type: "veg" },
  // PAV BHAJI
  { stall_id: S2, name: "Pav Bhaji (2 Pavs)", price: 99, category: "Pav Bhaji", type: "veg" },
  { stall_id: S2, name: "Cheese Pav Bhaji", price: 119, category: "Pav Bhaji", type: "veg" },
  { stall_id: S2, name: "Extra Pav", price: 20, category: "Pav Bhaji", type: "veg" },
  { stall_id: S2, name: "Extra Cheese", price: 20, category: "Pav Bhaji", type: "veg" },

  // ============ CART 3 — C3L Fast Food and Biryani ============
  // FRIED RICE (board prints two prices; Half/Full as per the stall's own starters convention)
  { stall_id: S3, name: "Veg Fried Rice (Half)", price: 49, category: "Fried Rice", type: "veg" },
  { stall_id: S3, name: "Veg Fried Rice (Full)", price: 79, category: "Fried Rice", type: "veg" },
  { stall_id: S3, name: "Gobi Fried Rice (Half)", price: 79, category: "Fried Rice", type: "veg" },
  { stall_id: S3, name: "Gobi Fried Rice (Full)", price: 99, category: "Fried Rice", type: "veg" },
  { stall_id: S3, name: "Chicken Fried Rice (Half)", price: 89, category: "Fried Rice", type: "nonveg" },
  { stall_id: S3, name: "Chicken Fried Rice (Full)", price: 119, category: "Fried Rice", type: "nonveg" },
  { stall_id: S3, name: "Egg Fried Rice (Half)", price: 79, category: "Fried Rice", type: "egg" },
  { stall_id: S3, name: "Egg Fried Rice (Full)", price: 99, category: "Fried Rice", type: "egg" },
  { stall_id: S3, name: "Chicken Schezwan Fried Rice", price: 129, category: "Fried Rice", type: "nonveg" },
  { stall_id: S3, name: "Egg Schezwan Fried Rice", price: 109, category: "Fried Rice", type: "egg" },
  // STARTERS (two redacted lines not included)
  { stall_id: S3, name: "Gobi Manchurian (Half)", price: 79, category: "Starters", type: "veg" },
  { stall_id: S3, name: "Gobi Manchurian (Full)", price: 99, category: "Starters", type: "veg" },
  { stall_id: S3, name: "Egg Chilli (Half)", price: 79, category: "Starters", type: "egg" },
  { stall_id: S3, name: "Egg Chilli (Full)", price: 99, category: "Starters", type: "egg" },
  { stall_id: S3, name: "Egg Bhurji", price: 49, category: "Starters", type: "egg" },
  { stall_id: S3, name: "Chilli Chicken Dry (Full)", price: 159, category: "Starters", type: "nonveg" },
  { stall_id: S3, name: "Chilli Chicken Gravy (Full)", price: 169, category: "Starters", type: "nonveg" },
  { stall_id: S3, name: "Chicken Schezwan Chilli", price: 179, category: "Starters", type: "nonveg" },
  // NOODLES
  { stall_id: S3, name: "Veg Noodles", price: 79, category: "Noodles", type: "veg" },
  { stall_id: S3, name: "Gobi Noodles", price: 99, category: "Noodles", type: "veg" },
  { stall_id: S3, name: "Chicken Noodles", price: 119, category: "Noodles", type: "nonveg" },
  { stall_id: S3, name: "Egg Noodles", price: 99, category: "Noodles", type: "egg" },
  // BIRYANI (board shows a single "Biryani ₹149"; type assumed non-veg, editable in Admin)
  { stall_id: S3, name: "Biryani", price: 149, category: "Biryani", type: "nonveg" },
  // KABAB (board: Half ₹89 / Full ₹129)
  { stall_id: S3, name: "Kabab (Half)", price: 89, category: "Kabab", type: "nonveg" },
  { stall_id: S3, name: "Kabab (Full)", price: 129, category: "Kabab", type: "nonveg" },

  // ============ CART 4 — C3L Crumb Rasoi ============
  // BURGERS
  { stall_id: S4, name: "Veg Classic Burger", price: 109, category: "Burgers", type: "veg" },
  { stall_id: S4, name: "Paneer Burger", price: 129, category: "Burgers", type: "veg" },
  // MULTIGRAIN ROLLS
  { stall_id: S4, name: "Veg Roll", price: 79, category: "Multigrain Rolls", type: "veg" },
  { stall_id: S4, name: "Mushroom Roll", price: 89, category: "Multigrain Rolls", type: "veg" },
  { stall_id: S4, name: "Paneer Roll", price: 99, category: "Multigrain Rolls", type: "veg" },
  { stall_id: S4, name: "Corn Roll", price: 89, category: "Multigrain Rolls", type: "veg" },
  // FRENCH FRIES
  { stall_id: S4, name: "Classic French Fries", price: 89, category: "French Fries", type: "veg" },
  { stall_id: S4, name: "Peri Peri French Fries", price: 99, category: "French Fries", type: "veg" },
  { stall_id: S4, name: "Cheese Loaded Fries", price: 129, category: "French Fries", type: "veg" },
  // SNACKS
  { stall_id: S4, name: "Potato Garlic Shots", price: 99, category: "Snacks", type: "veg" },
  { stall_id: S4, name: "Pizza Pocket", price: 79, category: "Snacks", type: "veg" },
  { stall_id: S4, name: "Spring Rolls", price: 69, category: "Snacks", type: "veg" },
  { stall_id: S4, name: "Veg Nuggets", price: 109, category: "Snacks", type: "veg" },
  { stall_id: S4, name: "Corn Cheese Balls", price: 109, category: "Snacks", type: "veg" },
  // MOJITOS
  { stall_id: S4, name: "Mint Mojito", price: 109, category: "Mojitos", type: "veg" },
  { stall_id: S4, name: "Blue Curaçao Mojito", price: 119, category: "Mojitos", type: "veg" },
  { stall_id: S4, name: "Watermelon Mojito", price: 109, category: "Mojitos", type: "veg" },
  // SANDWICHES
  { stall_id: S4, name: "Veg Sandwich", price: 99, category: "Sandwiches", type: "veg" },
  { stall_id: S4, name: "Paneer Sandwich", price: 119, category: "Sandwiches", type: "veg" },
  { stall_id: S4, name: "Corn Sandwich", price: 109, category: "Sandwiches", type: "veg" },
  { stall_id: S4, name: "Nutella Sandwich", price: 129, category: "Sandwiches", type: "veg" },
  { stall_id: S4, name: "Peanut Butter Banana Sandwich", price: 139, category: "Sandwiches", type: "veg" },
  // PANCAKES
  { stall_id: S4, name: "Double Chocolate Pancake", price: 129, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Triple Chocolate Pancake", price: 149, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Nutella Pancake", price: 159, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Kiwi Pancake", price: 129, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Banana Pancake", price: 119, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Strawberry Pancake", price: 139, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Blueberry Pancake", price: 149, category: "Pancakes", type: "veg" },
  { stall_id: S4, name: "Biscoff Pancake", price: 169, category: "Pancakes", type: "veg" },
  // MILKSHAKES
  { stall_id: S4, name: "Oreo Milkshake", price: 109, category: "Milkshakes", type: "veg" },
  { stall_id: S4, name: "Chocolate Milkshake", price: 99, category: "Milkshakes", type: "veg" },
  { stall_id: S4, name: "Vanilla Shake", price: 99, category: "Milkshakes", type: "veg" },
  { stall_id: S4, name: "KitKat Shake", price: 109, category: "Milkshakes", type: "veg" },
  // EXTRAS
  { stall_id: S4, name: "Extra Cheese", price: 25, category: "Extras", type: "veg" },
];

/**
 * Items on the boards that are blacked out / unreadable in the photos.
 * The owner should add these in Admin (prices were sometimes readable).
 */
export const REDACTED_ITEMS: { stall: string; price: number | null; note: string }[] = [
  { stall: "Cart 2 C3L Chaats", price: 30, note: "CHAATS row above Pani Puri (name covered)" },
  { stall: "Cart 2 C3L Chaats", price: 99, note: "SPECIAL CHAATS item 1 of 3 (name covered)" },
  { stall: "Cart 2 C3L Chaats", price: 99, note: "SPECIAL CHAATS item 2 of 3 (name covered)" },
  { stall: "Cart 3 C3L Fast Food", price: 189, note: "STARTERS line 6 (name covered)" },
  { stall: "Cart 3 C3L Fast Food", price: 179, note: "STARTERS line 8 (name covered)" },
  { stall: "Cart 1 C3L Desserts", price: 49, note: "BUN item 2 (name covered)" },
  { stall: "Cart 1 C3L Desserts", price: 49, note: "BUN item 4 'Gul…' (name covered)" },
  { stall: "Cart 1 C3L Desserts", price: 99, note: "BUN item 6 (name covered)" },
  { stall: "Cart 1 C3L Desserts", price: 119, note: "BUN item 7 '…Bun' (name covered)" },
  { stall: "Cart 1 C3L Desserts", price: 119, note: "CHOCO3LICIOUS SPECIAL items 2 & 3 (names covered)" },
  { stall: "Cart 1 C3L Desserts", price: 149, note: "CHOCO3LICIOUS SPECIAL items 5 & 6 (names covered)" },
  { stall: "Cart 1 C3L Desserts", price: 179, note: "CHOCO3LICIOUS SPECIAL item 10 'Che…' (name covered)" },
];

export const DEFAULT_SETTINGS: Record<string, string> = {
  hotel_name: "C3L Food Court",
  upi_id: "c3lfoodcourt@upi", // placeholder — owner sets the real UPI ID in Admin → Settings
  upi_payee_name: "C3L Food Court",
  currency: "INR",
};
