// Agregacja listy zakupów z planu.
import { skaluj, sumuj, formatujIlosc } from './jednostki.js';
import { DZIALY, ID_DZIALOW, kluczSkladnika, normalizuj } from './przepisy.js';
import { wpisyWDniach } from './planer.js';

export const DOMYSLNA_SPIZARNIA = ['sól', 'pieprz czarny', 'olej rzepakowy', 'oliwa z oliwek', 'cukier', 'mąka pszenna'];

/** Czy składnik jest w spiżarni (dopasowanie od początku słowa, np. „pieprz” → „pieprz czarny”). */
export function wSpizarni(nazwa, spizarnia) {
  const n = ' ' + normalizuj(nazwa);
  return (spizarnia || []).some((s) => {
    const w = normalizuj(s);
    return w && n.includes(' ' + w);
  });
}

/**
 * Buduje listę zakupów.
 * @param plan       plan tygodnia
 * @param dni        klucze dat do uwzględnienia
 * @param przepisy   Map id → przepis lub tablica przepisów
 * @param opcje      { spizarnia: string[] }
 * @returns { dzialy: [{ id, nazwa, ikona, pozycje }], spizarnia: pozycje[], liczba }
 *   pozycja: { klucz, nazwa, dzial, ilosci: [{ilosc, jednostka}], tekst, dania: [{ nazwa, porcje, data, slot }] }
 */
export function generujListe(plan, dni, przepisy, opcje = {}) {
  const mapa = przepisy instanceof Map ? przepisy : new Map(przepisy.map((p) => [p.id, p]));
  const spizarnia = opcje.spizarnia || [];
  const pozycje = new Map();
  for (const wpis of wpisyWDniach(plan, dni)) {
    const pr = mapa.get(wpis.przepisId);
    if (!pr) continue;
    for (const s of pr.skladniki) {
      const klucz = kluczSkladnika(s.nazwa);
      let poz = pozycje.get(klucz);
      if (!poz) {
        poz = { klucz, nazwa: s.nazwa.trim(), dzial: ID_DZIALOW.includes(s.dzial) ? s.dzial : 'inne', surowe: [], dania: [] };
        pozycje.set(klucz, poz);
      }
      poz.surowe.push({ ilosc: skaluj(s.ilosc, wpis.porcje, pr.porcjeBazowe), jednostka: s.jednostka });
      const juz = poz.dania.find((d) => d.nazwa === pr.nazwa && d.data === wpis.data && d.slot === wpis.slot);
      if (juz) juz.porcje += wpis.porcje;
      else poz.dania.push({ nazwa: pr.nazwa, porcje: wpis.porcje, data: wpis.data, slot: wpis.slot });
    }
  }
  const dzialy = DZIALY.map((d) => ({ ...d, pozycje: [] }));
  const wgId = new Map(dzialy.map((d) => [d.id, d]));
  const zSpizarni = [];
  for (const poz of pozycje.values()) {
    const ilosci = sumuj(poz.surowe);
    const gotowa = {
      klucz: poz.klucz, nazwa: poz.nazwa, dzial: poz.dzial, ilosci,
      tekst: ilosci.map((i) => formatujIlosc(i.ilosc, i.jednostka)).join(' + '),
      dania: poz.dania,
    };
    if (wSpizarni(poz.nazwa, spizarnia)) zSpizarni.push(gotowa);
    else wgId.get(poz.dzial).pozycje.push(gotowa);
  }
  const sortuj = (a, b) => a.nazwa.localeCompare(b.nazwa, 'pl');
  for (const d of dzialy) d.pozycje.sort(sortuj);
  zSpizarni.sort(sortuj);
  const niepuste = dzialy.filter((d) => d.pozycje.length);
  return { dzialy: niepuste, spizarnia: zSpizarni, liczba: niepuste.reduce((s, d) => s + d.pozycje.length, 0) };
}

/**
 * Tekst do wklejenia w SMS/Messenger. Pomija kupione pozycje.
 * opcje: { tytul, kupione: Set kluczy, reczne: [{ nazwa, kupione }], pokazSpizarnie: bool }
 */
export function listaJakoTekst(lista, opcje = {}) {
  const kupione = opcje.kupione || new Set();
  const linie = [];
  if (opcje.tytul) linie.push(`🛒 ${opcje.tytul}`, '');
  for (const d of lista.dzialy) {
    const poz = d.pozycje.filter((p) => !kupione.has(p.klucz));
    if (!poz.length) continue;
    linie.push(`${d.ikona} ${d.nazwa.toUpperCase()}`);
    for (const p of poz) linie.push(`• ${p.nazwa} – ${p.tekst}`);
    linie.push('');
  }
  const reczne = (opcje.reczne || []).filter((r) => !r.kupione);
  if (reczne.length) {
    linie.push('➕ DODANE RĘCZNIE');
    for (const r of reczne) linie.push(`• ${r.nazwa}`);
    linie.push('');
  }
  if (opcje.pokazSpizarnie && lista.spizarnia.length) {
    const sp = lista.spizarnia.filter((p) => !kupione.has(p.klucz));
    if (sp.length) {
      linie.push('🏠 SPRAWDŹ, CZY MASZ');
      for (const p of sp) linie.push(`• ${p.nazwa} – ${p.tekst}`);
      linie.push('');
    }
  }
  if (linie.length <= 2) return opcje.tytul ? `🛒 ${opcje.tytul}\n\nLista jest pusta.` : 'Lista jest pusta.';
  return linie.join('\n').trim();
}
