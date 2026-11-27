// Pinguva – Besucherzählung mit GoatCounter (ohne Cookies)
//
// HIER EINTRAGEN: Ihr GoatCounter-Code. Beispiel: Ihr Konto heisst
// https://pinguva.goatcounter.com  →  GOATCOUNTER = "pinguva"
// Leer = es wird nichts gezählt.
// Diese Datei wird auch vom Dashboard (/statistik/) gelesen.
const GOATCOUNTER = "";

(() => {
  if (!GOATCOUNTER) return;
  // Das Dashboard selbst wird nicht mitgezählt
  if (location.pathname.startsWith("/statistik")) return;
  // Lokale Vorschau nicht mitzählen
  if (location.protocol === "file:" || location.hostname === "localhost") return;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://gc.zgo.at/count.js";
  script.dataset.goatcounter = `https://${GOATCOUNTER}.goatcounter.com/count`;
  document.head.appendChild(script);
})();
