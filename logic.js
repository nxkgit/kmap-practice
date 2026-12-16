"use strict";
// Truth-table and Karnaugh-map logic. Outputs are "0", "1" or "X" (don't care),
// indexed by minterm number with the first variable as the most significant bit.

const NAMES = ["A", "B", "C", "D"];
const GRAY = [[0], [0, 1], [0, 1, 3, 2]]; // by number of bits

// Rows take the first half of the variables, columns take the rest.
function layout(n) {
  const rowBits = Math.floor(n / 2), colBits = n - rowBits;
  return {
    rowVars: NAMES.slice(0, rowBits), colVars: NAMES.slice(rowBits, n),
    rows: GRAY[rowBits], cols: GRAY[colBits], rowBits, colBits,
    minterm: (r, c) => (GRAY[rowBits][r] << colBits) | GRAY[colBits][c]
  };
}

const bit = (m, i, n) => (m >> (n - 1 - i)) & 1;

/* ---------- reading an expression ---------- */

// Returns a tree: {t:"const",v} {t:"var",i} {t:"not",a} {t:"and",a:[]} {t:"or",a:[]}
function parse(text, n) {
  const src = text.replace(/^\s*[A-Za-z]\s*\([^)]*\)\s*=|^\s*[FfGgZz]\s*=/, "")
    .replace(/[’‘′`´]/g, "'").replace(/\s+/g, " ").trim();
  if (!src) throw new Error("Type an expression first.");
  let pos = 0;
  const peek = () => { while (src[pos] === " ") pos++; return src[pos]; };

  function or() {
    const parts = [and()];
    while ("+|∨".includes(peek() || "?")) { pos++; parts.push(and()); }
    return parts.length > 1 ? { t: "or", a: parts } : parts[0];
  }
  function and() {
    const parts = [unary()];
    for (;;) {
      const ch = peek();
      if (ch && "*·•&.∧".includes(ch)) { pos++; parts.push(unary()); }
      else if (ch && /[A-Za-z01(!~¬]/.test(ch)) parts.push(unary());
      else break;
    }
    return parts.length > 1 ? { t: "and", a: parts } : parts[0];
  }
  function unary() {
    const ch = peek();
    if (ch && "!~¬".includes(ch)) { pos++; return { t: "not", a: unary() }; }
    let node = atom();
    while (peek() === "'") { pos++; node = { t: "not", a: node }; }
    return node;
  }
  function atom() {
    const ch = peek();
    if (ch === undefined) throw new Error("The expression ends too soon.");
    pos++;
    if (ch === "(") {
      const inner = or();
      if (peek() !== ")") throw new Error("A “)” is missing.");
      pos++;
      return inner;
    }
    if (ch === "0" || ch === "1") return { t: "const", v: +ch };
    const i = NAMES.indexOf(ch.toUpperCase());
    if (i >= 0 && i < n) return { t: "var", i };
    if (/[A-Za-z]/.test(ch)) throw new Error(`“${ch}” isn't a variable here. Use ${NAMES.slice(0, n).join(", ")}.`);
    throw new Error(`I can't read “${ch}”. Use ' for NOT and + for OR.`);
  }

  const tree = or();
  if (peek() !== undefined) throw new Error(`I can't read “${peek()}” where it is.`);
  return tree;
}

function evaluate(node, m, n) {
  switch (node.t) {
    case "const": return node.v;
    case "var": return bit(m, node.i, n);
    case "not": return 1 - evaluate(node.a, m, n);
    case "and": return node.a.every(x => evaluate(x, m, n)) ? 1 : 0;
    default: return node.a.some(x => evaluate(x, m, n)) ? 1 : 0;
  }
}

// A variable with any number of NOTs on it, or null.
function literal(node) {
  let nots = 0;
  while (node.t === "not") { nots++; node = node.a; }
  return node.t === "var" ? { i: node.i, neg: nots % 2 } : null;
}

const flatten = (node, type) => node.t === type ? node.a.flatMap(x => flatten(x, type)) : [node];

