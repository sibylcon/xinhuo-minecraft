const sent = new Set();

function deliver(player, mailId, gold) {
  if (sent.has(mailId)) return false;
  sent.add(mailId);
  player.balance += gold;
  return true;
}

// null 和 undefined 都当未设置
function nameOf(p) {
  return p.alias != null ? p.alias : p.name;
}

function isEmpty(o) {
  return Object.keys(o).length === 0;
}

function truthyFlags(list) {
  return list.filter(Boolean);
}

module.exports = { deliver, nameOf, isEmpty, truthyFlags };
