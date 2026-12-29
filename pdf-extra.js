// PDF tools, second part: the Office engine, drawings, TIFF, reading scans, the searchable text layer and PDF to Word.
// Shares the page's helpers ($, el, lib, note, say, prog, openJs, renderPage, toPage, turn, ...) with pdf.html.
"use strict";
Object.assign(LIBS, {
  pako: [CDN + "pako@2.1.0/dist/pako.min.js", "sha256-7eJpOkpqUSa501ZpBis1jsq2rnubhqHPMC/rRahRSQc="],
  UTIF: [CDN + "utif2@4.1.0/UTIF.js", "sha256-KQ6D0XGnP2BLLRcjhhsLVbpzCPeai7WUNg5idHT7MNE="],
  Tesseract: [CDN + "tesseract.js@7.0.0/dist/tesseract.min.js", "sha256-AAwn2c0N72Vfd7NscqOJwKsTeTqjHLTXqrVtCcCvvH4="]
});

/* ---------- Office engine: LibreOffice in a worker ---------- */
// It needs shared memory, which a browser allows only when the page is served with two extra headers. pdf-sw.js adds them.
if (window.isSecureContext && navigator.serviceWorker && !window.crossOriginIsolated) {
  navigator.serviceWorker.register("pdf-sw.js", { scope: "./pdf.html" }).then(() => navigator.serviceWorker.ready).then(() => {
    let done = false; try { done = sessionStorage.getItem("sw") === "1"; sessionStorage.setItem("sw", "1"); } catch (e) { done = true; }
    if (!done && !docs.length && !adds) location.reload();
  }).catch(() => {});
} else try { sessionStorage.removeItem("sw"); } catch (e) {}

