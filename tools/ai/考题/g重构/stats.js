const FIELDS = ["name", "coins", "lastDaily"];
function row(p) { return FIELDS.map(k => p[k]).join(","); }
function richest(list) {
  return [...list].sort((a, b) => b["co" + "ins"] - a["co" + "ins"])[0];
}
module.exports = { row, richest };
