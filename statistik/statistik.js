// Pinguva – Statistik-Dashboard
// Besucher: GoatCounter (Code aus assets/zaehler.js)
// Downloads: GitHub Releases (öffentlich, kein Login nötig)

const REPO = "Pingipro/pinguva-download";
const STANDARD_ZIELE = { besucher: 1000, downloads: 50, kunden: 10 };
const TAGE = 30;

const GC = typeof GOATCOUNTER === "string" ? GOATCOUNTER.trim() : "";
const GC_BASIS = GC ? `https://${GC}.goatcounter.com/counter/` : "";

const $ = (id) => document.getElementById(id);
const zahl = (n) => (n == null ? "–" : Math.round(n).toLocaleString("de-CH"));

// ---------- Speicher (nur dieser Browser) ----------
function lesen(key, ersatz) {
  try {
    const wert = JSON.parse(localStorage.getItem(key));
    return wert ?? ersatz;
  } catch {
    return ersatz;
  }
}
function schreiben(key, wert) {
  try {
    localStorage.setItem(key, JSON.stringify(wert));
  } catch {
    /* privater Modus: dann eben nicht speichern */
  }
}

let ziele = { ...STANDARD_ZIELE, ...lesen("pv-ziele", {}) };
let kunden = Number(lesen("pv-kunden", 0)) || 0;

// ---------- Daten holen ----------
const tagIso = (d) => d.toISOString().slice(0, 10);

async function gcZahl(pfad, start, ende) {
  if (!GC) return null;
  const url = new URL(GC_BASIS + encodeURIComponent(pfad) + ".json");
  if (start) url.searchParams.set("start", start);
  if (ende) url.searchParams.set("end", ende);
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) return 0; // noch keine Besuche auf diesem Pfad
  if (!res.ok) throw new Error(`GoatCounter antwortet mit ${res.status}`);
  const json = await res.json();
  const roh = json.count_unique ?? json.count ?? "0";
  return Number(String(roh).replace(/[^\d]/g, "")) || 0;
}

async function inGruppen(aufgaben, gleichzeitig = 5) {
  const ergebnis = [];
  for (let i = 0; i < aufgaben.length; i += gleichzeitig) {
    ergebnis.push(...(await Promise.all(aufgaben.slice(i, i + gleichzeitig).map((f) => f()))));
  }
  return ergebnis;
}

async function besucherLaden() {
  if (!GC) return null;
  const heute = new Date();
  const vor = (n) => {
    const d = new Date(heute);
    d.setDate(d.getDate() - n);
    return tagIso(d);
  };
  const [gesamt, tag, woche, monat, downloadSeite, klickSetup, klickPortable] = await Promise.all([
    gcZahl("TOTAL"),
    gcZahl("TOTAL", vor(0), vor(0)),
    gcZahl("TOTAL", vor(6), vor(0)),
    gcZahl("TOTAL", vor(29), vor(0)),
    gcZahl("/download/"),
    gcZahl("download-setup"),
    gcZahl("download-portable"),
  ]);
  const tage = [];
  for (let i = TAGE - 1; i >= 0; i--) tage.push(vor(i));
  const proTag = await inGruppen(tage.map((d) => () => gcZahl("TOTAL", d, d)));
  return {
    gesamt,
    tag,
    woche,
    monat,
    downloadSeite,
    klicks: klickSetup + klickPortable,
    verlauf: tage.map((d, i) => ({ d, n: proTag[i] })),
  };
}

