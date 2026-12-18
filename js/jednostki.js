// Przeliczanie i formatowanie jednostek oraz polska odmiana liczebników.

/**
 * wymiar: 'masa' (baza g), 'objetosc' (baza ml) albo 'sztuki' (każda jednostka osobno).
 * formy: [1, 2–4, 5+, ułamek] – np. 1 puszka, 2 puszki, 5 puszek, 1,5 puszki.
 */
export const JEDNOSTKI = {
  g: { wymiar: 'masa', mnoznik: 1, skrot: true },
  kg: { wymiar: 'masa', mnoznik: 1000, skrot: true },
  ml: { wymiar: 'objetosc', mnoznik: 1, skrot: true },
  l: { wymiar: 'objetosc', mnoznik: 1000, skrot: true },
  'łyżka': { wymiar: 'objetosc', mnoznik: 15, formy: ['łyżka', 'łyżki', 'łyżek', 'łyżki'] },
  'łyżeczka': { wymiar: 'objetosc', mnoznik: 5, formy: ['łyżeczka', 'łyżeczki', 'łyżeczek', 'łyżeczki'] },
  'szt.': { wymiar: 'sztuki', formy: ['sztuka', 'sztuki', 'sztuk', 'sztuki'] },
  'ząbek': { wymiar: 'sztuki', formy: ['ząbek', 'ząbki', 'ząbków', 'ząbka'] },
  'puszka': { wymiar: 'sztuki', formy: ['puszka', 'puszki', 'puszek', 'puszki'] },
  'pęczek': { wymiar: 'sztuki', formy: ['pęczek', 'pęczki', 'pęczków', 'pęczka'] },
  'kromka': { wymiar: 'sztuki', formy: ['kromka', 'kromki', 'kromek', 'kromki'] },
  'szczypta': { wymiar: 'sztuki', formy: ['szczypta', 'szczypty', 'szczypt', 'szczypty'] },
  'opak.': { wymiar: 'sztuki', formy: ['opakowanie', 'opakowania', 'opakowań', 'opakowania'] },
};

export const LISTA_JEDNOSTEK = Object.keys(JEDNOSTKI);

/** Wybiera formę rzeczownika dla liczby: formy = [1, 2–4, 5+, ułamek]. */
export function odmiana(n, formy) {
  const [jeden, kilka, wiele, ulamek = kilka] = formy;
  if (!Number.isInteger(n)) return ulamek;
  const abs = Math.abs(n);
  if (abs === 1) return jeden;
  const d = abs % 10;
  const s = abs % 100;
  if (d >= 2 && d <= 4 && (s < 12 || s > 14)) return kilka;
  return wiele;
}

/** Liczba po polsku: przecinek dziesiętny, bez zbędnych zer, maks. 2 miejsca. */
export function liczba(n) {
  const r = Math.round(n * 100) / 100;
  return String(r).replace('.', ',');
}

/** Skalowanie ilości: ilość × (porcje / porcjeBazowe). */
export function skaluj(ilosc, porcje, porcjeBazowe) {
  if (!porcjeBazowe || porcjeBazowe <= 0) return ilosc;
  return (ilosc * porcje) / porcjeBazowe;
}

/** Zaokrągla w górę do kroku (z tolerancją na błędy zmiennoprzecinkowe). */
function wGore(x, krok) {
  return Math.ceil(x / krok - 1e-9) * krok;
}

function zaokraglij(x, krok) {
  return Math.round(x / krok) * krok;
}

/** Sensowne zaokrąglenie masy/objętości w jednostce bazowej (g lub ml). */
export function zaokraglijBaze(x) {
  if (x <= 0) return 0;
  if (x < 10) return Math.max(1, Math.round(x));
  if (x < 100) return zaokraglij(x, 5);
  if (x < 1000) return zaokraglij(x, 10);
  return zaokraglij(x, 50);
}

/** Zaokrąglenie sztuk w górę (żeby nie zabrakło): poniżej 2 do połówek, wyżej do pełnych. */
export function zaokraglijSztuki(x) {
  if (x <= 0) return 0;
  return x < 2 ? wGore(x, 0.5) : wGore(x, 1);
}

/**
 * Formatuje pojedynczą ilość z jednostką, np. (1500,'g') → "1,5 kg", (2,'szt.') → "2 sztuki".
 * Ilość null/0 → sama jednostka bez liczby nie ma sensu, więc zwracamy "do smaku".
 */
