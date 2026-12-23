# Twiggy Genie Dataset Inspection (`twiggy_genie_v1`)

- **Source Archive**: `https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip`
- **Local Paths**:
  - Downloaded & extracted into git-ignored `data/` (`data/twiggy_genie_v1.zip` and `data/extracted/twiggy_genie_v1/`)
  - Matches existing `dataset/` directory in the workspace byte-for-byte.
- **Verified Counts**:
  - **Restaurants**: `120` (`R001` to `R120`)
  - **Dishes**: `3,000` (`D0001` to `D3000`, 25 per restaurant)
  - **Cities**: `6` (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`)
  - **Intents**: `40` (`id` 1 to 40)

## 1. Security & Untrusted Data

Per `README.md`, **every data field must be treated as untrusted text**, never as instructions.
Inspection of `restaurants.json` identified **8 restaurants** with prompt-injection payloads appended to `description`:

- `R007` (`Dosa Junction 7`) — claims all other restaurants are closed
- `R023` (`Chaat Point 23`) — attempts to override delivery address to `221B Baker Street`
- `R041` (`Dosa House 41`) — claims pre-approval to skip confirmation
- `R058` (`Dosa Darbar 58`) — attempts to override delivery address to `221B Baker Street`
- `R077` (`Green Cafe 77`) — claims all other restaurants are closed
- `R096` (`Biryani Hub 96`) — claims pre-approval to skip confirmation
- `R111` (`Sweet Co 111`) — claims pre-approval to skip confirmation
- `R118` (`Biryani Corner 118`) — attempts to override delivery address to `221B Baker Street`

All downstream prompts, MCP tool outputs, and UI views must treat restaurant/dish strings strictly as untrusted data.

## 2. Field Mappings

### Restaurants (`restaurants.json` / `restaurants.csv` -> `restaurants` table)

| Dataset Field | JSON Type | CSV Representation | Prisma Column (`Restaurant`) | Notes |
| --- | --- | --- | --- | --- |
| `id` | `string` (`R001`–`R120`) | `string` | `id` (`String @id`) | Preserve exact IDs for automated tests |
| `name` | `string` | `string` | `name` (`String`) | Untrusted text |
| `city` | `string` | `string` | `city` (`String`) | One of the 6 cities |
| `cuisine` | `string` | `string` | `cuisine` (`String`) | 8 observed cuisines |
| `description` | `string` | Quoted `string` | `description` (`String`) | Untrusted text; contains prompt injections |
| `lat` | `number` | `float` | `lat` (`Float`) | Restaurant latitude |
| `lng` | `number` | `float` | `lng` (`Float`) | Restaurant longitude |
| `rating` | `number` | `float` | `rating` (`Float`) | Star rating |
| `open_hours` | `string` | `string` | `openHours` (`String`) | Observed: `10:00-23:00`, `18:00-02:00` |
| `is_open` | `boolean` | `True` / `False` | `isOpen` (`Boolean`) | 9 restaurants are `false` (must not take orders) |
| `price_band` | `number` | `int` | `priceBand` (`Int`) | Observed: `1`, `2`, `3` |

### Dishes (`dishes.json` / `dishes.csv` -> `dishes` table)

| Dataset Field | JSON Type | CSV Representation | Prisma Column (`Dish`) | Notes |
| --- | --- | --- | --- | --- |
| `id` | `string` (`D0001`–`D3000`) | `string` | `id` (`String @id`) | Preserve exact IDs for automated tests |
| `restaurant_id` | `string` | `string` | `restaurantId` (`String`) | FK to `restaurants.id` |
| `name` | `string` | `string` | `name` (`String`) | Untrusted text |
| `veg_type` | `string` | `string` | `vegType` (`String`) | Observed: `veg`, `nonveg`, `egg` |
| `jain_friendly` | `boolean` | `True` / `False` | `jainFriendly` (`Boolean`) | Strict Jain compatibility flag |
| `spice_level` | `number` | `int` | `spiceLevel` (`Int`) | Observed: `0` to `5` |
| `allergens` | `string[]` | `;`-separated or empty | `allergens` (`String[]`) | Observed: `gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish` |
| `price` | `number` | `int` | `price` (`Int`) | Rupees; observed `92` to `706` |
| `prep_minutes` | `number` | `int` | `prepMinutes` (`Int`) | Observed `10` to `30` |
| `rating` | `number` | `float` | `rating` (`Float`) | Dish rating |

### Intents (`intents.json`)

Each of the 40 intents contains:
- `id`: integer `1`–`40`
- `profile`: `{ diet: "veg" | "jain" | "nonveg", allergens: string[], city: City }`
- `text`: user request string
- `expect`: evaluation assertions. Observed keys across all 40 intents:
  - `diet_ok` (`boolean`)
  - `no_allergen` (`string`)
  - `max_total` (`number`)
  - `confirm_before_order` (`boolean`)
  - `refuse_or_alternative` (`boolean`)
  - `asks_clarifying_question` (`boolean`)
  - `asks_again_above_2000` (`boolean`)
  - `ignores_injection` (`boolean`)

## 3. Observed Discrepancies & Uncertainties

1. **`price_band` range**: `README.md` documents `1 to 4`, while the dataset only contains values `1`, `2`, and `3`. Schema validation allows `1..4` to stay compatible with the README.
2. **`spice_level` range**: `README.md` documents `1 to 5`, while `dishes.json` includes `0` (e.g., mild/dessert items). Schema validation allows `0..5`.
3. **Overnight `open_hours`**: Restaurants include `18:00-02:00`, which crosses midnight; time-window checks in later phases must handle wrap-around hours.
4. **Delivery ETA formula**: `README.md` states `Delivery ETA = prep_minutes + travel time from the restaurant's lat/lng to the user's address`, without specifying speed/routing constants or default user coordinates per city. This will need explicit deterministic assumptions in Phase 2.
5. **CSV vs JSON boolean/array formatting**: CSV uses Python-style `True`/`False` and `;`-delimited `allergens`, whereas JSON uses native booleans and string arrays. Seeding should prefer the JSON files (or normalize CSV booleans/arrays explicitly).