const OFFICE_MB = 74, OFFICE = "pdf/office/", OTYPE = { "soffice.wasm": "application/wasm", "soffice.data": "application/octet-stream" };
// Each file is cut into packed pieces: [name, bytes, SHA-256]. A piece that has arrived is kept, so a broken download carries on from there.
const OFILES = {"browser.worker.global.js":[["CuaRBrWEcN9j.bin",25019,"CuaRBrWEcN9j84s3aoUyCEJMI8RBVCUvfDLEQ5QAzas="]],
"soffice.js":[["Ldev8OZixRcE.bin",88796,"Ldev8OZixRcEYHJd/VGGogLXVmkgNqE6VMLOlaP/zrI="]],
"soffice.worker.js":[["Zr9IDNfTvSUT.bin",1358,"Zr9IDNfTvSUTuQMEQQOPiZ0GvXRH1ivD6b+8CoI5p+o="]],
"soffice.wasm":[["divHaIjN2fuE.bin",4656501,"divHaIjN2fuE0xOZeqCUrK6eoKACOzwH/0ERSw8MM74="],["vrVUNeyKwxAQ.bin",5163068,"vrVUNeyKwxAQ+8IUDi6s8QE/K8byQvdUodcrxmk/x74="],["UlnlTQVCPfmq.bin",5186469,"UlnlTQVCPfmqGwTZcs/+JLaRyMrhY6842ZzUpFZUsSU="],["liuOUxVxkSl9.bin",5303446,"liuOUxVxkSl98nHUuDlZ3H7/k51raqX7Tei5wnb++Ts="],["WKqj4rTcjmbF.bin",5005519,"WKqj4rTcjmbFLA1V/cXil3DsFXpyrReX6hvNw3ihI1M="],["XVAgz3iUPjd5.bin",5123210,"XVAgz3iUPjd5UExsdbWkCdDw7FIPLT45x9MNAm0eiCc="],["vDK9IdzWfMOW.bin",7459428,"vDK9IdzWfMOWH8b7XEzjif6TK7E3X9MsBQ7V6qkfjfg="],["RHNpa8yCjHMa.bin",6741043,"RHNpa8yCjHMaobw0lFXXhkNVBWYdW2A0OD5l2GvnBCY="],["1PP09TYRnfXL.bin",4133324,"1PP09TYRnfXLh1gflSJKMv8WozPaWNdRORQzxtnKhbU="]],
"soffice.data":[["yLsK8pLZx7bD.bin",3248677,"yLsK8pLZ+7bDwNMd3flYlNJ9nClRZSFJb1ouidQAfu8="],["Avz6UHR0ZNxL.bin",697875,"Avz6UHR0ZN+Lsuadz0eZidRLVnv9PpSJacVr9HSygus="],["UsYdsRw94Wt5.bin",5752759,"UsYdsRw94Wt511bUZzwGOLM7FdpBbDlyX/L8NB1IvMA="],["n2JtZ4dpmhox.bin",7607792,"n2JtZ4dpmho/sPRDiBBq2toDRm5LvjItqP1kah5YzVE="],["2Dfxeg1St5Ro.bin",5131973,"2Df+eg1St5RoHEp76rIL4jN1TL4td3QIRAtAmXS3loE="],["wDdNTWUXOddM.bin",6170545,"wDdNTWUXOddMLHs+ilYEZJUkAYZyOJuXR4lKhjowoHQ="]]};
const PIECES = Object.values(OFILES).flat(), OBYTES = PIECES.reduce((s, p) => s + p[1], 0), officeStore = () => caches.open("sada-office-2.7.2");
async function officeSaved() { try { const c = await officeStore(), have = new Set((await c.keys()).map(r => r.url.split("/").pop())); return PIECES.every(p => have.has(p[0])); } catch (e) { return false; } }
async function officePiece([name, size, hash], got) {
  const url = OFFICE + name; let store = null; try { store = await officeStore(); const r = await store.match(url); if (r) { got(size); return await r.blob(); } } catch (e) {}
  for (let go = 1; ; go++) try {
    const r = await fetch(url); if (!r.ok) throw new Error("status " + r.status); const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got(n); }
    const b = new Blob(parts), h = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer())))); if (h !== hash) throw new Error("damaged piece");
    if (store) try { await store.put(url, new Response(b)); } catch (e) {} // no room to keep it: it still works now
    return b;
  } catch (e) { console.warn(e.message); got(0); if (go === 5) throw new Error("The Office engine could not be downloaded. What has arrived is kept: check your internet connection and add the file again."); await new Promise(s => setTimeout(s, go * 1500)); }
}
async function officeFile(k, got) {
  const out = []; for (const p of OFILES[k]) { const b = await officePiece(p, n => got(p[0], n)); out.push(await new Response(b.stream().pipeThrough(new DecompressionStream("gzip"))).blob()); }
  return new Blob(out, { type: OTYPE[k] || "text/javascript" });
}let officeUp = null, officeSeq = 0, officeRest = 0; const officeWait = new Map();
function officeCall(w, m, move) { return new Promise((ok, no) => { const id = ++officeSeq, late = setTimeout(() => { officeStop(); no(new Error("The Office engine took too long on this file.")); }, 240000); officeWait.set(id, { ok: v => { clearTimeout(late); ok(v); }, no: e => { clearTimeout(late); no(e); } }); w.postMessage({ ...m, id }, move || []); }); }
function officeStop() { if (officeUp) officeUp.then(o => { o.w.terminate(); o.urls.forEach(URL.revokeObjectURL); }).catch(() => {}); officeUp = null; officeWait.clear(); }
function office(tell) {
  return officeUp || (officeUp = (async () => {
    const got = {}, f = {}, saved = await officeSaved();
    for (const [k, n] of [["main", "browser.worker.global.js"], ["js", "soffice.js"], ["sub", "soffice.worker.js"], ["wasm", "soffice.wasm"], ["data", "soffice.data"]]) f[k] = await officeFile(n, (p, b) => { got[p] = b; if (!saved) tell(`Downloading the Office engine, once only: ${Math.round(Object.values(got).reduce((x, y) => x + y, 0) / OBYTES * 100)}%`); });
    tell("Starting the Office engine…");
    const quiet = "self.console={log(){},info(){},debug(){},warn(){},error(){},assert(){},time(){},timeEnd(){},trace(){},group(){},groupEnd(){}};\n", url = b => URL.createObjectURL(b);
    const js = async k => (await f[k].text()).replace(/"\+ALL"/g, '"-WARN-INFO"'), mk = async k => url(new Blob([quiet, await js(k)], { type: "text/javascript" }));
    const u = { sofficeJs: await mk("js"), sofficeWorkerJs: await mk("sub"), sofficeWasm: url(f.wasm), sofficeData: url(f.data) }, main = await mk("main"), w = new Worker(main);
    w.onmessage = e => { const m = e.data, q = officeWait.get(m.id); if (!q || m.type === "progress" || m.type === "loaded") return; officeWait.delete(m.id); if (m.type === "error") q.no(new Error(String(m.error || ""))); else q.ok(m.data); };
    w.onerror = e => { const err = new Error("The Office engine stopped. This file may need more memory than the browser has free."); console.error(e.message); officeWait.forEach(q => q.no(err)); officeStop(); };
    await officeCall(w, { type: "init", ...u, enableProgressTracking: false, verbose: false }); return { w, urls: [main, ...Object.values(u)] };
  })().catch(e => { officeUp = null; throw e; }));
}
async function officeToPdf(bytes, ext, name, tell) {
  clearTimeout(officeRest); const { w } = await office(tell); tell(`Converting ${name}…`); if (/^xls[xm]$/.test(ext)) bytes = await fitSheets(bytes); const b = bytes.slice();
  try { const out = await officeCall(w, { type: "convert", inputData: b, inputExt: ext, outputFormat: "pdf" }, [b.buffer]); officeRest = setTimeout(officeStop, 180000); return new Uint8Array(out); }
  catch (e) { if (/took too long|stopped/.test(e.message)) throw e; console.error(e); throw new Error(/password|detection aborted/i.test(e.message) ? "It is damaged, or it has an old kind of password. Open it in Office, save a copy without the password, then add that." : "The file is damaged or is not the type its name says."); }
}
// Word, Excel and PowerPoint files with a password (Office 2010 and later): the documented "agile" encryption, undone with the browser's own cryptography
async function officeUnlock(bytes, name) {
  const X = await lib("XLSX"); let box, info; try { box = X.CFB.read(bytes, { type: "array" }); info = new Uint8Array(X.CFB.find(box, "EncryptionInfo").content); } catch (e) { return bytes; }
  if (info[0] !== 4 || info[2] !== 4) throw new Error("It has an old kind of password. Open it in Office, save a copy without the password, then add that.");
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(info.subarray(8)), "text/xml"), tag = n => doc.getElementsByTagNameNS("*", n)[0], un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), kd = tag("keyData"), ek = tag("encryptedKey"), alg = e => e.getAttribute("hashAlgorithm").replace(/^SHA-?/, "SHA-"), S = crypto.subtle;
  const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; }, u32 = n => new Uint8Array([n, n >> 8, n >> 16, n >> 24]), hash = async (a, d) => new Uint8Array(await S.digest(a, d));
  const raw = async (key, iv, ct) => { const k = await S.importKey("raw", key, "AES-CBC", false, ["encrypt", "decrypt"]), pad = new Uint8Array(await S.encrypt({ name: "AES-CBC", iv: ct.slice(-16) }, k, new Uint8Array(0))); return new Uint8Array(await S.decrypt({ name: "AES-CBC", iv }, k, join(ct, pad))); }; // the browser insists on padding, so a valid last block is added
  const salt = un(ek.getAttribute("saltValue")), H = alg(ek), bits = +ek.getAttribute("keyBits") / 8, spin = +ek.getAttribute("spinCount"), fit = (a, n) => { const o = new Uint8Array(n).fill(0x36); o.set(a.subarray(0, n)); return o; };
  for (let bad = false; ; bad = true) {
    const pw = await askPassword(name, bad); if (pw === null) throw new Error("skipped"); const p16 = new Uint8Array(pw.length * 2); for (let i = 0; i < pw.length; i++) { p16[i * 2] = pw.charCodeAt(i); p16[i * 2 + 1] = pw.charCodeAt(i) >> 8; }
    let h = await hash(H, join(salt, p16)); const buf = new Uint8Array(4 + h.length); for (let i = 0; i < spin; i++) { buf.set(u32(i)); buf.set(h, 4); h = await hash(H, buf); }
    const part = async (id, a) => raw(fit(await hash(H, join(h, new Uint8Array(id))), bits), fit(salt, 16), un(ek.getAttribute(a)));
    const test = await hash(H, (await part([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], "encryptedVerifierHashInput")).subarray(0, salt.length)), want = await part([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], "encryptedVerifierHashValue"); if (test.some((v, i) => v !== want[i])) continue;
    const key = (await part([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], "encryptedKeyValue")).subarray(0, bits), pack = new Uint8Array(X.CFB.find(box, "EncryptedPackage").content), size = new DataView(pack.buffer, pack.byteOffset).getUint32(0, true), out = new Uint8Array(size), ks = un(kd.getAttribute("saltValue")), kh = alg(kd);
    for (let i = 0, at = 8; (i * 4096) < size; i++, at += 4096) { const ct = pack.subarray(at, Math.min(at + 4096, at + ((pack.length - at) & ~15))); out.set((await raw(key, fit(await hash(kh, join(ks, u32(i))), 16), ct)).subarray(0, size - i * 4096), i * 4096); }
    return out;
  }
}
async function fitSheets(bytes) { // a sheet nobody set up for printing is fitted to the page width, instead of being cut into strips
  try {
    const Z = await lib("JSZip"), z = await Z.loadAsync(bytes); let n = 0;
    for (const f of Object.keys(z.files).filter(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k))) {
      let t = await z.file(f).async("string"); if (/<pageSetup\b/.test(t)) continue; const cols = /<dimension ref="[A-Z]+\d+:([A-Z]+)\d+"/.exec(t), many = cols && (cols[1].length > 1 || cols[1] > "I"), set = `<pageSetup paperSize="9" orientation="${many ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>`;
      if (/<sheetPr\b[^>]*\/>/.test(t)) t = t.replace(/<sheetPr\b([^>]*)\/>/, '<sheetPr$1><pageSetUpPr fitToPage="1"/></sheetPr>'); else if (/<\/sheetPr>/.test(t)) t = t.replace(/<pageSetUpPr\b[^>]*\/>/, "").replace("</sheetPr>", '<pageSetUpPr fitToPage="1"/></sheetPr>'); else t = t.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
      if (/<pageMargins\b[^>]*\/>/.test(t)) t = t.replace(/(<pageMargins\b[^>]*\/>)/, "$1" + set); else { const at = t.search(/<(headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/); t = t.slice(0, at) + '<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' + set + t.slice(at); }
      z.file(f, t); n++;
    }
    return n ? await z.generateAsync({ type: "uint8array", compression: "DEFLATE" }) : bytes;
  } catch (e) { return bytes; }
}
let officeAnswer = "";
async function officeChoice(name, quick) { // "full", "quick" or "skip"
  if (!window.crossOriginIsolated) { if (quick) return "quick"; throw new Error("Reload this page once, then add the file again: the Office engine needs it."); }
  if (officeUp || await officeSaved()) return "full"; if (officeAnswer === "full" || (officeAnswer === "quick" && quick)) return officeAnswer;
  $("offmsg").textContent = `${name} needs the Office engine to come out as it looks in Office, with real text. The engine downloads once, about ${OFFICE_MB} MB, and stays on this computer. The file itself is not sent anywhere.`; $("offquick").hidden = !quick;
  const d = $("askoffice"); d.returnValue = "skip"; d.showModal(); const v = await new Promise(r => d.addEventListener("close", () => r(d.returnValue || "skip"), { once: true })); if (v !== "skip") officeAnswer = v; return v;
}

