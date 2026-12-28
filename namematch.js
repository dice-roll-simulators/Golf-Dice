// Decides whether two player names are too close to both exist in the game.
// Shared by the app (every newly generated prospect or club pro is checked
// against every name ever used) and by build-app-data.js (hand-entered
// player lists are checked the same way). render-app.js inlines this file.
//
// Too close means any of:
//   - the same once accents, "ae"/"ä"-style spellings, hyphens, dots,
//     apostrophes, spacing and Jr/III suffixes are ignored
//   - the same words in another order (Dou Zecheng / Zecheng Dou)
//   - one letter different overall (Stephen / Stephan)
//   - the same (or one-letter-off) surname with a similar forename: a short
//     form (Matt / Matthew), initials (S.H. / Sung-ho) or a near spelling
// A different forename on the same surname (Nicolai / Rasmus Højgaard) is fine.

function foldName(s) {
  return String(s).toLowerCase()
    .replace(/ø/g, 'o').replace(/æ/g, 'a').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/aa/g, 'a');
}

// Short forms that count as the same forename.
const FORENAME_GROUPS = [
  'william will bill billy willie liam', 'michael mike mick mickey', 'matthew matt matty mathew', 'matthias mathias matti mats',
  'nicholas nick nicolas nico nicky', 'thomas tom tommy thom', 'benjamin ben benny benji', 'alexander alex sandy', 'daniel dan danny',
  'james jim jimmy jamie', 'robert rob bob bobby robbie', 'richard rick ricky dick rich richie', 'samuel sam sammy', 'joseph joe joey',
  'john johnny jon jonathan jack', 'charles charlie chuck chas', 'edward ed eddie ted teddy', 'andrew andy drew', 'anthony tony',
  'christopher chris christoffer', 'cameron cam', 'zachary zach zack zac', 'stephen steven stephan steve stefan', 'patrick pat paddy',
  'david dave davy', 'gregory greg', 'jeffrey jeff geoffrey geoff', 'kenneth ken kenny', 'ronald ron ronnie', 'douglas doug',
  'frederick fred freddie freddy', 'lawrence larry laurie', 'gerald gerry jerry', 'peter pete pieter', 'timothy tim',
  'nathan nathaniel nate nat', 'joshua josh', 'jacob jake', 'maximilian max', 'leonard len lenny', 'harold hal harry', 'eugene gene',
  'russell russ', 'walter walt wally', 'vernon vern', 'clifford cliff', 'henry hank', 'louis lou louie', 'victor vic',
  'raymond ray', 'francis frank fran', 'oliver ollie', 'alfred alfie alf', 'theodore theo', 'sebastian seb', 'gordon gordy',
].map(g => g.split(' ').map(foldName));

function nameRecord(name) {
  const words = [], initials = [];
  String(name).trim().split(/\s+/).forEach(raw => {
    // "S.H.", "K.H." or "JT": the letters are initials, not a forename
    const isInitials = /^([A-Z]\.){1,3}[A-Z]?$/.test(raw) || /^[A-Z]{1,3}\.?$/.test(raw);
    const w = foldName(raw).replace(/[^a-z-]/g, '');
    if (!w || /^(jr|sr|ii|iii|iv)$/.test(w)) return;
    words.push(w.replace(/-/g, ''));
    initials.push(isInitials ? w.replace(/-/g, '') : w.split('-').filter(Boolean).map(p => p[0]).join(''));
  });
  const n = words.length;
  const rotations = words.map((_, i) => words.slice(i).concat(words.slice(0, i)).join(''));
  // [forename, surname] read both ways round
  const part = (fore, sur) => ({
    fore: fore.map(i => words[i]).join(''), sur: words[sur],
    init: fore.map(i => initials[i]).join(''),
    isInit: fore.length > 0 && fore.every(i => initials[i] === words[i]),
  });
  const idx = words.map((_, i) => i);
  const forward = n > 1 ? part(idx.slice(0, n - 1), n - 1) : null;
  const reversed = n > 1 ? part(idx.slice(1), 0) : null;
  return { name, joined: words.join(''), rotations, forward, reversed };
}

function oneEditApart(a, b) { // true when a and b differ by at most one letter
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

function similarForename(a, b) {
  if (a.fore === b.fore) return true;
  if (a.isInit || b.isInit) return a.init === b.init || (Math.min(a.init.length, b.init.length) === 1 && a.init[0] === b.init[0]);
  const short = a.fore.length <= b.fore.length ? a.fore : b.fore;
  const long = short === a.fore ? b.fore : a.fore;
  if (short.length >= 3 && long.startsWith(short)) return true;
  if (short.length >= 4 && oneEditApart(a.fore, b.fore)) return true;
  return FORENAME_GROUPS.some(g => g.includes(a.fore) && g.includes(b.fore));
}

function similarSurname(a, b) {
  return a === b || (Math.min(a.length, b.length) >= 4 && oneEditApart(a, b));
}

function recordsTooClose(a, b) {
  if (!a.joined || !b.joined) return false;
  for (const r of a.rotations) {
    if (r === b.joined) return true;
    if (Math.min(r.length, b.joined.length) >= 6 && oneEditApart(r, b.joined)) return true;
  }
  if (!a.forward || !b.forward) return false;
  return [b.forward, b.reversed].some(o => similarSurname(a.forward.sur, o.sur) && similarForename(a.forward, o));
}

function namesTooClose(a, b) { return recordsTooClose(nameRecord(a), nameRecord(b)); }

// A growing list of names that new ones are checked against.
function makeNameIndex(names) {
  const records = [], seen = new Set();
  const index = {
    add(name) {
      if (!name || seen.has(name)) return;
      seen.add(name);
      records.push(nameRecord(name));
    },
    // the existing name that rules this one out, or null if it's free to use
    clash(name) {
      const r = nameRecord(name);
      const hit = records.find(o => recordsTooClose(r, o));
      return hit ? hit.name : null;
    },
  };
  (names || []).forEach(n => index.add(n));
  return index;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { foldName, namesTooClose, makeNameIndex };
