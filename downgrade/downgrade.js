/* SADA Downgrade tab. Everything runs in the visitor's browser: no file is uploaded.
   Text formats (e2k, f2k, s2k) are edited here; DWG goes to the engine in engine\ (ACadSharp, MIT, compiled to WebAssembly).
   index.html calls SadaDowngrade.mount(element, baseUrl) the first time the tab opens. */
(function () {
"use strict";

// ---- CSI text files -------------------------------------------------------------------------------
// Year each major version came out, to point at load and design codes that are newer than the program.
var CSI = {
  ETABS:   { 23: 2025, 22: 2024, 21: 2023, 20: 2021, 19: 2020, 18: 2019, 17: 2018, 16: 2016, 15: 2015, 13: 2013 },
  SAFE:    { 22: 2024, 21: 2023, 20: 2021 },
  SAP2000: { 26: 2024, 25: 2023, 24: 2022, 23: 2021, 22: 2020, 21: 2019, 20: 2018, 19: 2017, 18: 2015, 17: 2014, 16: 2013, 15: 2011, 14: 2009 }
};
// Versions whose own exports were compared to write the rules below. For any other version the nearest ones are used.
var SEEN = { ETABS: [15, 16, 17, 18, 19, 20, 21, 22, 23], SAFE: [20, 22], SAP2000: [20, 22, 24, 25] };
// ETABS 13, 15 and 16 write their year name in the PROGRAM line; 17 and later write plain "ETABS".
var ETABS_NAME = { 16: "ETABS 2016", 15: "ETABS 2015", 13: "ETABS 2013" };

// One character per byte, so every byte that is not edited is written back exactly as it was.
function bytesToText(u8) { var s = "", n = 32768; for (var i = 0; i < u8.length; i += n) s += String.fromCharCode.apply(null, u8.subarray(i, i + n)); return s; }
function textToBytes(s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

var RX_E2K = /^([ \t]*PROGRAM[ \t]+")([^"\r\n]+)("[ \t]+VERSION[ \t]+")([^"\r\n]+)(")/m;
var RX_CTRL = /^TABLE:[ \t]+"PROGRAM CONTROL"[^\r\n]*\r?\n([^\r\n]*)/m;

function readCsi(text) {
  var m = RX_E2K.exec(text);
  if (m) return { kind: "e2k", program: "ETABS", version: m[4].trim() };
  m = RX_CTRL.exec(text);
  if (m) {
    var p = /ProgramName=("[^"]*"|\S+)/.exec(m[1]), v = /Version=("[^"]*"|\S+)/.exec(m[1]);
    if (p && v) return { kind: "table", program: p[1].replace(/"/g, ""), version: v[1].replace(/"/g, "") };
  }
  return null;
}
function csiTargets(info) {
  var list = CSI[info.program]; if (!list) return [];
  var major = parseInt(info.version, 10), exact = /^\d+(\.0)*$/.test(info.version);
  if (info.program === "SAFE" && major < 20) return [];
  return Object.keys(list).map(Number).filter(function (n) { return n < major || (n === major && !exact); }).sort(function (a, b) { return b - a; })
    .map(function (n) { return { id: n, label: info.program + " " + (ETABS_NAME[n] && info.program === "ETABS" ? ETABS_NAME[n].slice(6) + " (v" + n + ")" : n) }; });
}

// Every rule starts with the newest version it applies to: "22" means ETABS 22 and older do not have it.
// Only things proven to be new in a version are listed. A field that merely appears when a model uses it must never be dropped.
var E2K_SECTIONS = [
  [22, "$ CONCRETE SHELL DESIGN PREFERENCES", "Concrete shell design preferences"],
  [18, "$ COMPOSITE COLUMN DESIGN PREFERENCES", "Composite column design preferences"],
  [16, "$ PROJECT INFORMATION", "Project information (names only)"],
  [15, "$ CONCRETE SLAB DESIGN PREFERENCES", "Concrete slab design preferences"],
  [15, "$ TENDON SECTIONS", "Tendon sections"]
];
var E2K_KEYS = [
  [21, "WALLPREFERENCE", "Wall design", ["CRITICALSECT", "DUCTILITY", "R", "SDC", "OMEGA0", "IGNOREBENEFICIALPUINSPANDRELDESIGN"]],
  [21, "COMPOSITECOLUMNPREFERENCE", "Composite column design", ["PHICSAS1619", "PHIUCSAS1619", "PHICCSAS1619", "PHIRCSAS1619", "PHIVREINFCOMPOSITEAISC22"]],
  [21, "COMPOSITEPREFERENCE", "Composite beam design", ["P065", "Q168"]],
  [21, "CONCRETEPREFERENCE", "Concrete frame design", ["ISRIBBEDLONGREBAR", "REBARSIZELONGBOT", "REBARSIZELONGTOP"]],
  [21, "CONCRETESLABPREFERENCE", "Slab design", ["SPECIALSEISMICSYSTEM"]],
  [21, "FUNCTION", "Default functions", ["PSDTYPE", "SSTYPE", "FREQUNIT"]],
  [20, "CONCRETESLABPREFERENCE", "Slab design", ["OVERWRITESHEARLAMBDAS", "PATTERNLLF"]],
  [19, "CONCRETESLABPREFERENCE", "Slab design", ["INCFLEXREBAR"]],
  [18, "CONCRETESLABPREFERENCE", "Slab design", ["IGNOREBENEFICIALPUINSLABDESIGN"]],
  [18, "CONCRETEPREFERENCE", "Concrete frame design", ["IGNOREBENEFICIALPUINBEAMDESIGN", "INITCONCRAT", "LLFRACTION", "USERSTRESS", "EUROGAMMACE04"]],
  [17, "PANELZONE", "Panel zones", ["PZENDOFFSETSRIGID", "PZACTIVEDIRECTIONS"]],
  [17, "MATERIAL", "Materials", ["GRADE"]],
  [17, "COMPOSITEPREFERENCE", "Composite beam design", ["PHI-C", "PHI-T", "WITHAXIALFORCE"]],
  [16, "COMPOSITEPREFERENCE", "Composite beam design", ["CALCULATECAMBER", "CAMBERELMIN", "MAX%COMPOSITE", "MIN%COMPOSITE", "MAXLONGSPACING", "MINLONGSPACING", "MINTRANSSPACING", "MAXSTUDSPERROW", "MINDEPTHFORCAMBER", "MINSPANFORCAMBER", "MINWEBTHICKFORCAMBER", "NUMBERFREQUENCIES", "SENSITIVIBFSTEP", "SENSVIBFL", "SENSVIBFU", "SENSVIBGAMMA", "STEELPRICE", "STUDPOSITION", "WALKINGSPEED"]],
  [16, "CONCRETEPREFERENCE", "Concrete frame design", ["DESIGNFORBCCR"]]
];
// Design codes: the version that does not have the code yet, the code, and the one before it.
var E2K_CODES = [
  [21, /PREFERENCE$/, "AISC 360-22", "AISC 360-16"], [16, /PREFERENCE$/, "AISC 360-16", "AISC 360-10"],
  [18, /PREFERENCE$/, "ACI 318-19", "ACI 318-14"], [13, /PREFERENCE$/, "ACI 318-14", "ACI 318-11"],
  [18, /PREFERENCE$/, "CSA A23.3-19", "CSA A23.3-14"], [21, /PREFERENCE$/, "CSA S16-24", "CSA S16-19"], [18, /PREFERENCE$/, "CSA S16-19", "CSA S16-14"],
  [21, /^STEELPREFERENCE$/, "EN 1993-1-1:2005/A1:2014", "Eurocode 3-2005"],
  [17, /PREFERENCE$/, "AS 3600-2018", "AS 3600-09"], [21, /^COMPOSITEPREFERENCE$/, "Chinese 2018", "Chinese 2010"]
];
var CODE_FOR = { STEELPREFERENCE: "Steel frame design", CONCRETEPREFERENCE: "Concrete frame design", CONCRETESLABPREFERENCE: "Slab design", WALLPREFERENCE: "Wall design", COMPOSITEPREFERENCE: "Composite beam design", COMPOSITECOLUMNPREFERENCE: "Composite column design" };

function tokens(line) { var r = /"[^"]*"|\S+/g, m, t = []; while ((m = r.exec(line))) t.push({ s: m[0], at: m.index, end: m.index + m[0].length }); return t; }

function downE2k(text, target, log) {
  var lines = text.split("\n"), out = [], skip = false, sections = E2K_SECTIONS.filter(function (r) { return target <= r[0]; });
  var keys = {}, i, j;
  E2K_KEYS.forEach(function (r) { if (target > r[0]) return; var k = keys[r[1]] || (keys[r[1]] = { title: r[2], names: {} }); r[3].forEach(function (n) { k.names[n] = 1; }); });
  var codes = E2K_CODES.filter(function (r) { return target <= r[0]; });
  for (i = 0; i < lines.length; i++) {
    var line = lines[i], eol = line.slice(-1) === "\r" ? "\r" : "", s = eol ? line.slice(0, -1) : line, word = (/^\s*(\S+)/.exec(s) || ["", ""])[1];
    if (word.charAt(0) === "$") {
      var head = s.trim(); skip = false;
      for (j = 0; j < sections.length; j++) if (head === sections[j][1]) { skip = true; log.section(sections[j][2]); }
    }
    if (skip) continue;
    if (!word || word.charAt(0) === "$") { out.push(line); continue; }
    if (codes.length && CODE_FOR[word]) s = s.replace(/(\sCODE[ \t]+")([^"]+)"/, function (all, a, code) {
      var from = code; codes.forEach(function (c) { if (c[1].test(word) && c[2] === code) code = c[3]; });
      if (code !== from) log.code(CODE_FOR[word], from, code);
      return a + code + '"';
    });
    if (keys[word]) {
      var t = tokens(s), res = s.slice(0, t[0].end), kept = 0;
      for (j = 1; j < t.length; j++) {
        if (keys[word].names[t[j].s] === 1) {
          var v = t[j + 1], has = v && (/^["\d.+-]/.test(v.s) || t[j].s === "CRITICALSECT");
          log.key(keys[word].title, t[j].s, has ? v.s.replace(/"/g, "") : ""); if (has) j++;
        } else { res += s.slice(t[j - 1].end > t[0].end ? t[j - 1].end : t[0].end, t[j].end); kept++; }
      }
      if (!kept && t.length > 1) continue;
      if (res.length < s.replace(/\s+$/, "").length) s = res;
    }
    if (word === "AUTOMESHOPTIONS" && target <= 18) s = autoMesh(s, log);
    if (word === "LINEASSIGN" && target <= 16) s = s.replace(/([ \t])AUTOMESH[ \t]+"YES"[ \t]+MESHATINTERSECTIONS[ \t]+"(YES|NO)"/, function (all, a, x) {
      log.lineMesh(x === "YES"); return x === "YES" ? a + 'MESH "POINTSANDLINES"' : a.trim(); });
    out.push(s + eol);
  }
  return out.join("\n");
}
// ETABS 19 renamed AUTORECTMESH to AUTOMESHOPTIONS and added the mesh type.
function autoMesh(s, log) {
  function val(k) { var m = new RegExp("\\s" + k + '[ \\t]+("[^"]*"|\\S+)').exec(s); return m && m[1]; }
  var type = (val("MESHTYPE") || "").replace(/"/g, "");
  log.text("Auto mesh options rewritten the way this version stores them" + (type && type !== "RECTANGULAR" ? '. The mesh type "' + type.toLowerCase() + '" does not exist there, so its rectangular mesh is used with the same sizes' : ""));
  return "  AUTORECTMESH  LOCALIZEDFLOORMESHING  " + (val("LOCALIZEDFLOORMESHING") || '"Yes"') + "  FLOORMESHMERGEJOINTS  " + (val("FLOORMESHMERGEJOINTS") || '"Yes"') +
    (val("FLOORMESHMAXSIZE") ? "  FLOORMESHMAXSIZE  " + val("FLOORMESHMAXSIZE") : "") + (val("WALLMESHMAXSIZE") ? " WALLMESHMAXSIZE  " + val("WALLMESHMAXSIZE") : "");
}

// Table files (s2k, f2k). Rules: newest version it applies to, table (text or pattern), fields.
var TABLE_FIELDS = {
  SAFE: [
    [20, /^CONCRETE (SLAB )?DESIGN PREFERENCES - /, ["Pattern Live Load Factor", "Overwrite Shear Lambdas to One for Mats and Footings?"]],
    [20, "LOAD CASE DEFINITIONS - NONLINEAR STATIC", ["Convergence Check Type"]],
    [20, "COMPOSITE BEAM DESIGN PREFERENCES - EUROCODE 4-2004", ["Studs welded through?"]]
  ],
  SAP2000: [
    [24, "PREFERENCES - CONCRETE SHELL DESIGN - EUROCODE 2-2004", ["AddTenForce", "ShrDesMet", "CotTheta", "AlphaCT", "CrackCond"]],
    [23, /^PREFERENCES - CONCRETE DESIGN - /, ["IgnoreBPu"]],
    [22, "ANALYSIS OPTIONS", ["NumAThreads", "NumDThreads", "NumRThreads", "MaxFileSize", "UseMMFiles", "AllowDiff"]],
    [22, /^MATERIAL PROPERTIES 03[A-F] - /, ["CoupModType"]],
    [22, /^PREFERENCES - CONCRETE DESIGN - ACI 318-/, ["BCCDesign", "CTorsion", "TanTheta"]],
    [22, "FRAME SECTION PROPERTIES 01 - GENERAL", ["CGOffset2", "CGOffset3", "EccV3", "Cw"]],
    [20, "MATERIAL PROPERTIES 01 - GENERAL", ["Grade"]],
    [20, "LINK PROPERTY DEFINITIONS 01 - GENERAL", ["StiffDFact"]],
    [20, "ANALYSIS OPTIONS", ["NumParallel"]]
  ]
};
// Tables of design codes and features the older version does not have.
var TABLE_GONE = {
  SAFE: [[21, /^FLOOR VIBRATION EXCITATION SETS$/], [20, /^COMPOSITE BEAM DESIGN (PREFERENCES|OVERWRITES) - (CHINESE 2018|CSA S16-24|IS 11384_2022)$/]],
  SAP2000: [[22, /^PREFERENCES - CONCRETE SHELL DESIGN - EUROCODE 2-2004$/]]
};
// Newest version without the code, field in PROGRAM CONTROL, end of the table names, code, the one before it.
var TABLE_CODES = {
  SAFE: [
    [21, "CompBmCode", "COMPOSITE BEAM DESIGN", "AISC 360-22", "AISC 360-16"], [20, "CompBmCode", "", "Chinese 2018", "Chinese 2010"], [20, "CompBmCode", "", "CSA S16-24", "CSA S16-19"]
  ],
  SAP2000: [
    [24, "SteelCode", "STEEL DESIGN", "AISC 360-22", "AISC 360-16"], [19, "SteelCode", "STEEL DESIGN", "AISC 360-16", "AISC 360-10"],
    [22, "ConcCode", "CONCRETE DESIGN", "ACI 318-19", "ACI 318-14"], [17, "ConcCode", "CONCRETE DESIGN", "ACI 318-14", "ACI 318-11"],
    [23, "ConcCode", "CONCRETE DESIGN", "CSA A23.3-19", "CSA A23.3-14"]
  ]
};
function plain(s) { return s.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function tableName(part) { return (/^TABLE:[ \t]+"([^"]+)"/.exec(part) || ["", ""])[1]; }

// Takes fields out of one table. A record can run over several lines that end in " _": a line left empty is taken out with its joint.
function dropFields(part, names, log, table) {
  var rx = new RegExp('(^|[ \\t]+)(?:"(' + names.map(rxEsc).join("|") + ')"|(' + names.map(rxEsc).join("|") + '))=("[^"]*"|[^\\s"]+)', "g"), hit = false;
  var lines = part.split("\n").map(function (l) {
    return l.replace(rx, function (all, a, q, n, v) { hit = true; log.field(table, q || n, v.replace(/"/g, "")); return ""; });
  });
  if (!hit) return part;
  var was = part.split("\n"), out = [];
  for (var i = 0; i < lines.length; i++) {
    if (lines[i] !== was[i] && /^\s*_?\s*$/.test(lines[i])) {
      if (!/_\s*$/.test(lines[i]) && out.length) out[out.length - 1] = out[out.length - 1].replace(/[ \t]*_(\r?)$/, "$1");
      continue;
    }
    out.push(lines[i]);
  }
  return out.join("\n");
}
function rxEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function downTables(text, program, target, log, older) {
  var parts = text.split(/^(?=TABLE:)/m), empty = 0, ctrl = parts.filter(function (p) { return tableName(p) === "PROGRAM CONTROL"; })[0] || "", newCtrl = ctrl, gone = {}, rename = [];
  // A table without a single record holds no data, but its name can be one the older version does not know.
  if (older) { parts = parts.filter(function (p) { if (!tableName(p) || p.indexOf("=") !== -1 || /END TABLE DATA/.test(p)) return true; empty++; return false; }); if (empty) log.text(empty.toLocaleString("en") + " empty table" + (empty > 1 ? "s" : "") + " left out"); }
  // 1. Design codes: the chosen code moves to the one before it, together with its preferences and overwrites.
  TABLE_CODES[program].forEach(function (c) {
    if (target > c[0]) return;
    var used = false;
    newCtrl = newCtrl.replace(new RegExp("(\\s" + c[1] + '=)("[^"]*"|\\S+)'), function (all, a, v) {
      if (plain(v) !== plain(c[3])) return all; used = true; log.code({ SteelCode: "Steel design", ConcCode: "Concrete design", CompBmCode: "Composite beam design" }[c[1]], c[3], c[4]); return a + '"' + c[4] + '"';
    });
    if (c[2]) rename.push([c, used]);
  });
  rename.forEach(function (r) {
    var c = r[0], from = plain(c[3]), to = plain(c[4]), has = {};
    parts.forEach(function (p) { var n = tableName(p), k = n.lastIndexOf(" - "); if (k > 0 && n.indexOf(c[2]) !== -1 && /PREFERENCES|OVERWRITES/.test(n) && plain(n.slice(k + 3)) === from) has[n] = 1; });
    parts = parts.map(function (p) {
      var n = tableName(p), k = n.lastIndexOf(" - ");
      if (k < 0 || n.indexOf(c[2]) === -1 || !/PREFERENCES|OVERWRITES/.test(n)) return p;
      if (has[n]) { if (!r[1]) { gone[n] = 1; return ""; } return p.replace(n, n.slice(0, k + 3) + n.slice(k + 3).replace(/(\d\d)$/, c[4].slice(-2))); }
      if (r[1] && plain(n.slice(k + 3)) === to && Object.keys(has).some(function (h) { return h.slice(0, h.lastIndexOf(" - ")) === n.slice(0, k); })) return "";   // the user's own settings take its place
      return p;
    });
  });
  if (program === "SAP2000" && target <= 22) {
    // SAP2000 22 comes with AA-ASD 2000. Only changed when the model has no aluminium in it.
    newCtrl = newCtrl.replace(/(\sAlumCode=)("AA 20(?:15|20)"|AA 20\S+)/, function (all, a, v) {
      if (/\sType=Aluminum\b/.test(text)) return all;
      parts = parts.map(function (p) { return /^PREFERENCES - ALUMINUM DESIGN - AA 20(15|20)$/.test(tableName(p)) ? "" : p; });
      log.text("Aluminium code " + v.replace(/"/g, "") + " is now AA-ASD 2000, the default there (the model has no aluminium)"); return a + '"AA-ASD 2000"';
    });
  }
  // 2. SAFE 20 calls the slab preferences by another name.
  if (program === "SAFE" && target <= 20) {
    var renamed = 0, phi = 0;
    parts = parts.map(function (p) {
      if (!/^CONCRETE DESIGN PREFERENCES - /.test(tableName(p))) return p;
      renamed++; p = p.replace('"CONCRETE DESIGN PREFERENCES - ', '"CONCRETE SLAB DESIGN PREFERENCES - ');
      return /CSA A23/.test(tableName(p)) ? p.replace(/(\s)PhiSteel=/g, function (a, s) { phi++; return s + "PhiTen="; }) : p;
    });
    if (renamed) log.text(renamed + " concrete preference table" + (renamed > 1 ? "s" : "") + " renamed to the names SAFE 20 uses");
    if (phi) log.text("PhiSteel renamed to PhiTen in the CSA tables");
    parts = safeLinks(parts, log); parts = safeCircle(parts, log);
  }
  // 3. Tables and fields that came later.
  parts = parts.map(function (p) {
    var n = tableName(p); if (!n) return p;
    if (n === "PROGRAM CONTROL") return newCtrl;
    if (TABLE_GONE[program].some(function (r) { return target <= r[0] && r[1].test(n); })) { gone[n] = 1; return ""; }
    var names = []; TABLE_FIELDS[program].forEach(function (r) { if (target <= r[0] && (typeof r[1] === "string" ? r[1] === n : r[1].test(n))) names = names.concat(r[2]); });
    if (names.length) p = dropFields(p, names, log, n);
    if (program === "SAP2000" && target <= 22 && n === "FRAME SECTION PROPERTIES 01 - GENERAL") p = sapModuli(p, log);
    return p;
  });
  Object.keys(gone).forEach(log.table);
  return parts.join("");
}
// SAFE 22 always writes a default link property, "Link1". It goes when nothing in the model uses it.
function safeLinks(parts, log) {
  var rx = /^LINK PROPERTY DEFINITIONS - /, links = parts.filter(function (p) { return rx.test(tableName(p)); });
  if (!links.length) return parts;
  var names = {}; links.forEach(function (p) { p.replace(/^\s+Name=("[^"]*"|\S+)/gm, function (a, n) { names[n.replace(/"/g, "")] = 1; return a; }); });
  if (Object.keys(names).join() !== "Link1" || parts.some(function (p) { return !rx.test(tableName(p)) && /=("Link1"|Link1)(\s|$)/.test(p); })) return parts;
  log.text("The unused default link property Link1 left out");
  return parts.filter(function (p) { return !rx.test(tableName(p)); });
}
// Column capital and drop panel fields say No on plain columns. They stay when a column has one.
function safeCircle(parts, log) {
  return parts.map(function (p) {
    var n = tableName(p); if (!/^FRAME SECTION PROPERTY DEFINITIONS - CONCRETE (CIRCLE|RECTANGULAR)$/.test(n)) return p;
    ["Include Column Capital?", "Column Drop Panel?"].forEach(function (f) { if (p.indexOf('"' + f + '"=Yes') === -1) p = dropFields(p, [f], log, n); });
    return p;
  });
}
// SAP2000 24 split the section moduli S33 and S22 in two. Older versions hold the smaller one.
function sapModuli(p, log) {
  var n = 0, uneven = 0, lines = p.split("\n"), rec = [], out = [];
  function pair(s, a, b, name) {
    var x = new RegExp("(\\s)" + a + "=(\\S+)").exec(s), y = new RegExp("[ \\t]*\\b" + b + "=(\\S+)").exec(s);
    if (!x || !y) return s;
    var u = parseFloat(x[2]), w = parseFloat(y[1]); n++; if (Math.abs(u - w) > 1e-6 * Math.max(Math.abs(u), Math.abs(w))) uneven++;
    return s.replace(y[0], "").replace(x[0], x[1] + name + "=" + (Math.abs(w) < Math.abs(u) ? y[1] : x[2]));
  }
  function flush() { if (rec.length) { var s = rec.join("\n"); s = pair(s, "S33Top", "S33Bot", "S33"); s = pair(s, "S22Left", "S22Right", "S22"); out.push(s.replace(/\n\s*_(\r?)(?=\n|$)/g, "").replace(/[ \t]*_(\r?)\n\s*$/, "$1")); } rec = []; }
  lines.forEach(function (l) { rec.push(l); if (!/_\r?$/.test(l)) flush(); }); flush();
  if (n) log.text("Section moduli S33Top/S33Bot and S22Left/S22Right joined to S33 and S22" + (uneven ? " (the smaller value where they differ)" : ""));
  return out.join("\n");
}

// Codes still in the file that came out after the program did: loads by these codes cannot be carried over by a rename.
function newerCodes(text, info, target) {
  var year = CSI[info.program][target], src = text, found = {}, m;
  if (info.kind !== "e2k") src = (RX_CTRL.exec(text) || ["", ""])[1] + "\n" + (text.match(/^TABLE:[ \t]+"(?:AUTO (?:SEISMIC|WIND)|FUNCTION - RESPONSE SPECTRUM) - [^"]*"/gm) || []).map(function (t) { return '"' + t.replace(/"$/, "").split(" - ").pop() + '"'; }).join("\n");
  var rx = /"((?:ACI|ASCE|AISC|CSA|AS|NZS|IBC|NBCC|TSC|TS|IS|KBC|KDS|TCVN|Chinese|Eurocode|Hong Kong|Italian|Mexican|SP|BS|Indian)[^"\r\n]{0,24}?[-\s:](\d{4}|\d{2}))"/gi;
  while ((m = rx.exec(src))) { var y = +m[2]; if (y < 100) y += y > 60 ? 1900 : 2000; if (y >= year && y < 2035) found[m[1]] = 1; }
  return Object.keys(found);
}
function nice(s) { s = s.replace(/\b(?!AISC|ASCE)[A-Z]{3,}\b/g, function (w) { return /^(ACI|CSA|NZS|NTC|IBC)$/.test(w) ? w : w.toLowerCase(); }); return s.charAt(0).toUpperCase() + s.slice(1); }
function logger(program, target) {
  var texts = [], codes = {}, keys = {}, sections = [], tables = [], line = [0, 0], name = program + " " + target;
  function vals(o) { return Object.keys(o).map(function (k) { var v = Object.keys(o[k]).filter(Boolean); return k + (v.length === 1 ? " " + v[0] : v.length ? " (" + v.length + " values)" : ""); }).join(", "); }
  function add(group, k, v) { var g = keys[group] || (keys[group] = {}); (g[k] || (g[k] = {}))[v] = 1; }
  return {
    text: function (t) { if (texts.indexOf(t) === -1) texts.push(t); }, code: function (w, a, b) { codes[a + "|" + b] = (codes[a + "|" + b] || []).concat(w); },
    key: add, field: function (t, f, v) { add(t.replace(/^(CONCRETE )SLAB (DESIGN PREFERENCES) - .*/, "$1$2").replace(/^CONCRETE DESIGN PREFERENCES - .*/, "CONCRETE DESIGN PREFERENCES").replace(/^(MATERIAL PROPERTIES|FRAME SECTION PROPERTIES|LINK PROPERTY DEFINITIONS) 0\d.*/, "$1").replace(/^PREFERENCES - /, ""), f, v); },
    section: function (t) { sections.push(t); }, table: function (t) { tables.push(t); }, lineMesh: function (full) { line[full ? 0 : 1]++; },
    changes: function () {
      var c = [];
      Object.keys(codes).forEach(function (k) { var p = k.split("|"), w = codes[k].filter(function (x, i, a) { return a.indexOf(x) === i; }); c.push({ text: p[0] + " is now " + p[1] + ", the newest " + name + " has: " + w.join(", ").toLowerCase() }); });
      c = c.concat(texts.map(function (t) { return { text: t }; }));
      if (line[0] + line[1]) c.push({ text: (line[0] + line[1]).toLocaleString("en") + " frame mesh settings rewritten the way this version stores them" });
      if (sections.length) c.push({ text: "Left out, " + name + " does not have it: " + sections.join(", ") });
      if (tables.length) c.push({ text: "Tables left out, " + name + " does not have them: " + tables.map(nice).join(", ") });
      Object.keys(keys).forEach(function (g) { c.push({ text: nice(g) + ", settings " + name + " does not have: " + vals(keys[g]) }); });
      return c;
    },
    codes: codes
  };
}
function downgradeCsi(text, info, target) {
  var changes = [], notes = [], version = target + ".0.0", out = text, log = logger(info.program, target);
  function lineOf(s, at) { var n = 1, i = -1; while ((i = s.indexOf("\n", i + 1)) !== -1 && i < at) n++; return n; }
  if (info.kind === "e2k") {
    var name = ETABS_NAME[target] || "ETABS";
    out = downE2k(out, target, log).replace(RX_E2K, function (all, a, prog, b, ver, c, at) {
      changes.push({ line: lineOf(text, text.search(RX_E2K)), text: 'PROGRAM "' + prog + '" VERSION "' + ver + '" is now "' + name + '" "' + version + '"' });
      return a + name + b + version + c;
    });
  } else {
    out = downTables(out, info.program, target, log, target < parseInt(info.version, 10)).replace(RX_CTRL, function (all, row) {
      changes.push({ line: lineOf(text, text.search(RX_CTRL)) + 1, text: "Version=" + info.version + " is now " + version });
      return all.slice(0, all.length - row.length) + row.replace(/Version=("[^"]*"|\S+)/, "Version=" + version);
    });
  }
  changes = changes.concat(log.changes());
  if (Object.keys(log.codes).length) notes.push("An older design code gives other design results. Your factors were kept, so check the preferences and design again.");
  var codes = newerCodes(out, info, target);
  if (codes.length) notes.push(info.program + " " + target + " may not know " + codes.join(", ") + ", and no older code gives the same values. Check what uses it after the import.");
  if (SEEN[info.program].indexOf(target) === -1) notes.push("There was no real " + info.program + " " + target + " file to compare with, so the rules come from the versions around it. Read the import log.");
  if (info.kind === "e2k" && /\s\d+,\d+(E[-+]?\d+)?\s/.test((/^\s*MATERIAL\s[^\n]*WEIGHTPERVOLUME[^\n]*/m.exec(out) || [""])[0] + " ")) notes.push("This file uses decimal commas. Import it on a PC with the same Windows number format.");
  return { text: out, changes: changes, notes: notes, lines: text.split("\n").length };
}

// ---- DWG ------------------------------------------------------------------------------------------
var DWG = [["AC1032", "2018"], ["AC1027", "2013"], ["AC1024", "2010"], ["AC1021", "2007"], ["AC1018", "2004"], ["AC1015", "2000"]];
function dwgYear(id) { var f = DWG.filter(function (d) { return d[0] === id; })[0]; return f ? f[1] : id; }

var worker = null, jobs = {}, jobId = 0;
function engine(base) {
  if (worker) return worker;
  var root = new URL(base + "downgrade/engine/_framework/dotnet.js", location.href).href;
  // addEventListener, not onmessage: with onmessage set, the .NET runtime takes this for one of its own threads and never starts.
  // A blob worker, so that the App Store copy of this page can use the engine from the installers site.
  var code = "var ready=import(" + JSON.stringify(root) + ").then(m=>m.dotnet.create()).then(r=>r.getAssemblyExports(r.getConfig().mainAssemblyName));" +
    "addEventListener('message',async e=>{var d=e.data;try{var x=await ready;postMessage({id:d.id,step:1});var o=x.Engine.Convert(new Uint8Array(d.buf),d.target);var rep=x.Engine.Report();postMessage({id:d.id,out:o.buffer,report:rep},[o.buffer]);}" +
    "catch(err){postMessage({id:d.id,error:String(err&&err.message||err)});}});";
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" });
  worker.onmessage = function (e) {
    var j = jobs[e.data.id]; if (!j) return;
    if (e.data.step) { j.step("Converting"); return; }
    delete jobs[e.data.id];
    if (e.data.error) j.fail(new Error(e.data.error)); else j.done({ bytes: new Uint8Array(e.data.out), report: JSON.parse(e.data.report) });
  };
  worker.onerror = function (e) { worker = null; Object.keys(jobs).forEach(function (k) { jobs[k].fail(new Error(e.message || "The DWG engine could not start.")); delete jobs[k]; }); };
  return worker;
}
function downgradeDwg(base, buf, target, step) {
  return new Promise(function (done, fail) {
    var id = ++jobId; jobs[id] = { done: done, fail: fail, step: step };
    step("Loading the DWG engine (8 MB, first time only)");
    engine(base).postMessage({ id: id, buf: buf, target: target }, [buf]);
  });
}
var TYPE = { LINE: "lines", LWPOLYLINE: "polylines", POLYLINE: "polylines", MTEXT: "multiline texts", TEXT: "texts", INSERT: "blocks", HATCH: "hatches", DIMENSION: "dimensions", SHAPE: "shapes", "Unsupported object": "unsupported objects" };
function dwgReport(r) {
  var kept = r.total - r.changed.reduce(function (n, c) { return n + Math.max(0, c[1] - c[2]); }, 0), ok = [], notes = [], i = r.info || {};
  ok.push(kept.toLocaleString("en") + " of " + r.total.toLocaleString("en") + " objects written.");
  r.changed.forEach(function (c) { if (c[1] > c[2]) notes.push((c[1] - c[2]) + " " + (TYPE[c[0]] || c[0]) + " could not be written."); });
  function n(k, one, many) { if (i[k]) notes.push(i[k].toLocaleString("en") + " " + (i[k] === 1 ? one : many)); }
  n("tables", "table is now a block: it looks the same, but its cells cannot be edited.", "tables are now blocks: they look the same, but their cells cannot be edited.");
  n("dynamicBlocks", "dynamic block is now a normal block, without its grips and options.", "dynamic blocks are now normal blocks, without their grips and options.");
  n("fields", "field is now plain text with the value it showed.", "fields are now plain text with the values they showed.");
  n("annotative", "annotative object keeps only its current scale.", "annotative objects keep only their current scale.");
  n("colours", "true colour was matched to the nearest AutoCAD colour.", "true colours were matched to the nearest AutoCAD colours.");
  n("transparency", "object loses its transparency.", "objects lose their transparency.");
  if (r.escaped) notes.push(r.escaped + " text" + (r.escaped > 1 ? "s" : "") + " with Arabic or special letters written the way AutoCAD does for this version.");
  return { ok: ok, notes: notes };
}
// Batch file: the visitor's own AutoCAD does the saving, so everything AutoCAD keeps is kept.
function batchFile(year) {
  return ["@echo off", "setlocal EnableExtensions DisableDelayedExpansion", "title SADA DWG downgrade to " + year,
    "rem Drop DWG files on this file. AutoCAD's own console saves a copy of each one as " + year + ".",
    "rem The originals are opened and never saved.",
    'set "AC="',
    'for /d %%D in ("%ProgramFiles%\\Autodesk\\AutoCAD 20*") do if exist "%%D\\accoreconsole.exe" set "AC=%%D\\accoreconsole.exe"',
    'if not defined AC echo AutoCAD 2013 or newer was not found in "%ProgramFiles%\\Autodesk". & pause & exit /b 1',
    'if "%~1"=="" echo Drop one or more DWG files on this file. & pause & exit /b 1',
    'set "W=%TEMP%\\sada_dwg_%RANDOM%%RANDOM%"', 'md "%W%"',
    '>"%W%\\s.scr" echo _.SAVEAS', '>>"%W%\\s.scr" echo ' + year, '>>"%W%\\s.scr" echo "%W%\\out.dwg"', '>>"%W%\\s.scr" echo _.QUIT', '>>"%W%\\s.scr" echo _Y',
    ":next", 'if "%~1"=="" goto end', 'if /i not "%~x1"==".dwg" echo Skipped, not a DWG: "%~nx1" & shift & goto next',
    'set "D=%~dp1Downgraded ' + year + '"', 'if exist "%D%\\%~nx1" echo Skipped, already there: "%~nx1" & shift & goto next',
    'echo Saving "%~nx1"', 'if exist "%W%\\out.dwg" del "%W%\\out.dwg"',
    '"%AC%" /i "%~f1" /s "%W%\\s.scr" /l en-US >"%W%\\log.txt" 2>&1',
    'if not exist "%W%\\out.dwg" echo    FAILED: AutoCAD did not save it. & shift & goto next',
    'if not exist "%D%" md "%D%"', 'move /y "%W%\\out.dwg" "%D%\\%~nx1" >nul && echo    Done', "shift", "goto next",
    ":end", 'rd /s /q "%W%"', "echo.", "echo Finished. The copies are in the folder Downgraded " + year + ", next to the originals.", "pause", ""].join("\r\n");
}

// ---- Revit ----------------------------------------------------------------------------------------
// The BasicFileInfo stream holds "Format: 2024" (2019 and later) or "Autodesk Revit 2018" as UTF-16 text.
function revitVersion(u8) {
  function find(word) {
    var w = []; for (var k = 0; k < word.length; k++) w.push(word.charCodeAt(k), 0);
    for (var i = u8.indexOf(w[0]); i !== -1 && i < u8.length - 80; i = u8.indexOf(w[0], i + 1)) {
      var j = 1; while (j < w.length && u8[i + j] === w[j]) j++;
      if (j === w.length) { var s = ""; for (var q = 0; q < 8; q += 2) s += String.fromCharCode(u8[i + j + q]); if (/^20\d\d$/.test(s)) return s; }
    }
    return null;
  }
  return find("Format: ") || find("Autodesk Revit ") || find("Revit ");
}

// ---- The tab --------------------------------------------------------------------------------------
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function save(bytes, name) {
  var u = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), a = document.createElement("a");
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
}
function list(items) { return "<ul>" + items.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>"; }

var CSS = ".dg{padding-top:40px}.dg-head h3{font-size:19px;font-weight:600}.dg-head p{margin:6px 0 0;color:var(--muted);max-width:68ch}" +
  ".dg-drop{margin-top:22px;border:1px dashed var(--line-strong);border-radius:var(--radius);padding:30px 20px;text-align:center;display:grid;gap:12px;justify-items:center;background:var(--bg-alt)}" +
  ".dg-drop.over{border-color:var(--fg);border-style:solid}.dg-drop p{margin:0;color:var(--muted);font-size:14px}.dg-drop input{position:absolute;width:1px;height:1px;opacity:0}.dg-drop input:focus-visible+label{outline:2px solid var(--accent);outline-offset:2px}" +
  ".dg-file{border-bottom:1px solid var(--line);padding:18px 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 20px;align-items:center}.dg-file h4{font-size:15.5px;font-weight:600;overflow-wrap:anywhere}.dg-file .is{margin:2px 0 0;font-size:13.5px;color:var(--muted)}" +
  ".dg-act{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.dg select{height:38px;font:14px var(--font-sans);padding:0 10px;border:1px solid var(--line-strong);background:var(--surface);color:var(--fg);border-radius:var(--radius)}" +
  ".dg-out{grid-column:1/-1;font-size:14px}.dg-out:empty{display:none}.dg-out p{margin:6px 0 0}.dg-out ul{margin:6px 0 0;padding-left:18px;color:var(--muted);display:grid;gap:3px}.dg-out .bad{color:var(--error)}" +
  ".dg-info{margin-top:36px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 48px}.dg-info h4{font-size:15.5px;font-weight:600}.dg-info p{margin:4px 0 0;color:var(--muted);font-size:14.5px;max-width:60ch}.dg-info .dg-act{margin-top:12px}" +
  "@media (max-width:700px){.dg-file,.dg-info{grid-template-columns:minmax(0,1fr)}}";

function mount(el, base) {
  if (el.getAttribute("data-ready")) return; el.setAttribute("data-ready", "1");
  var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  el.innerHTML = '<div class="dg"><div class="dg-head"><h3>Downgrade files</h3><p>Save a newer ETABS, SAFE, SAP2000 or AutoCAD file for an older version. The work is done in this page: your files are not uploaded, and the originals are not changed.</p></div>' +
    '<div class="dg-drop"><input type="file" id="dg-in" multiple accept=".e2k,.$et,.f2k,.$2k,.s2k,.dwg,.rvt,.rfa,.rte,.rft"><label class="btn btn-primary" for="dg-in">Choose files</label><p>or drop them here: e2k, $et, f2k, s2k, $2k, dwg, rvt, rfa</p></div>' +
    '<div class="dg-files"></div>' +
    '<div class="dg-info">' +
    '<div><h4>ETABS, SAFE and SAP2000</h4><p>In the newer program choose File, Export and save the text file (e2k, f2k or s2k), then downgrade it here and import it in the older one. Settings, tables and design codes the older version does not have are rewritten for it, and the result lists every one. Read the import log and check the model before you use it.</p></div>' +
    '<div><h4>AutoCAD drawings</h4><p>Works without AutoCAD. The result lists anything the older format cannot hold. If you have AutoCAD 2013 or newer, this batch file lets AutoCAD save the copies itself: put it in a folder and drop your drawings on it.</p><div class="dg-act"><select id="dg-year" aria-label="AutoCAD version for the batch file">' +
      DWG.slice(1).map(function (d) { return '<option' + (d[1] === "2010" ? " selected" : "") + ">" + d[1] + "</option>"; }).join("") + '</select><button type="button" class="btn btn-secondary" data-bat>Get the batch file</button></div></div>' +
    '<div><h4>Revit models</h4><p>Drop an rvt or rfa here to see which Revit version saved it. Revit cannot save to an older version, and this page cannot convert one. To pass a model back, export IFC from the newer Revit and open that in the older one: geometry comes across, but sheets, views and native families do not.</p></div>' +
    '<div><h4>edb, fdb and sdb</h4><p>These model files can only be opened by the version that saved them, or a newer one. Export the text file from that program first.</p></div>' +
    '</div></div>';
  var files = [], box = el.querySelector(".dg-files"), drop = el.querySelector(".dg-drop"), input = el.querySelector("#dg-in");

  function draw(f) {
    var row = document.createElement("div"); row.className = "dg-file"; f.row = row; box.appendChild(row);
    row.innerHTML = "<div><h4>" + esc(f.name) + '</h4><p class="is">' + esc(f.is) + "</p></div>" + '<div class="dg-act"></div><div class="dg-out" role="status" aria-live="polite"></div>';
    if (f.targets && f.targets.length) {
      var act = row.querySelector(".dg-act");
      act.innerHTML = '<select aria-label="Downgrade ' + esc(f.name) + ' to">' + f.targets.map(function (t) { return '<option value="' + t.id + '">' + esc(t.label) + "</option>"; }).join("") + '</select><button type="button" class="btn btn-primary">Downgrade</button>';
      act.querySelector("button").addEventListener("click", function () { run(f); });
    }
    if (f.problem) row.querySelector(".dg-out").innerHTML = '<p class="' + (f.soft ? "" : "bad") + '">' + esc(f.problem) + "</p>";
  }
  async function add(file) {
    var f = { file: file, name: file.name, is: "" }, ext = (/\.([^.]+)$/.exec(file.name) || ["", ""])[1].toLowerCase();
    try {
      if (/^(edb|fdb|sdb)$/.test(ext)) { f.is = "CSI model file"; f.problem = "Open it in the version that saved it, export the text file (e2k, f2k or s2k), and drop that here."; draw(f); return; }
      var head = new Uint8Array(await file.slice(0, 8).arrayBuffer()), magic = bytesToText(head.subarray(0, 6));
      if (/^AC10\d\d$/.test(magic)) {
        f.kind = "dwg"; f.is = "AutoCAD " + dwgYear(magic) + " drawing";
        f.targets = DWG.slice(1).filter(function (d) { return d[0] < magic; }).map(function (d) { return { id: d[0], label: "AutoCAD " + d[1] }; });
        if (!f.targets.length) { f.problem = "This drawing is already in the oldest version offered here."; f.soft = true; }
      } else if (head[0] === 0xD0 && head[1] === 0xCF && /^(rvt|rfa|rte|rft)$/.test(ext)) {
        var y = revitVersion(new Uint8Array(await file.arrayBuffer()));
        f.is = y ? "Saved in Revit " + y : "Revit file"; f.soft = true;
        f.problem = (y ? "Open it in Revit " + y + " or newer. " : "The version could not be read. ") + "This page cannot downgrade it, and Revit itself cannot save to an older version. See Revit models below.";
      } else {
        var info = readCsi(bytesToText(new Uint8Array(await file.arrayBuffer())));
        if (!info) { f.is = "Not recognised"; f.problem = "This is not an e2k, f2k, s2k, dwg or Revit file, or it has no version line."; }
        else {
          f.kind = "csi"; f.info = info; f.is = info.program + " " + info.version + " text file"; f.targets = csiTargets(info);
          if (!f.targets.length) f.problem = info.program === "SAFE" ? "SAFE files from before version 20 use another layout and are not supported here." : "There is no older version to choose for this file.";
        }
      }
    } catch (err) { f.is = "Could not be read"; f.problem = String(err && err.message || err); }
    files.push(f); draw(f);
  }
  async function run(f) {
    var sel = f.row.querySelector("select"), btn = f.row.querySelector("button"), out = f.row.querySelector(".dg-out"), t = sel.value, label = sel.options[sel.selectedIndex].text;
    var stem = f.name.replace(/\.[^.]+$/, ""), ext = f.name.slice(stem.length);
    sel.disabled = btn.disabled = true; out.innerHTML = "<p>Reading</p>";
    try {
      var buf = await f.file.arrayBuffer(), name, res;
      if (f.kind === "dwg") {
        var r = await downgradeDwg(base, buf, t, function (s) { out.innerHTML = "<p>" + esc(s) + "&hellip;</p>"; });
        name = stem + "_" + dwgYear(t) + ext; save(r.bytes, name); res = dwgReport(r.report); f.result = r;
        out.innerHTML = "<p><strong>Saved as " + esc(name) + ".</strong> " + esc(res.ok[0]) + "</p>" + (res.notes.length ? list(res.notes) : "");
      } else {
        var d = downgradeCsi(bytesToText(new Uint8Array(buf)), f.info, +t);
        name = stem + "_" + f.info.program + t + ext; f.result = textToBytes(d.text); save(f.result, name);
        out.innerHTML = "<p><strong>Saved as " + esc(name) + ".</strong> " + (d.changes.length === 1 ? "Only the version line needed a change" : "Converted") + ", in " + d.lines.toLocaleString("en") + " lines:</p>" +
          list(d.changes.map(function (c) { return (c.line ? "Line " + c.line + ": " : "") + c.text; })) + (d.notes.length ? "<p>Before you use it:</p>" + list(d.notes) : "");
      }
    } catch (err) { out.innerHTML = '<p class="bad">Not converted to ' + esc(label) + ": " + esc(String(err && err.message || err).replace(/^Error:\s*/, "")) + "</p>"; }
    sel.disabled = btn.disabled = false;
  }
  async function addAll(l) { for (var i = 0; i < l.length; i++) await add(l[i]); }
  input.addEventListener("change", function () { var l = [].slice.call(input.files); input.value = ""; addAll(l); });
  ["dragenter", "dragover"].forEach(function (n) { el.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (n) { el.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
  el.addEventListener("drop", function (e) { addAll([].slice.call(e.dataTransfer.files)); });
  el.querySelector("[data-bat]").addEventListener("click", function () { var y = el.querySelector("#dg-year").value; save(textToBytes(batchFile(y)), "SADA DWG to " + y + ".bat"); });
}

window.SadaDowngrade = { mount: mount, readCsi: readCsi, csiTargets: csiTargets, downgradeCsi: downgradeCsi, bytesToText: bytesToText, textToBytes: textToBytes, revitVersion: revitVersion, downgradeDwg: downgradeDwg, dwgReport: dwgReport, batchFile: batchFile };
})();