export function formatujIlosc(ilosc, jednostka) {
  const def = JEDNOSTKI[jednostka];
  if (!(ilosc > 0)) return 'do smaku';
  if (!def) return `${liczba(ilosc)} ${jednostka}`;
  if (def.wymiar === 'masa' || (def.wymiar === 'objetosc' && def.skrot)) {
    const baza = zaokraglijBaze(ilosc * def.mnoznik);
    const [mala, duza] = def.wymiar === 'masa' ? ['g', 'kg'] : ['ml', 'l'];
    if (baza >= 1000) return `${liczba(baza / 1000)} ${duza}`;
    return `${liczba(baza)} ${mala}`;
  }
  // łyżki, łyżeczki i jednostki „sztukowe”
  const n = def.wymiar === 'objetosc' ? zaokraglij(ilosc, 0.25) || 0.25 : zaokraglijSztuki(ilosc);
  return `${liczba(n)} ${odmiana(n, def.formy)}`;
}

/**
 * Sumuje listę ilości jednego składnika.
 * Masa: wszystko do g. Objętość: wszystko do ml (łyżka = 15 ml, łyżeczka = 5 ml);
 * jeśli wśród pozycji jest ml/l, wynik pokazujemy w ml/l, w przeciwnym razie w łyżkach/łyżeczkach.
 * Jednostki „sztukowe” sumujemy tylko w obrębie tej samej jednostki.
 * Zwraca tablicę { ilosc, jednostka } w stałej kolejności: masa, objętość, sztuki.
 */
export function sumuj(pozycje) {
  let masa = 0, maMase = false;
  let objetosc = 0, maObjetosc = false, maPlyn = false;
  const sztuki = new Map();
  const nieznane = new Map();
  for (const { ilosc, jednostka } of pozycje) {
    const il = Number(ilosc) || 0;
    const def = JEDNOSTKI[jednostka];
    if (!def) {
      nieznane.set(jednostka, (nieznane.get(jednostka) || 0) + il);
    } else if (def.wymiar === 'masa') {
      masa += il * def.mnoznik; maMase = true;
    } else if (def.wymiar === 'objetosc') {
      objetosc += il * def.mnoznik; maObjetosc = true;
      if (def.skrot) maPlyn = true;
    } else {
      sztuki.set(jednostka, (sztuki.get(jednostka) || 0) + il);
    }
  }
  const wynik = [];
  if (maMase) wynik.push(masa >= 1000 ? { ilosc: masa / 1000, jednostka: 'kg' } : { ilosc: masa, jednostka: 'g' });
  if (maObjetosc) {
    if (maPlyn) wynik.push(objetosc >= 1000 ? { ilosc: objetosc / 1000, jednostka: 'l' } : { ilosc: objetosc, jednostka: 'ml' });
    else if (objetosc >= 15) wynik.push({ ilosc: objetosc / 15, jednostka: 'łyżka' });
    else wynik.push({ ilosc: objetosc / 5, jednostka: 'łyżeczka' });
  }
  for (const [jednostka, ilosc] of sztuki) wynik.push({ ilosc, jednostka });
  for (const [jednostka, ilosc] of nieznane) wynik.push({ ilosc, jednostka });
  return wynik;
}

/** Sumuje i formatuje: "1,5 kg + 2 sztuki". */
export function formatujSume(pozycje) {
  return sumuj(pozycje).map((p) => formatujIlosc(p.ilosc, p.jednostka)).join(' + ');
}

/** Odmiana popularnych rzeczowników w interfejsie. */
export const FORMY = {
  porcja: ['porcja', 'porcje', 'porcji', 'porcji'],
  posilek: ['posiłek', 'posiłki', 'posiłków', 'posiłku'],
  danie: ['danie', 'dania', 'dań', 'dania'],
  minuta: ['minuta', 'minuty', 'minut', 'minuty'],
  godzina: ['godzina', 'godziny', 'godzin', 'godziny'],
  produkt: ['produkt', 'produkty', 'produktów', 'produktu'],
  przepis: ['przepis', 'przepisy', 'przepisów', 'przepisu'],
  osoba: ['osoba', 'osoby', 'osób', 'osoby'],
};

export function ileSlownie(n, klucz) {
  return `${liczba(n)} ${odmiana(n, FORMY[klucz])}`;
}

/** Czas w minutach → "1 godz. 25 min" / "40 min". */
export function formatujCzas(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const g = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${g} godz. ${r} min` : `${g} godz.`;
}