/* ---------- DWG and DXF ---------- */
let plotter = null, plotSeq = 0; const plotWait = new Map();
function plot(bytes, black) {
  if (!plotter) {
    const root = new URL("pdf/engine/_framework/dotnet.js", location.href).href;
    const code = `const up=import(${JSON.stringify(root)}).then(m=>m.dotnet.create()).then(r=>r.getAssemblyExports(r.getConfig().mainAssemblyName));self.addEventListener("message",async e=>{const{id,bytes,black}=e.data;try{const x=await up;self.postMessage({id,out:x.Engine.Plot(bytes,black)})}catch(err){self.postMessage({id,err:String(err&&err.message||err)})}});`;
    plotter = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" });
    plotter.onmessage = e => { const q = plotWait.get(e.data.id); plotWait.delete(e.data.id); if (e.data.err !== undefined) q.no(new Error(e.data.err)); else q.ok(e.data.out); };
    plotter.onerror = e => { console.error(e.message); plotWait.forEach(q => q.no(new Error("The drawing engine could not start."))); plotWait.clear(); plotter = null; };
  }
  return new Promise((ok, no) => { const id = ++plotSeq; plotWait.set(id, { ok, no }); plotter.postMessage({ id, bytes, black }); });
}
async function drawingToPdf(bytes, d) {
  let sheets; try { sheets = JSON.parse(await plot(bytes, $("ink").value === "black")); } catch (e) { console.error(e); if (/engine/.test(e.message)) throw e; throw new Error("The drawing is damaged or was saved by a version this page can’t read."); }
  if (!sheets.length) throw new Error("There is nothing to plot in this drawing.");
  const L = await lib("PDFLib"), out = await L.PDFDocument.create(), font = await out.embedFont(L.StandardFonts.Helvetica), pics = new Map(), left = {};
  for (const s of sheets) {
    const pg = out.addPage([s.w, s.h]), F = pg.node.newFontDictionary("F", font.ref), o = ["1 J 1 j\n", s.content], hide = [], n = v => (Math.abs(v) < 1e-5 ? 0 : v).toFixed(4);
    for (const [str, x, y, H, a, W, ha, va, box, ls, rgb, clip] of s.texts) {
      const size = H / 0.718, wide = t => { try { return font.widthOfTextAtSize(t, size) * W; } catch (e) { return t.length * H * 0.75 * W; } }; let lines = str.split("\n"), sq = W;
      if (box > 0) lines = lines.flatMap(l => { const r = []; let c = ""; for (const w of l.split(" ")) { const t = c ? c + " " + w : w; if (c && wide(t) > box * 1.02) { r.push(c); c = w; } else c = t; } r.push(c); return r; });
      const co = Math.cos(a), si = Math.sin(a), step = (ls || 1.667) * H, total = H + (lines.length - 1) * step; let v = va === 3 ? -H : va === 2 ? total / 2 - H : total - H;
      if (clip) o.push(`q ${clip[0]} ${clip[1]} ${clip[2] - clip[0]} ${clip[3] - clip[1]} re W n\n`);
      for (const l of lines) {
        if (l.trim()) {
          let hex = null; try { hex = font.encodeText(l).asString(); } catch (e) {} let w = wide(l); if (box < 0) { sq = W * Math.min(4, -box / w); w = -box; } const u = ha === 1 ? -w / 2 : ha === 2 ? -w : 0;
          if (hex !== null) { const px = x + u * co - v * si, py = y + u * si + v * co, c = rgb.split(",").join(" "); o.push(`BT ${c} rg /${F.asString().slice(1)} ${size.toFixed(3)} Tf ${(sq * 100).toFixed(2)} Tz ${n(co)} ${n(si)} ${n(-si)} ${n(co)} ${px.toFixed(3)} ${py.toFixed(3)} Tm <${hex}> Tj ET\n`); }
          else { // Arabic and other scripts: drawn by the browser, with the text itself laid over it unseen
            const key = l + "|" + rgb; let p = pics.get(key); if (!p) { const q = await textPng(l, 90, `rgb(${rgb.split(",").map(z => Math.round(z * 255))})`, 400); p = { im: await out.embedPng(q.bytes), r: q.r }; pics.set(key, p); }
            const ih = 2 * H, iw = (box < 0 ? -box : ih * p.r * W), u2 = ha === 1 ? -iw / 2 : ha === 2 ? -iw : 0, v2 = v - H / 2, X = pg.node.newXObject("T", p.im.ref);
            o.push(`q ${n(iw * co)} ${n(iw * si)} ${n(-ih * si)} ${n(ih * co)} ${(x + u2 * co - v2 * si).toFixed(3)} ${(y + u2 * si + v2 * co).toFixed(3)} cm ${X.asString()} Do Q\n`);
            hide.push({ s: l, px: x + u2 * co - v * si, py: y + u2 * si + v * co, w: iw, h: H * 1.3, a });
          }
        }
        v -= step;
      }
      if (clip) o.push("Q\n");
    }
    const cx = out.context; pg.node.addContentStream(cx.register(cx.flateStream(o.join("")))); if (hide.length) hidden(L, out, pg, hide); for (const k in s.skipped) left[k] = (left[k] || 0) + s.skipped[k];
  }
  const miss = Object.entries(left).filter(([k]) => !/Construction|VIEWPORT/i.test(k)); d.note = `plotted ${sheets.length} sheet${sheets.length === 1 ? "" : "s"} (${sheets.slice(0, 4).map(s => s.name).join(", ")}${sheets.length > 4 ? "…" : ""}).` + (miss.length ? ` Not drawn: ${miss.map(([k, n]) => `${n} × ${k}`).join(", ")}.` : "");
  return out.save();
}

