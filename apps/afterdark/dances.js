import { createMoves } from "/_rt/moves.js";

export { MOVES, MOVE_IDS, DEFAULT_MOVES, moveById, isMoveId, isServedMove, LIB_URL } from "/_rt/moves.js";
export const { moveUrl, loadCatalog, getCatalog, libTierOf, tiersFor } = createMoves(new URL("./", import.meta.url).href);