// form "sop": OR of ANDs of literals. form "pos": AND of ORs of literals.
// Returns the list of terms (each a list of literals), or null if it isn't in that form.
function terms(tree, form) {
  if (tree.t === "const") return [];
  const [outer, inner] = form === "sop" ? ["or", "and"] : ["and", "or"];
  const out = [];
  for (const part of flatten(tree, outer)) {
    const lits = flatten(part, inner).map(literal);
    if (lits.includes(null)) return null;
    out.push(lits);
  }
  return out;
}

/* ---------- finding the minimum answer ---------- */

// An implicant covers every m with (m & mask) === value.
function primes(n, allowed) {
  const found = [];
  for (let mask = 0; mask < 1 << n; mask++) {
    for (let value = 0; value < 1 << n; value++) {
      if (value & ~mask) continue;
      const cells = [];
      for (let m = 0; m < 1 << n; m++) if ((m & mask) === value) cells.push(m);
      if (cells.every(m => allowed.has(m))) found.push({ mask, value, cells });
    }
  }
  // Prime: no other implicant uses a strict subset of its literals and still contains it.
  return found.filter(p => !found.some(q => q !== p && (q.mask & p.mask) === q.mask && (p.value & q.mask) === q.value));
}

const ones = x => x.toString(2).split("1").length - 1;

// Fewest terms, then fewest literals. want = "1" for SOP, "0" for POS.
function minimize(n, out, want) {
  const need = [], allowed = new Set();
  out.forEach((v, m) => {
    if (v === want) need.push(m);
    if (v === want || v === "X") allowed.add(m);
  });
  const all = primes(n, allowed);
  let best = null;
  const cost = list => list.length * 100 + list.reduce((sum, p) => sum + ones(p.mask), 0);
  (function search(chosen, left) {
    if (best && cost(chosen) >= cost(best)) return;
    if (!left.length) { best = chosen; return; }
    // Branch on the cell with the fewest ways to cover it.
    let options = null;
    for (const m of left) {
      const o = all.filter(p => p.cells.includes(m));
      if (!options || o.length < options.length) options = o;
    }
    for (const p of options) search([...chosen, p], left.filter(m => !p.cells.includes(m)));
  })([], need);
  return best;
}

// Write a minimum cover as text.
function show(n, cover, form, isConstant) {
  if (isConstant !== undefined) return String(isConstant);
  const parts = cover.map(p => {
    const lits = [];
    for (let i = 0; i < n; i++) {
      const b = 1 << (n - 1 - i);
      if (!(p.mask & b)) continue;
      const one = Boolean(p.value & b);
      // In a product of sums, each literal is the complement of the cell's bit.
      lits.push(NAMES[i] + ((form === "sop" ? one : !one) ? "" : "'"));
    }
    return form === "sop" ? lits.join("") : lits.length > 1 && cover.length > 1 ? `(${lits.join(" + ")})` : lits.join(" + ");
  });
  return parts.join(form === "sop" ? " + " : "");
}

function solve(n, out, form) {
  const want = form === "sop" ? "1" : "0", other = form === "sop" ? "0" : "1";
  // Constant functions have no literals.
  if (!out.includes(want)) return { text: form === "sop" ? "0" : "1", terms: 0, literals: 0 };
  if (!out.includes(other)) return { text: form === "sop" ? "1" : "0", terms: 0, literals: 0 };
  const cover = minimize(n, out, want);
  return { text: show(n, cover, form), terms: cover.length, literals: cover.reduce((s, p) => s + ones(p.mask), 0) };
}

/* ---------- checking an answer ---------- */

// status: "error" | "wrong" | "form" | "long" | "ok"
function check(text, n, out, form) {
  let tree;
  try { tree = parse(text, n); } catch (e) { return { status: "error", message: e.message }; }
  const bad = out.findIndex((v, m) => v !== "X" && evaluate(tree, m, n) !== +v);
  if (bad >= 0) {
    const inputs = NAMES.slice(0, n).map((name, i) => `${name}=${bit(bad, i, n)}`).join(", ");
    return { status: "wrong", row: bad, message: `Not equivalent to the table. At ${inputs} yours gives ${1 - out[bad]}, but F is ${out[bad]}.` };
  }
  const name = form === "sop" ? "sum of products" : "product of sums";
  const list = terms(tree, form);
  if (!list) return { status: "form", message: `It matches the table, but it isn't written as a ${name}.` };
  const min = solve(n, out, form);
  const literals = list.reduce((s, t) => s + t.length, 0);
  // A constant answer has no literals; otherwise count terms and literals.
  if (list.length > min.terms || literals > min.literals) {
    return { status: "long", message: `Correct, but not minimal. Yours has ${list.length} term(s) and ${literals} literal(s); the minimum has ${min.terms} and ${min.literals}.` };
  }
  return { status: "ok", message: `Correct and minimal ${name}.` };
}

