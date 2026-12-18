import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generujListe, listaJakoTekst, wSpizarni } from '../js/zakupy.js';
import { dodajDanie } from '../js/planer.js';
import { ID_DZIALOW } from '../js/przepisy.js';

const przepis = (id, porcjeBazowe, skladniki) => ({
  id, nazwa: id.toUpperCase(), kuchnia: 'polska', posilek: ['obiad'], porcjeBazowe, czasMin: 30, trudnosc: 'łatwe',
  tagi: [], dieta: { wege: true, weganskie: true, bezglutenowe: true, bezlaktozy: true }, skladniki, kroki: ['x'],
});

const A = przepis('a', 4, [
  { nazwa: 'cebula', ilosc: 2, jednostka: 'szt.', dzial: 'warzywa-i-owoce' },
  { nazwa: 'mąka pszenna', ilosc: 500, jednostka: 'g', dzial: 'makarony-i-kasze' },
  { nazwa: 'mleko', ilosc: 500, jednostka: 'ml', dzial: 'nabial-i-jajka' },
  { nazwa: 'sól', ilosc: 1, jednostka: 'łyżeczka', dzial: 'przyprawy-i-sosy' },
]);
const B = przepis('b', 2, [
  { nazwa: 'Cebula', ilosc: 1, jednostka: 'szt.', dzial: 'warzywa-i-owoce' },
  { nazwa: 'mąka pszenna', ilosc: 1, jednostka: 'kg', dzial: 'makarony-i-kasze' },
  { nazwa: 'mleko', ilosc: 0.5, jednostka: 'l', dzial: 'nabial-i-jajka' },
  { nazwa: 'mleko', ilosc: 2, jednostka: 'łyżka', dzial: 'nabial-i-jajka' },
  { nazwa: 'czosnek', ilosc: 2, jednostka: 'ząbek', dzial: 'warzywa-i-owoce' },
  { nazwa: 'pomidory krojone w puszce', ilosc: 1, jednostka: 'puszka', dzial: 'konserwy-i-sloiki' },
  { nazwa: 'łosoś filet', ilosc: 300, jednostka: 'g', dzial: 'ryby-i-owoce-morza' },
]);
const MAPA = new Map([[A.id, A], [B.id, B]]);
const DNI = ['2026-12-14', '2026-12-15', '2026-12-16'];

function plan() {
  let p = {};
  p = dodajDanie(p, DNI[0], 'obiad', 'a', 4, 'u1');
  p = dodajDanie(p, DNI[1], 'obiad', 'b', 4, 'u2'); // 2× przepis bazowy
  p = dodajDanie(p, DNI[2], 'kolacja', 'a', 2, 'u3'); // 0,5× przepis bazowy
  return p;
}

function znajdz(lista, nazwa) {
  for (const d of [...lista.dzialy, { pozycje: lista.spizarnia }]) {
    const p = d.pozycje.find((x) => x.nazwa.toLowerCase() === nazwa);
    if (p) return p;
  }
  return null;
}

test('skaluje ilości według porcji i sumuje ten sam składnik z różnych dań', () => {
  const lista = generujListe(plan(), DNI, MAPA);
  // cebula: 2 + 1×2 + 2×0,5 = 5 szt.
  assert.equal(znajdz(lista, 'cebula').tekst, '5 sztuk');
  // mąka: 500 g + 1 kg×2 + 250 g = 2750 g → 2,75 kg
  assert.equal(znajdz(lista, 'mąka pszenna').tekst, '2,75 kg');
  // mleko: 500 ml + 0,5 l×2 + 2 łyżki×2 (60 ml) + 250 ml = 1810 ml → 1,8 l
  assert.equal(znajdz(lista, 'mleko').tekst, '1,8 l');
  assert.equal(znajdz(lista, 'czosnek').tekst, '4 ząbki');
  assert.equal(znajdz(lista, 'pomidory krojone w puszce').tekst, '2 puszki');
});

test('wielkość liter w nazwie nie rozbija agregacji', () => {
  const lista = generujListe(plan(), DNI, MAPA);
  const cebule = lista.dzialy.flatMap((d) => d.pozycje).filter((p) => p.klucz === 'cebula');
  assert.equal(cebule.length, 1);
});

test('grupuje według działów w kolejności sklepu', () => {
  const lista = generujListe(plan(), DNI, MAPA);
  const kolejnosc = lista.dzialy.map((d) => d.id);
  const oczekiwana = [...kolejnosc].sort((a, b) => ID_DZIALOW.indexOf(a) - ID_DZIALOW.indexOf(b));
  assert.deepEqual(kolejnosc, oczekiwana);
  assert.equal(kolejnosc[0], 'warzywa-i-owoce');
  assert.ok(kolejnosc.indexOf('nabial-i-jajka') < kolejnosc.indexOf('ryby-i-owoce-morza'));
});

test('zapamiętuje, do których dań potrzebny jest produkt', () => {
  const lista = generujListe(plan(), DNI, MAPA);
  const cebula = znajdz(lista, 'cebula');
  assert.deepEqual(cebula.dania.map((d) => d.nazwa), ['A', 'B', 'A']);
  assert.equal(cebula.dania[1].porcje, 4);
});

test('zakres dni ogranicza listę', () => {
  const lista = generujListe(plan(), [DNI[0]], MAPA);
  assert.equal(znajdz(lista, 'cebula').tekst, '2 sztuki');
  assert.equal(znajdz(lista, 'czosnek'), null);
});

test('produkty ze spiżarni trafiają do osobnej sekcji', () => {
  const lista = generujListe(plan(), DNI, MAPA, { spizarnia: ['sól', 'mąka'] });
  assert.deepEqual(lista.spizarnia.map((p) => p.nazwa).sort(), ['mąka pszenna', 'sól']);
  assert.ok(!lista.dzialy.some((d) => d.pozycje.some((p) => p.nazwa === 'sól')));
  assert.ok(wSpizarni('pieprz czarny', ['pieprz']));
  assert.ok(!wSpizarni('seler korzeń', ['ser']), 'dopasowanie od początku słowa');
});

test('nieznany przepis w planie jest pomijany', () => {
  const p = dodajDanie({}, DNI[0], 'obiad', 'nie-ma-takiego', 2);
  const lista = generujListe(p, DNI, MAPA);
  assert.equal(lista.liczba, 0);
});

test('tekst do skopiowania zawiera działy i pomija kupione', () => {
  const lista = generujListe(plan(), DNI, MAPA, { spizarnia: ['sól'] });
  const tekst = listaJakoTekst(lista, {
    tytul: 'Lista zakupów', kupione: new Set(['czosnek']), reczne: [{ nazwa: 'papier toaletowy', kupione: false }], pokazSpizarnie: true,
  });
  assert.match(tekst, /WARZYWA I OWOCE/);
  assert.match(tekst, /• cebula – 5 sztuk/);
  assert.doesNotMatch(tekst, /czosnek/);
  assert.match(tekst, /papier toaletowy/);
  assert.match(tekst, /SPRAWDŹ, CZY MASZ\n• sól/);
});