/* ---------- TIFF ---------- */
async function tiffToPdf(f, bytes) {
  await lib("pako"); const U = await lib("UTIF"), buf = bytes.slice().buffer; let ifds; try { ifds = U.decode(buf); } catch (e) { throw new Error("The picture is damaged."); }
  const L = await lib("PDFLib"), out = await L.PDFDocument.create(); let n = 0;
  for (const i of ifds) {
    if (!i.t256) continue; try { U.decodeImage(buf, i, ifds); } catch (e) { continue; } if (!i.width) continue; const c = el("canvas", { width: i.width, height: i.height }); c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(U.toRGBA8(i)), i.width, i.height), 0, 0);
    const one = await L.PDFDocument.load(await imageToPdf(new File([await canvasBlob(c, "image/png")], "p.png", { type: "image/png" }), null)); (await out.copyPages(one, [0])).forEach(p => out.addPage(p)); n++;
  }
  if (!n) throw new Error("There is no picture in this file that can be read."); return out.save();
}

/* ---------- unseen text layer: any language, one tiny font without shapes ---------- */
function blankTtf() {
  const u16 = (...v) => v.flatMap(x => [x >> 8 & 255, x & 255]), u32 = (...v) => v.flatMap(x => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255]);
  const T = {
    "OS/2": [...u16(3, 500, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 250, 0), ...Array(10).fill(0), ...u32(1, 0, 0, 0), 83, 65, 68, 65, ...u16(64, 0, 65535, 800, 65336, 0, 800, 200), ...u32(1, 0), ...u16(500, 700, 0, 32, 0)],
    cmap: [...u16(0, 1, 3, 1), ...u32(12), ...u16(4, 24, 0, 2, 2, 0, 0, 65535, 0, 65535, 1, 0)], glyf: [0, 0, 0, 0],
    head: [...u32(0x10000, 0x10000, 0, 0x5f0f3cf5), ...u16(11, 1000), ...Array(16).fill(0), ...u16(0, 0, 500, 1000, 0, 8, 2, 0, 0)],
    hhea: [...u32(0x10000), ...u16(1000, 65535, 0, 500, 0, 0, 500, 1, 0, 0, 0, 0, 0, 0, 0, 2)], hmtx: u16(500, 0, 500, 0), loca: u16(0, 0, 0),
    maxp: [...u32(0x10000), ...u16(2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)], name: u16(0, 0, 6), post: [...u32(0x30000, 0), ...u16(0, 0), ...u32(1, 0, 0, 0, 0)]
  };
  const names = Object.keys(T).sort(), sum = a => { let s = 0; for (let i = 0; i < a.length; i += 4) s = (s + ((a[i] << 24 | (a[i + 1] || 0) << 16 | (a[i + 2] || 0) << 8 | (a[i + 3] || 0)) >>> 0)) >>> 0; return s; };
  let at = 12 + 16 * names.length; const dir = [...u32(0x10000), ...u16(names.length, 128, 3, names.length * 16 - 128)], body = []; let headAt = 0;
  for (const n of names) { const d = T[n], len = d.length; if (n === "head") headAt = at; dir.push(...[...n].map(c => c.charCodeAt(0)), ...u32(sum(d), at, len)); while (d.length % 4) d.push(0); body.push(...d); at += d.length; }
  const f = new Uint8Array([...dir, ...body]), adj = (0xb1b0afba - sum(f)) >>> 0; new DataView(f.buffer).setUint32(headAt + 8, adj); return f;
}
const hiddenFont = new WeakMap(), RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
function hidden(L, out, pg, words) { // words: {s, px, py, w, h, a} at the page's own axes, or {s, x, y, w, h} as seen from the top left
  const cx = out.context; let ref = hiddenFont.get(out);
  if (!ref) {
    const ttf = blankTtf(), S = s => L.PDFString.of(s), map = new Uint8Array(131072); for (let i = 1; i < map.length; i += 2) map[i] = 1;
    const fd = cx.register(cx.obj({ Type: "FontDescriptor", FontName: "SadaText", Flags: 5, FontBBox: [0, 0, 500, 1000], ItalicAngle: 0, Ascent: 1000, Descent: -1, CapHeight: 1000, StemV: 80, FontFile2: cx.register(cx.flateStream(ttf, { Length1: ttf.length })) }));
    const cid = cx.register(cx.obj({ Type: "Font", Subtype: "CIDFontType2", BaseFont: "SadaText", CIDSystemInfo: { Registry: S("Adobe"), Ordering: S("Identity"), Supplement: 0 }, DW: 500, FontDescriptor: fd, CIDToGIDMap: cx.register(cx.flateStream(map)) }));
    const uni = cx.register(cx.flateStream("/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0000> <FFFF> <0000> endbfrange endcmap CMapName currentdict /CMap defineresource pop end end"));
    ref = cx.register(cx.obj({ Type: "Font", Subtype: "Type0", BaseFont: "SadaText", Encoding: "Identity-H", DescendantFonts: [cid], ToUnicode: uni })); hiddenFont.set(out, ref);
  }
  const F = pg.node.newFontDictionary("H", ref).asString(), r = turn(pg) * Math.PI / 180, [, H] = seenSize(pg), o = ["q BT 3 Tr\n"];
  for (const w of words) {
    let s = w.s; if (!s || !(w.w > 0) || !(w.h > 0)) continue; if (RTL.test(s)) s = [...s].reverse().join("").replace(/[0-9A-Za-z\u0660-\u0669][0-9A-Za-z\u0660-\u0669.,:/\-]*/g, m => [...m].reverse().join("")); // stored the way printed Arabic is: left to right as seen
    let a = w.a, x = w.px, y = w.py; if (a === undefined) { a = r; [x, y] = toPage(pg, w.x, H - (w.y + w.h * 0.8)); } let hex = ""; for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0");
    const co = Math.cos(a), si = Math.sin(a), size = w.h; o.push(`${F} ${size.toFixed(2)} Tf ${(w.w / (s.length * 0.5 * size) * 100).toFixed(2)} Tz ${co.toFixed(5)} ${si.toFixed(5)} ${(-si).toFixed(5)} ${co.toFixed(5)} ${x.toFixed(2)} ${y.toFixed(2)} Tm <${hex}> Tj\n`);
  }
  o.push("ET Q\n"); pg.node.normalize(); pg.node.addContentStream(cx.register(cx.flateStream(o.join("")))); pg.contentStream = pg.contentStreamRef = undefined;
}

