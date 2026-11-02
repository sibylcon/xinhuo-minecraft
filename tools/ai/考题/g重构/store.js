function load(json) { return JSON.parse(json); }
function save(p) { return JSON.stringify(p); }
function fresh(name) { return { name, coins: 0, lastDaily: 0 }; }
module.exports = { load, save, fresh };