/* ---------- checking groups on the map ---------- */
// want = "1" (grouping ones, for SOP) or "0" (grouping zeros, for POS).

// The implicant matching a set of squares, or null if they don't form a legal group.
function implicant(cells, n) {
  if (!cells.length) return null;
  let mask = (1 << n) - 1;
  for (const m of cells) mask &= ~(m ^ cells[0]);
  // Legal when the squares are every combination of the bits that change.
  return cells.length === 1 << (n - ones(mask)) ? { mask, value: cells[0] & mask, cells: [...cells] } : null;
}

const members = (mask, value, n) => Array.from({ length: 1 << n }, (_, m) => m).filter(m => (m & mask) === value);

function checkGroup(cells, n, out, want) {
  const no = message => ({ ok: false, message });
  const g = implicant(cells, n);
  if (!g) return no("That isn't a legal group. Use a rectangle of 1, 2, 4, 8 or 16 squares (edges wrap around).");
  if (cells.some(m => out[m] !== want && out[m] !== "X")) return no(`A group of ${want}s can only hold ${want}s and X's.`);
  if (!cells.some(m => out[m] === want)) return no(`This group has only X's. It needs at least one ${want}.`);
  for (let b = 1; b < 1 << n; b <<= 1) {
    if (!(g.mask & b)) continue;
    const bigger = members(g.mask & ~b, g.value & ~b, n);
    if (bigger.every(m => out[m] === want || out[m] === "X")) return no("That group can be made bigger. Always use the largest group possible.");
  }
  return { ok: true, message: "Group added." };
}

// Every group must already have passed checkGroup.
function checkGroups(groups, n, out, want) {
  const no = message => ({ ok: false, message });
  const left = out.map((v, m) => m).filter(m => out[m] === want && !groups.some(g => g.includes(m)));
  if (left.length) return no(`${left.length} of the ${want}s ${left.length === 1 ? "is" : "are"} not in a group yet.`);
  const extra = groups.findIndex((g, i) => g.every(m => out[m] !== want || groups.some((h, j) => j !== i && h.includes(m))));
  if (extra >= 0) return no(`Group ${extra + 1} isn't needed: its ${want}s are all in other groups.`);
  const min = minimize(n, out, want);
  const literals = list => list.reduce((s, g) => s + ones(g.mask), 0);
  if (groups.length > min.length) return no(`Correct coverage, but not minimal. It can be done with ${min.length} group(s).`);
  if (literals(groups.map(g => implicant(g, n))) > literals(min)) return no("Right number of groups, but a different choice gives bigger groups.");
  return { ok: true, message: groups.length ? "Your groups are correct and minimal." : `There are no ${want}s to group. Correct.` };
}

// Does a typed expression use exactly the terms these groups stand for?
function matchesGroups(text, n, groups, form) {
  const list = terms(parse(text, n), form);
  if (!list) return false;
  const key = lits => [...new Set(lits)].sort().join();
  const typed = list.map(t => key(t.map(l => `${l.i}:${form === "sop" ? 1 - l.neg : l.neg}`))).sort();
  const drawn = groups.map(g => implicant(g, n)).filter(g => g.mask).map(g =>
    key(NAMES.slice(0, n).map((_, i) => [i, 1 << (n - 1 - i)]).filter(([, b]) => g.mask & b).map(([i, b]) => `${i}:${g.value & b ? 1 : 0}`))).sort();
  return typed.join("|") === drawn.join("|");
}

if (typeof module !== "undefined") module.exports = { NAMES, layout, bit, parse, evaluate, terms, solve, check, minimize, implicant, checkGroup, checkGroups, matchesGroups };