/* ---------- reading scans ---------- */
let reader = null, readerLang = "";
async function readScan(p, lang, k, all) { // words of a page that is only a picture, in points from its top left
  p.doc.read = p.doc.read || {}; const key = p.index + "/" + p.rot + "/" + lang; if (p.doc.read[key]) return p.doc.read[key];
  const T = await lib("Tesseract"); say(`Reading page ${k} of ${all}…`);
  if (!reader || readerLang !== lang) { if (reader) (await reader).terminate(); readerLang = lang; reader = (async () => T.createWorker(lang.split("+"), 1, { workerPath: await blobUrl(CDN + "tesseract.js@7.0.0/dist/worker.min.js", "sha256-V2t99+M5PhN+UYSTV8mttT/nrBu2m/oGzz1hUg8YLG0="), workerBlobURL: false }))().catch(e => { reader = null; console.error(e); throw new Error("The scan reader could not be loaded. Check your internet connection and try again."); }); }
  const w = await reader, c = el("canvas"); let s = 1; await renderPage(p, p.rot, c, v => s = Math.min(300 / 72, 4200 / Math.max(v.width, v.height)));
  const { data } = await w.recognize(c, {}, { blocks: true, text: false }), out = [];
  for (const b of data.blocks || []) for (const q of b.paragraphs) for (const l of q.lines) { const lh = (l.bbox.y1 - l.bbox.y0) / s; for (const x of l.words) { const s1 = x.text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim(); if (s1 && x.confidence > 25) out.push({ s: s1, x: x.bbox.x0 / s, y: l.bbox.y0 / s, w: (x.bbox.x1 - x.bbox.x0) / s, h: lh }); } }
  return p.doc.read[key] = out;
}
async function hasText(p) { const t = await (await p.doc.pdf.getPage(p.index + 1)).getTextContent(); return t.items.reduce((n, i) => n + (i.str ? i.str.trim().length : 0), 0) > 12; }
async function addScanText(L, out, P, list, lang) { let n = 0; for (let i = 0; i < list.length; i++) { if (await hasText(list[i])) continue; const w = await readScan(list[i], lang, i + 1, list.length); if (w.length) { hidden(L, out, P[i], w); n++; } prog((i + 1) / list.length); } return n; }
async function seenWords(j, i) { // every piece of text on a finished page, for the pages that are turned into pictures
  const m = await pdfjs(), pg = await j.pdf.getPage(i), v = pg.getViewport({ scale: 1 }), out = [];
  for (const t of (await pg.getTextContent()).items) { if (!t.str || !t.str.trim()) continue; const q = m.Util.transform(v.transform, t.transform), h = Math.hypot(q[2], q[3]); if (h > 0.5 && Math.abs(q[1]) < 0.01 * h) out.push({ s: t.str, x: q[4], y: q[5] - h * 0.8, w: t.width, h }); } return out;
}

