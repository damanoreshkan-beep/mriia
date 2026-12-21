/** Group visible records by technology, keeping every row and the strongest signal for list order. */
export function cellGroups(cells) {
  const groups = new Map();
  for (const cell of cells) {
    const type = String(cell.type ?? "").trim().toUpperCase();
    if (!groups.has(type)) groups.set(type, { key: `cell:${type}`, kind: "cell", type, rows: [], serving: false, rssi: -999 });
    const group = groups.get(type);
    group.rows.push(cell);
    group.serving ||= !!cell.serving;
    group.rssi = Math.max(group.rssi, cell.rssi ?? -999);
  }
  return groups.values();
}