async function downloadsLaden() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`);
  const releases = await res.json();
  const versionen = releases
    .filter((r) => !r.draft)
    .map((r) => {
      // Pinguva-Setup.exe / Pinguva-portable.exe = Link auf der Website (…/releases/latest/download/…)
      // Pinguva-Setup-1.4.x.exe usw. = mit Versionsnummer, holt v. a. der Auto-Updater
      let website = 0;
      let update = 0;
      for (const a of r.assets) {
        const name = a.name.toLowerCase();
        if (!name.endsWith(".exe")) continue;
        if (/\d+\.\d+/.test(name)) update += a.download_count;
        else website += a.download_count;
      }
      return { name: r.tag_name || r.name, datum: r.published_at || r.created_at, website, update };
    })
    .sort((a, b) => new Date(a.datum) - new Date(b.datum));
  const gesamt = versionen.reduce((s, v) => s + v.website, 0);
  const updates = versionen.reduce((s, v) => s + v.update, 0);
  const erste = versionen[0]?.datum ? new Date(versionen[0].datum) : null;
  return { versionen, gesamt, updates, erste };
}

// Downloads-Stand pro Tag merken (für die Verlaufskurve)
function verlaufMerken(gesamt) {
  const liste = lesen("pv-verlauf", []);
  const heute = tagIso(new Date());
  const letzter = liste[liste.length - 1];
  if (letzter && letzter.d === heute) letzter.n = gesamt;
  else liste.push({ d: heute, n: gesamt });
  schreiben("pv-verlauf", liste.slice(-365));
  return liste;
}

// ---------- Darstellung ----------
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

function prognoseText(aktuell, ziel, proTag) {
  if (aktuell >= ziel) return "Ziel erreicht!";
  if (!proTag || proTag <= 0) return "Noch zu wenig Daten für eine Prognose.";
  const tage = Math.ceil((ziel - aktuell) / proTag);
  const datum = new Date();
  datum.setDate(datum.getDate() + tage);
  const wann = datum.toLocaleDateString("de-CH", { day: "numeric", month: "long", year: "numeric" });
  const tempo = proTag >= 10 ? zahl(proTag) : proTag.toFixed(1).replace(".", ",");
  return `Bei ca. ${tempo} pro Tag erreicht um den ${wann} (in ${zahl(tage)} Tagen).`;
}

function zielKarte({ titel, aktuell, ziel, proTag, knoepfe }) {
  const karte = el("article", "ziel");
  const fertig = aktuell != null && aktuell >= ziel;
  if (fertig) karte.classList.add("erreicht");
  karte.append(el("p", "ziel-titel", titel));

  const z = el("div", "ziel-zahl", zahl(aktuell));
  z.append(el("small", null, `von ${zahl(ziel)}`));
  karte.append(z);

  const anteil = aktuell == null ? 0 : Math.min(1, aktuell / ziel);
  const balken = el("div", "balken");
  balken.setAttribute("role", "progressbar");
  balken.setAttribute("aria-valuenow", Math.round(anteil * 100));
  balken.setAttribute("aria-valuemin", "0");
  balken.setAttribute("aria-valuemax", "100");
  const fuellung = el("i");
  fuellung.style.width = "0%";
  balken.append(fuellung);
  requestAnimationFrame(() => requestAnimationFrame(() => (fuellung.style.width = `${anteil * 100}%`)));
  karte.append(balken);

  const info = el("div", "ziel-info");
  info.append(el("b", null, aktuell == null ? "noch keine Daten" : `${Math.floor(anteil * 100)} %`));
  info.append(el("span", null, fertig ? "geschafft" : aktuell == null ? "" : `noch ${zahl(ziel - aktuell)}`));
  karte.append(info);

  if (aktuell != null && proTag !== undefined) karte.append(el("p", "prognose", prognoseText(aktuell, ziel, proTag)));
  if (knoepfe) karte.append(knoepfe);
  return karte;
}

function kundenKnoepfe() {
  const box = el("div", "zaehler-knoepfe");
  const minus = el("button", null, "−");
  const plus = el("button", null, "+");
  minus.type = plus.type = "button";
  minus.setAttribute("aria-label", "Einen Kunden weniger");
  plus.setAttribute("aria-label", "Einen Kunden mehr");
  minus.onclick = () => kundenSetzen(kunden - 1);
  plus.onclick = () => kundenSetzen(kunden + 1);
  box.append(minus, plus);
  return box;
}

let letzteDaten = { besucher: null, downloads: null };

function kundenSetzen(n) {
  kunden = Math.max(0, n);
  schreiben("pv-kunden", kunden);
  zieleZeichnen();
}

function zieleZeichnen() {
  const { besucher, downloads } = letzteDaten;
  const box = $("ziele");
  box.replaceChildren();

  const besucherProTag = besucher ? besucher.monat / TAGE : 0;
  box.append(
    zielKarte({
      titel: "Besucher auf der Website",
      aktuell: besucher ? besucher.gesamt : null,
      ziel: ziele.besucher,
      proTag: besucherProTag,
    }),
  );

  let downloadsProTag = 0;
  if (downloads) {
    const verlauf = lesen("pv-verlauf", []);
    const a = verlauf.length ? verlauf[Math.max(0, verlauf.length - 31)] : null;
    const tageVerlauf = a ? (new Date() - new Date(a.d)) / 864e5 : 0;
    if (tageVerlauf >= 7) downloadsProTag = (downloads.gesamt - a.n) / tageVerlauf;
    else if (downloads.erste) downloadsProTag = downloads.gesamt / Math.max(1, (new Date() - downloads.erste) / 864e5);
  }
  box.append(
    zielKarte({
      titel: "App-Downloads über die Website",
      aktuell: downloads ? downloads.gesamt : null,
      ziel: ziele.downloads,
      proTag: downloadsProTag,
    }),
  );

  box.append(
    zielKarte({
      titel: "Erste Kunden (von Hand zählen)",
      aktuell: kunden,
      ziel: ziele.kunden,
      knoepfe: kundenKnoepfe(),
    }),
  );
}

function kachelnZeichnen() {
  const { besucher, downloads } = letzteDaten;
  const liste = [
    ["Besucher heute", besucher?.tag],
    ["Besucher 7 Tage", besucher?.woche],
    ["Besucher 30 Tage", besucher?.monat],
    ["Klicks auf «Herunterladen»", besucher?.klicks],
    ["Downloads über Website", downloads?.gesamt],
    ["Updates & andere Downloads", downloads?.updates],
  ];
  const box = $("kacheln");
  box.replaceChildren();
  for (const [name, wert] of liste) {
    const k = el("div", "kachel");
    k.append(el("div", "wert" + (wert == null ? " leer" : ""), zahl(wert)), el("div", "name", name));
    box.append(k);
  }
}

function trichterZeichnen() {
  const { besucher, downloads } = letzteDaten;
  const stufen = [
    ["Besucher Website", besucher?.gesamt],
    ["Download-Seite geöffnet", besucher?.downloadSeite],
    ["Auf «Herunterladen» geklickt", besucher?.klicks],
    ["Downloads laut GitHub", downloads?.gesamt],
  ];
  const max = Math.max(1, ...stufen.map(([, n]) => n || 0));
  const erste = stufen[0][1];
  const box = $("trichter");
  box.replaceChildren();
  for (const [name, n] of stufen) {
    const zeile = el("div", "stufe");
    const spur = el("div", "spur");
    const balken = el("i");
    balken.style.width = `${((n || 0) / max) * 100}%`;
    spur.append(balken);
    const z = el("div", "zahl", zahl(n));
    if (n != null && erste) z.append(el("span", null, `${Math.round((n / erste) * 100)} %`));
    zeile.append(el("div", null, name), spur, z);
    box.append(zeile);
  }
}

// --- SVG-Hilfen ---
const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
function schoeneObergrenze(max) {
  // Obergrenze, die sich sauber in 4 Gitterlinien teilen lässt
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const f of [1, 2, 4, 5, 8, 10]) if (f * p >= max && (f * p) % 4 === 0) return f * p;
  return 10 * p;
}
function rahmen(box, b, h, oben) {
  const L = 36;
  const R = 8;
  const T = 18;
  const B = 26;
  const s = svg("svg", { viewBox: `0 0 ${b} ${h}`, role: "img" });
  for (let i = 0; i <= 4; i++) {
    const y = T + ((h - T - B) * i) / 4;
    s.append(svg("line", { x1: L, x2: b - R, y1: y, y2: y, class: "gitter" }));
    s.append(svg("text", { x: L - 6, y: y + 4, "text-anchor": "end", class: "achse" }, zahl((oben * (4 - i)) / 4)));
  }
  box.replaceChildren(s);
  return { s, L, R, T, B, innenB: b - L - R, innenH: h - T - B };
}

function tageZeichnen() {
  const box = $("diaTage");
  const daten = letzteDaten.besucher?.verlauf;
  if (!daten) {
    box.replaceChildren(el("p", "leer", GC ? "Keine Daten." : "Erscheint, sobald GoatCounter eingerichtet ist."));
    return;
  }
  const b = 760;
  const h = 220;
  const oben = schoeneObergrenze(Math.max(...daten.map((d) => d.n)));
  const { s, L, T, innenB, innenH } = rahmen(box, b, h, oben);
  s.setAttribute("aria-label", "Besucher pro Tag in den letzten 30 Tagen");
  const schritt = innenB / daten.length;
  daten.forEach((d, i) => {
    const hoehe = (d.n / oben) * innenH;
    const r = svg("rect", {
      x: L + i * schritt + 2,
      y: T + innenH - hoehe,
      width: Math.max(1, schritt - 4),
      height: Math.max(0, hoehe),
      rx: 3,
      class: "s1",
    });
    const tag = new Date(d.d + "T12:00:00");
    r.append(svg("title", {}, `${tag.toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "short" })}: ${zahl(d.n)} Besucher`));
    s.append(r);
    if (i % 5 === 4 || i === daten.length - 1) {
      s.append(
        svg("text", { x: L + i * schritt + schritt / 2, y: h - 6, "text-anchor": "middle", class: "achse" },
          tag.toLocaleDateString("de-CH", { day: "numeric", month: "numeric" })),
      );
    }
  });
}

function versionenZeichnen() {
  const box = $("diaVersionen");
  const daten = letzteDaten.downloads?.versionen.slice(-15);
  if (!daten || !daten.length) {
    box.replaceChildren(el("p", "leer", "Noch keine Releases gefunden."));
    return;
  }
  const b = 760;
  const h = 240;
  const oben = schoeneObergrenze(Math.max(...daten.map((v) => v.website + v.update)));
  const { s, L, T, innenB, innenH } = rahmen(box, b, h, oben);
  s.setAttribute("aria-label", "Downloads pro Version");
  const schritt = innenB / daten.length;
  const breite = Math.min(48, schritt * 0.6);
  daten.forEach((v, i) => {
    const x = L + i * schritt + (schritt - breite) / 2;
    const hSetup = (v.website / oben) * innenH;
    const hPort = (v.update / oben) * innenH;
    const tip = `${v.name}: ${zahl(v.website)} über Website, ${zahl(v.update)} Updates & andere`;
    const r1 = svg("rect", { x, y: T + innenH - hSetup, width: breite, height: hSetup, class: "s1" });
    const r2 = svg("rect", { x, y: T + innenH - hSetup - hPort - (hPort ? 2 : 0), width: breite, height: hPort, class: "s2" });
    r1.append(svg("title", {}, tip));
    r2.append(svg("title", {}, tip));
    s.append(r1, r2);
    s.append(svg("text", { x: x + breite / 2, y: T + innenH - hSetup - hPort - 8, "text-anchor": "middle", class: "wertlabel" }, zahl(v.website + v.update)));
    s.append(svg("text", { x: x + breite / 2, y: h - 6, "text-anchor": "middle", class: "achse" }, v.name.replace(/^v/, "")));
  });
}

function verlaufZeichnen() {
  const box = $("diaVerlauf");
  const daten = lesen("pv-verlauf", []);
  if (daten.length < 2) {
    box.replaceChildren(el("p", "leer", "Die Kurve erscheint ab dem zweiten Tag, an dem Sie das Dashboard öffnen."));
    return;
  }
  const b = 760;
  const h = 220;
  const oben = schoeneObergrenze(Math.max(...daten.map((d) => d.n)));
  const { s, L, T, innenB, innenH } = rahmen(box, b, h, oben);
  s.setAttribute("aria-label", "Downloads gesamt über die Zeit");
  const t0 = new Date(daten[0].d).getTime();
  const spanne = Math.max(1, new Date(daten[daten.length - 1].d).getTime() - t0);
  const punkte = daten.map((d) => [L + ((new Date(d.d).getTime() - t0) / spanne) * innenB, T + innenH - (d.n / oben) * innenH]);
  s.append(svg("polyline", { points: punkte.map((p) => p.join(",")).join(" "), class: "linie" }));
  punkte.forEach(([x, y], i) => {
    const c = svg("circle", { cx: x, cy: y, r: 3.5, class: "punkt-l" });
    c.append(svg("title", {}, `${new Date(daten[i].d).toLocaleDateString("de-CH")}: ${zahl(daten[i].n)} Downloads`));
    s.append(c);
  });
  for (const i of [0, daten.length - 1]) {
    s.append(
      svg("text", { x: punkte[i][0], y: h - 6, "text-anchor": i ? "end" : "start", class: "achse" },
        new Date(daten[i].d).toLocaleDateString("de-CH")),
    );
  }
}

function allesZeichnen() {
  zieleZeichnen();
  kachelnZeichnen();
  trichterZeichnen();
  tageZeichnen();
  versionenZeichnen();
  verlaufZeichnen();
}

// ---------- Ziele bearbeiten ----------
const form = $("zielForm");
$("zieleBearbeiten").onclick = () => {
  form.hidden = !form.hidden;
  for (const k of Object.keys(STANDARD_ZIELE)) form.elements[k].value = ziele[k];
  if (!form.hidden) form.elements.besucher.focus();
};
form.onsubmit = (e) => {
  e.preventDefault();
  for (const k of Object.keys(STANDARD_ZIELE)) {
    const n = Math.round(Number(form.elements[k].value));
    if (n > 0) ziele[k] = n;
  }
  schreiben("pv-ziele", ziele);
  form.hidden = true;
  zieleZeichnen();
};

// ---------- Start ----------
async function laden() {
  const knopf = $("neuLaden");
  knopf.disabled = true;
  $("stand").textContent = "Lade Zahlen …";
  $("setupHinweis").hidden = Boolean(GC);

  const [b, d] = await Promise.allSettled([besucherLaden(), downloadsLaden()]);
  const fehler = [];
  letzteDaten.besucher = b.status === "fulfilled" ? b.value : null;
  if (b.status === "rejected") fehler.push(`Besucher: ${b.reason.message}. Ist in GoatCounter «Allow adding visitor counts» eingeschaltet?`);
  letzteDaten.downloads = d.status === "fulfilled" ? d.value : null;
  if (d.status === "rejected") fehler.push(`Downloads: ${d.reason.message}`);
  if (letzteDaten.downloads) verlaufMerken(letzteDaten.downloads.gesamt);

  allesZeichnen();
  const zeit = new Date().toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });
  $("stand").textContent = `Stand: ${zeit}`;
  for (const f of fehler) $("stand").append(el("span", "fehler", ` · ${f}`));
  knopf.disabled = false;
}

$("neuLaden").onclick = laden;
allesZeichnen();
laden();