/* ---------- PDF to text, Word, Excel ---------- */
const AR = RTL;
async function readLines(p, k, all) { // rows of text cells, in the order a person reads them
  const m = await pdfjs(), pg = await p.doc.pdf.getPage(p.index + 1), v = pg.getViewport({ scale: 1, rotation: (pg.rotate + p.rot) % 360 }), tc = await pg.getTextContent(); let it = []; const turned = []; let scan = false;
  const lang = $("scan").value;
  if (lang && !(await hasText(p))) { scan = true; it = (await readScan(p, lang, k, all)).map(w => ({ x: w.x, y: w.y + w.h * 0.8, w: w.w, h: w.h * 0.85, s: w.s, f: "" })); }
  else for (const i of tc.items) if (i.str && i.str.trim()) { const t = m.Util.transform(v.transform, i.transform), h = Math.hypot(t[2], t[3]) || 10, a = Math.atan2(t[1], t[0]); if (Math.abs(a) > 0.06) { it.push({ x: t[4], y: t[5], w: h, h, s: i.str, solo: true, f: i.fontName }); turned.push({ x: t[4], y: t[5], a, w: i.width, h }); continue; } it.push({ x: t[4], y: t[5], w: i.width, h, s: i.str, f: i.fontName }); }
  it.sort((a, b) => a.y - b.y || a.x - b.x); const rows = [];
  for (const i of it) { const r = rows.slice(-4).reverse().find(r => !i.solo && !r.solo && Math.abs(r.y - i.y) < Math.min(r.h, i.h) * 0.5); if (r) { r.items.push(i); r.h = Math.max(r.h, i.h); } else rows.push({ y: i.y, h: i.h, solo: i.solo, items: [i] }); }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x); const cells = []; let c = null;
    for (const i of r.items) { const gap = c ? i.x - (c.x + c.w) : 0; if (!c || gap > r.h * 1.1) { c = { x: i.x, w: i.w, parts: [i] }; cells.push(c); } else { c.parts.push(i); c.w = Math.max(c.w, i.x + i.w - c.x); } }
    for (const q of cells) { const rtl = q.parts.reduce((n, i) => n + (AR.test(i.s) ? i.s.length : 0), 0) * 2 > q.parts.reduce((n, i) => n + i.s.length, 0); q.h = Math.max(...q.parts.map(i => i.h)); q.f = q.parts.slice().sort((a, b) => b.s.length - a.s.length)[0].f; if (rtl) q.parts.reverse(); q.rtl = rtl; let s = "", prev = null; for (const i of q.parts) { const gap = prev ? (rtl ? prev.x - (i.x + i.w) : i.x - (prev.x + prev.w)) : 0; s += (prev && gap > r.h * 0.15 && !/\s$/.test(s) && !/^\s/.test(i.s) ? " " : "") + i.s; prev = i; } q.s = s.replace(/\s+/g, " ").trim(); }
    r.cells = cells; r.rtl = cells.filter(q => q.rtl).length * 2 > cells.length;
  }
  return { rows, W: v.width, H: v.height, pg, turned, scan };
}
// Bold, italic, code or another colour inside a line: one run for each. Colours are known once the page has been looked at.
function splitRuns(R) {
  for (const r of R.rows) for (const q of r.cells) {
    const main = q.parts.slice().sort((a, b) => b.s.length - a.s.length)[0]; q.color = main.color; if (q.rtl || !q.parts.some(i => i.f !== q.f || i.color !== q.color)) continue; const g = [];
    for (const i of q.parts) { const l = g[g.length - 1], sp = l && i.x - (l.x + l.w) > r.h * 0.15 && !/\s$/.test(l.s) && !/^\s/.test(i.s) ? " " : ""; if (l && l.f === i.f && l.color === i.color) { l.s += sp + i.s; l.w = i.x + i.w - l.x; } else { const gap = l ? i.x - (l.x + l.w) : 0; if (l && sp && gap > r.h * 0.4) g.push({ f: l.f, h: l.h, x: l.x + l.w, w: gap, s: " ", color: l.color }); else if (l) { l.s += sp; l.w = i.x - l.x; } g.push({ f: i.f, h: i.h, x: i.x, w: i.w, s: i.s, color: i.color }); } } q.runs = g;
  }
}
function toGrid(rows) { // columns = bands of x that cells of multi-cell rows share
  let bands = rows.filter(r => r.cells.length > 1).flatMap(r => r.cells.map(c => [c.x, c.x + c.w])).sort((a, b) => a[0] - b[0]); const m = [];
  for (const b of bands) { const l = m[m.length - 1]; if (l && b[0] < l[1] - 1) l[1] = Math.max(l[1], b[1]); else m.push([...b]); } if (!m.length) m.push([0, 1e5]);
  return rows.map(r => { const o = Array(m.length).fill(""); for (const c of r.cells) { let best = 0, bv = -1e9; m.forEach((b, i) => { const v = Math.min(b[1], c.x + c.w) - Math.max(b[0], c.x) - (r.cells.length === 1 ? Math.abs(b[0] - c.x) : 0); if (v > bv) { bv = v; best = i; } }); o[best] = o[best] ? o[best] + " " + c.s : c.s; } return o; });
}
const xml = s => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function fontOf(pg, id) {
  let o = null; try { o = id && pg.commonObjs.has(id) ? pg.commonObjs.get(id) : null; } catch (e) {} let n = (o && o.name || "").replace(/^[A-Z]{6}\+/, ""); const bold = !!(o && (o.bold || o.black)) || /bold|black|heavy|semibold/i.test(n), italic = !!(o && o.italic) || /italic|oblique/i.test(n);
  n = n.replace(/[-,](Bold|Italic|Oblique|Regular|Roman|Medium|Light|Semibold|Black).*$/i, "").replace(/(PS)?MT$/, "").replace(/PS$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").trim();
  if (!n || /^(g_|helvetica|liberation ?sans|arimo|nimbus ?sans|T\d|F\d|CID)/i.test(n)) n = "Arial"; else if (/^(times|liberation ?serif|tinos|nimbus ?rom)/i.test(n)) n = "Times New Roman"; else if (/^(courier|liberation ?mono)/i.test(n)) n = "Courier New"; else if (/^carlito/i.test(n)) n = "Calibri"; else if (/^caladea/i.test(n)) n = "Cambria"; return { name: n, bold, italic };
}
const ruler = document.createElement("canvas").getContext("2d");
// The page twice: as it is, and without its text. The second one goes behind the editable text.
async function pageLook(p, R) {
  const s0 = Math.min(2.2, 3600 / Math.max(R.W, R.H)), A = el("canvas"), B = el("canvas"), g = B.getContext("2d"); await renderPage(p, p.rot, A, s0); g.fillText = g.strokeText = () => {}; await renderPage(p, p.rot, B, s0); delete g.fillText; delete g.strokeText;
  const w = A.width, h = A.height, sx = w / R.W, a = A.getContext("2d").getImageData(0, 0, w, h), im = g.getImageData(0, 0, w, h), b = im.data, d = a.data, far = (i, r, gg, bb, q) => Math.abs(q[i] - r) + Math.abs(q[i + 1] - gg) + Math.abs(q[i + 2] - bb);
  const area = (x0, y0, x1, y1) => [Math.max(0, Math.floor(x0 * sx)), Math.max(0, Math.floor(y0 * sx)), Math.min(w, Math.ceil(x1 * sx)), Math.min(h, Math.ceil(y1 * sx))];
  for (const t of R.turned) { const c = Math.cos(t.a), s = Math.sin(t.a), xs = [t.x, t.x + c * t.w, t.x + s * t.h, t.x + c * t.w + s * t.h, t.x - s * t.h * 0.3], ys = [t.y, t.y + s * t.w, t.y - c * t.h, t.y + s * t.w - c * t.h, t.y + c * t.h * 0.3], [x0, y0, x1, y1] = area(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); for (let y = y0; y < y1; y++) for (let i = (y * w + x0) * 4, e = (y * w + x1) * 4; i < e; i++) b[i] = d[i]; } // turned text stays in the picture
  for (const r of R.rows) for (const q of r.cells) for (const c of q.parts) {
    if (r.solo) continue; const [x0, y0, x1, y1] = area(c.x - 0.5, r.y - c.h * 0.95, c.x + c.w + 0.5, r.y + c.h * 0.28); let best = 0, bi = -1, diff = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, f = far(i, b[i], b[i + 1], b[i + 2], d); if (f > 60) diff++; if (f > best) { best = f; bi = i; } }
    if (diff < 4) { // the text is part of the picture (a scan, or an unusual font): paint it over
      const edge = new Map(); for (let x = x0; x < x1; x++) for (const y of [y0, y1 - 1]) { const i = (y * w + x) * 4, k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, e = edge.get(k) || [0, i]; e[0]++; edge.set(k, e); } let bg = [0, 0]; edge.forEach(e => { if (e[0] > bg[0]) bg = e; }); const br = d[bg[1]], bgc = d[bg[1] + 1], bb = d[bg[1] + 2]; best = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, f = far(i, br, bgc, bb, d); if (f > best) { best = f; bi = i; } b[i] = br; b[i + 1] = bgc; b[i + 2] = bb; }
    }
    c.color = bi < 0 ? "000000" : [d[bi], d[bi + 1], d[bi + 2]].map(v => Math.min(255, Math.round(v / 12) * 12 + (v > 246 ? 9 : 0)).toString(16).padStart(2, "0")).join(""); if (bi >= 0 && Math.max(d[bi], d[bi + 1], d[bi + 2]) < 30) c.color = "000000";
  }
  splitRuns(R); g.putImageData(im, 0, 0); let ink = false; for (let i = 0; i < b.length && !ink; i += 4) if (b[i] < 246 || b[i + 1] < 246 || b[i + 2] < 246) ink = true; return { canvas: B, scale: sx, ink };
}
async function picturesOn(p, R) { // where the page shows pictures, as seen
  const m = await pdfjs(), ops = await R.pg.getOperatorList(), v = R.pg.getViewport({ scale: 1, rotation: (R.pg.rotate + p.rot) % 360 }), O = m.OPS, st = []; let t = v.transform; const out = [];
  ops.fnArray.forEach((f, i) => { const a = ops.argsArray[i]; if (f === O.save) st.push(t); else if (f === O.restore) t = st.pop() || t; else if (f === O.transform) t = m.Util.transform(t, a); else if (f === O.paintFormXObjectBegin) { st.push(t); if (a && a[0]) t = m.Util.transform(t, a[0]); } else if (f === O.paintFormXObjectEnd) t = st.pop() || t; else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) { const xs = [t[4], t[4] + t[0], t[4] + t[2], t[4] + t[0] + t[2]], ys = [t[5], t[5] + t[1], t[5] + t[3], t[5] + t[1] + t[3]], x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys)), w = Math.min(R.W, Math.max(...xs)) - x, h = Math.min(R.H, Math.max(...ys)) - y; if (w > 14 && h > 14 && !(R.scan && w * h > R.W * R.H * 0.8)) out.push({ x, y, w, h }); } });
  return out.filter((q, i) => !out.some((z, k) => k !== i && z.x <= q.x + 1 && z.y <= q.y + 1 && z.x + z.w >= q.x + q.w - 1 && z.y + z.h >= q.y + q.h - 1 && (z.w * z.h > q.w * q.h || k < i)));
}
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
const emu = v => Math.round(v * 12700);
function wRun(t, c, F, k, fit) { // one run, narrowed or widened so it takes the width it had on the page
  const sz = Math.max(2, Math.min(3200, Math.round(c.h * k * 2))); let w = ""; if (fit) { ruler.font = `${F.italic ? "italic " : ""}${F.bold ? "bold " : ""}100px "${F.name}", Arial`; const r = c.w / (ruler.measureText(t).width * c.h / 100); if (r > 0.4 && r < (t.trim() ? 2.5 : 6) && Math.abs(r - 1) > 0.015) w = `<w:w w:val="${Math.round(r * 100)}"/>`; }
  return `<w:r><w:rPr><w:rFonts w:ascii="${xml(F.name)}" w:hAnsi="${xml(F.name)}" w:cs="${xml(F.name)}" w:eastAsia="${xml(F.name)}"/>${F.bold ? "<w:b/><w:bCs/>" : ""}${F.italic ? "<w:i/><w:iCs/>" : ""}${c.color && c.color !== "000000" ? `<w:color w:val="${c.color}"/>` : ""}${w}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${AR.test(t) ? "<w:rtl/>" : ""}</w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
}
const wCell = (c, F, k, fit, before = "") => c.runs ? c.runs.map((r, i) => wRun((i ? "" : before) + r.s, r, F(r), k, fit)).join("") : wRun(before + c.s, c, F(c), k, fit);
// Rows of a table, with the lines of one cell put back together: a line that leaves the first column empty belongs to the row above.
function tableRows(rows) {
  const starts = []; for (const r of rows) for (const c of r.cells) if (!starts.some(s => Math.abs(s - c.x) < r.h * 0.8)) starts.push(c.x); starts.sort((a, b) => a - b);
  const count = starts.map(s => rows.filter(r => r.cells.some(c => Math.abs(c.x - s) < r.h * 0.8)).length), most = Math.max(...count), cols = starts.filter((s, i) => count[i] >= Math.max(2, most * 0.2) || rows.length < 3); if (!cols.length) cols.push(starts[0]);
  const out = []; let prev = null;
  for (const r of rows) {
    const line = cols.map(() => []); for (const c of r.cells) { let k = 0; cols.forEach((s, i) => { if (c.x >= s - r.h * 0.8) k = i; }); line[k].push(c); }
    if (prev && !line[0].length && r.y - prev.y < r.h * 2) line.forEach((l, i) => out[out.length - 1][i].push(...l)); else out.push(line); prev = r;
  }
  return { cols, out };
}
async function toDocx(list, step) {
  const media = [], exact = $("wordlook").value === "same"; let body = "", blank = 0, id = 10;
  const store = async (c, x, y, w, h) => { let q = c; if (w) { q = el("canvas", { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }); q.getContext("2d").drawImage(c, -Math.round(x), -Math.round(y)); } const [a, b] = [await canvasBlob(q, "image/png"), await canvasBlob(q, "image/jpeg", 0.9)], png = a.size < b.size * 1.3; media.push({ ext: png ? "png" : "jpeg", bytes: await blobBytes(png ? a : b) }); return media.length; };
  const pic = (n, w, h) => `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${++id}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIm${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  const float = (x, y, w, h, inner, behind, z) => `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${z}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV><wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${++id}" name="Item ${id}"/><wp:cNvGraphicFramePr/>${inner}</wp:anchor>`;
  const sect = (W, H, mg) => `<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="${Math.round(W * 20)}" w:h="${Math.round(H * 20)}"${W > H ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${mg}" w:right="${mg}" w:bottom="${mg}" w:left="${mg}" w:header="300" w:footer="300" w:gutter="0"/></w:sectPr>`;
  for (let n = 0; n < list.length; n++) {
    const p = list[n], R = await readLines(p, n + 1, list.length), k = Math.min(1, 1580 / Math.max(R.W, R.H)), look = await pageLook(p, R), last = n === list.length - 1; if (!R.rows.length) blank++; const F = c => fontOf(R.pg, c.f);
    if (exact) {
      let runs = ""; if (look.ink) { const m = await store(look.canvas); runs += `<w:r><w:drawing>${float(0, 0, R.W * k, R.H * k, pic(m, R.W * k, R.H * k), true, 1)}</w:drawing></w:r>`; } let z = 2;
      const rows = R.rows.filter(r => !r.solo);
      for (let i = 0; i < rows.length; i++) for (const c of rows[i].cells) {
        if (c.used) continue; const lines = [{ c, y: rows[i].y }]; let prev = lines[0]; // following lines of the same paragraph share one box
        for (let q = i + 1; q < rows.length && rows[q].y - prev.y < c.h * 2.1; q++) { const d = rows[q].cells.find(d => !d.used && d.rtl === c.rtl && Math.abs(d.h - c.h) < c.h * 0.08 && d.f === c.f && d.color === c.color && (c.rtl ? Math.abs(d.x + d.w - c.x - c.w) : Math.abs(d.x - c.x)) < c.h * 0.4); if (!d) { if (rows[q].cells.some(d => d.x < c.x + c.w && d.x + d.w > c.x)) break; continue; } const pitch = rows[q].y - prev.y; if (pitch < c.h * 0.8 || (lines.length > 1 && Math.abs(pitch - (lines[1].y - lines[0].y)) > c.h * 0.12)) break; prev = { c: d, y: rows[q].y }; lines.push(prev); }
        lines.forEach(l => l.c.used = true); const L1 = lines.length > 1 ? (prev.y - lines[0].y) / (lines.length - 1) : c.h * 1.2, x0 = Math.min(...lines.map(l => l.c.x)), w0 = Math.max(...lines.map(l => l.c.x + l.c.w)) - x0, slack = w0 * 0.12 + c.h, x = c.rtl ? Math.max(0, x0 - slack) : x0, w = w0 + (c.rtl ? x0 - x : slack), top = lines[0].y - L1 * 0.8, h = L1 * lines.length;
        const text = lines.map((l, q) => (q ? "<w:r><w:br/></w:r>" : "") + wCell(l.c, F, k, true)).join("");
        runs += `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${float(x * k, top * k, w * k + 1, h * k + 1, `<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w * k + 1)}" cy="${emu(h * k + 1)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent><w:p><w:pPr>${c.rtl ? "<w:bidi/>" : ""}<w:spacing w:before="0" w:after="0" w:line="${Math.max(20, Math.round(L1 * k * 20))}" w:lineRule="exact"/></w:pPr>${text}</w:p></w:txbxContent></wps:txbx><wps:bodyPr wrap="${c.rtl ? "square" : "none"}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic>`, false, ++z)}</w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
      }
      body += `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${last ? "" : sect(R.W * k, R.H * k, 200)}</w:pPr>${runs}</w:p>` + (last ? sect(R.W * k, R.H * k, 200) : "");
    } else {
      const rows = R.rows, pics = (await picturesOn(p, R)).sort((a, b) => a.y - b.y), right = Math.max(0, ...rows.map(r => Math.max(...r.cells.map(c => c.x + c.w)))), left = Math.min(1e5, ...rows.map(r => r.cells[0].x)), room = (R.W * k) - 100;
      const para = (inner, o = "") => `<w:p><w:pPr>${o}<w:spacing w:after="80"/></w:pPr>${inner}</w:p>`, drop = async y => { let s = ""; while (pics.length && pics[0].y + pics[0].h / 2 < y) { const q = pics.shift(), z = Math.min(1, room / (q.w * k)) * k, m = await store(look.canvas, q.x * look.scale, q.y * look.scale, q.w * look.scale, q.h * look.scale); s += para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(q.w * z)}" cy="${emu(q.h * z)}"/><wp:docPr id="${++id}" name="Picture ${m}"/><wp:cNvGraphicFramePr/>${pic(m, q.w * z, q.h * z)}</wp:inline></w:drawing></w:r>`); } return s; };
      if (!rows.length && look.ink && !pics.length) pics.push({ x: 0, y: 0, w: R.W, h: R.H });
      for (let i = 0; i < rows.length;) {
        body += await drop(rows[i].y); let j = i, multi = 0; const near = (r, c) => rows.slice(Math.max(i, r - 12), r).some(q => q.cells.length > 1 && q.cells.some(d => Math.abs(d.x - c.x) < c.h * 0.8));
        while (j < rows.length && !(pics.length && pics[0].y + pics[0].h / 2 < rows[j].y) && (rows[j].cells.length > 1 || (j > i && rows[j].cells[0].w < (right - left) * 0.6 && rows[j].y - rows[j - 1].y < rows[j].h * 2 && near(j, rows[j].cells[0])))) { if (rows[j].cells.length > 1) multi++; j++; }
        if (multi >= 2 && !rows.slice(i, j).some(r => r.rtl)) {
          const { cols, out } = tableRows(rows.slice(i, j)), ends = cols.map((x, q) => (q < cols.length - 1 ? cols[q + 1] : Math.max(right, x + 20)) - x), sum = ends.reduce((a, b) => a + b, 0), cw = ends.map(e => Math.max(300, Math.floor(room * 20 * e / sum))), edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map(e => `<w:${e} w:val="single" w:sz="4" w:color="999999"/>`).join("");
          body += `<w:tbl><w:tblPr><w:tblW w:w="${cw.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cw.map(w => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${out.map(r => `<w:tr>${r.map((cs, q) => `<w:tc><w:tcPr><w:tcW w:w="${cw[q]}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${cs.map((c, n) => wCell(c, F, k, false, n ? " " : "")).join("")}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>${para("")}`; i = j; continue;
        }
        j = i; while (j < rows.length && rows[j].cells.length > 1 && !(pics.length && pics[0].y + pics[0].h / 2 < rows[j].y)) j++;
        if (j - i >= 2) { const g = toGrid(rows.slice(i, j)), nc = g[0].length, cw = Math.floor(room * 20 / nc), edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map(e => `<w:${e} w:val="single" w:sz="4" w:color="999999"/>`).join(""); body += `<w:tbl><w:tblPr>${rows[i].rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${edge}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(nc)}</w:tblGrid>${g.map((r, y) => { const row = rows[i + y], cs = rows[i].rtl ? r.slice().reverse() : r; return `<w:tr>${cs.map(t => { const c = row.cells.find(c => t.includes(c.s)) || row.cells[0]; return `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr><w:p><w:pPr>${AR.test(t) ? "<w:bidi/>" : ""}<w:spacing w:before="20" w:after="20"/></w:pPr>${t ? wRun(t, c, F(c), k) : ""}</w:p></w:tc>`; }).join("")}</w:tr>`; }).join("")}</w:tbl>${para("")}`; i = j; continue; }
        const r = rows[i], cs = r.rtl ? r.cells.slice().reverse() : r.cells, c0 = cs[0]; let inner = cs.map((c, q) => wCell(c, F, k, false, q ? "   " : "")).join(""), prev = r; i++; const mid = r.cells.length === 1 && Math.abs(c0.x + c0.w / 2 - R.W / 2) < R.W * 0.02 && c0.x - left > (right - left) * 0.08;
        while (i < rows.length && rows[i].cells.length === 1 && prev.cells.length === 1 && !prev.solo && !rows[i].solo && rows[i].rtl === prev.rtl && Math.abs(rows[i].h - prev.h) < prev.h * 0.12 && rows[i].y - prev.y < prev.h * 1.75 && prev.cells[0].w > (right - left) * 0.72 && !/^([•▪●○·\-–]|\d+[.)])\s/.test(rows[i].cells[0].s)) { const c = rows[i].cells[0]; inner += wCell(c, F, k, false, " "); prev = rows[i++]; }
        body += para(inner, (r.rtl ? "<w:bidi/>" : "") + (mid ? '<w:jc w:val="center"/>' : "")).replace(/(<w:jc [^>]*>)(<w:spacing [^>]*>)/, "$2$1");
      }
      body += await drop(1e9); body += last ? sect(R.W * k, R.H * k, 1000) : `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${sect(R.W * k, R.H * k, 1000)}</w:pPr></w:p>`;
    }
    step(n + 1);
  }
  const Z = await lib("JSZip"), z = new Z(), head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  z.file("[Content_Types].xml", head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file("_rels/.rels", head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file("word/_rels/document.xml.rels", head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${media.map((m, i) => `<Relationship Id="rIm${i + 1}" Type="${rel}/image" Target="media/image${i + 1}.${m.ext}"/>`).join("")}</Relationships>`);
  media.forEach((m, i) => z.file(`word/media/image${i + 1}.${m.ext}`, m.bytes)); z.file("word/document.xml", head + `<w:document ${NS} mc:Ignorable=""><w:body>${body}</w:body></w:document>`.replace(' mc:Ignorable=""', ""));
  return { bytes: await z.generateAsync({ type: "uint8array", compression: "DEFLATE" }), blank: exact ? 0 : blank, scans: blank };
}
async function toXlsx(list, step) {
  const X = await lib("XLSX"), wb = X.utils.book_new(); let blank = 0;
  for (let k = 0; k < list.length; k++) { const { rows } = await readLines(list[k], k + 1, list.length); step(k + 1); if (!rows.length) blank++; const g = toGrid(rows).map(r => r.map(c => /^-?(\d{1,15}|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(c) && !/^-?0\d/.test(c) ? +c.replace(/,/g, "") : c || null)), ws = X.utils.aoa_to_sheet(g.length ? g : [[]]); if (g.length) ws["!cols"] = g[0].map((_, i) => ({ wch: Math.min(50, Math.max(8, ...g.map(r => String(r[i] ?? "").length + 1))) })); X.utils.book_append_sheet(wb, ws, `Page ${k + 1}`); }
  return { bytes: new Uint8Array(X.write(wb, { type: "array", bookType: "xlsx" })), blank };
}
async function toTxt(list, step) { let o = [], blank = 0; for (let k = 0; k < list.length; k++) { const { rows } = await readLines(list[k], k + 1, list.length); step(k + 1); if (!rows.length) blank++; o.push(rows.map(r => (r.rtl ? r.cells.slice().reverse() : r.cells).map(c => c.s).join("\t")).join("\r\n")); } return { bytes: new TextEncoder().encode("\ufeff" + o.join("\r\n\r\n")), blank }; }
