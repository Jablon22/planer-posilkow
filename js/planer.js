// Logika planu tygodnia. Funkcje są czyste: zwracają nowy plan, nie zmieniają przekazanego.
// Struktura planu: { 'RRRR-MM-DD': { 'obiad': [ { uid, przepisId, porcje } ], ... } }
import { filtruj } from './przepisy.js';

export const SLOTY = [
  { id: 'śniadanie', nazwa: 'Śniadanie', ikona: '☕' },
  { id: 'obiad', nazwa: 'Obiad', ikona: '🍲' },
  { id: 'kolacja', nazwa: 'Kolacja', ikona: '🌙' },
  { id: 'przekąska', nazwa: 'Przekąska', ikona: '🍎' },
];

export const NAZWY_DNI = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
export const SKROTY_DNI = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const MIESIACE = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

// ---------- daty (zawsze w czasie lokalnym) ----------

export function kluczDaty(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function zKlucza(k) {
  const [r, m, d] = k.split('-').map(Number);
  return new Date(r, m - 1, d);
}

export function dodajDni(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

/** Początek tygodnia zawierającego datę; pierwszyDzien: 1 = poniedziałek, 0 = niedziela. */
export function poczatekTygodnia(d, pierwszyDzien = 1) {
  const roznica = (d.getDay() - pierwszyDzien + 7) % 7;
  return dodajDni(d, -roznica);
}

/** 7 kluczy dat od początku tygodnia. */
export function dniTygodnia(start) {
  return Array.from({ length: 7 }, (_, i) => kluczDaty(dodajDni(start, i)));
}

export function opisDaty(klucz) {
  const d = zKlucza(klucz);
  return { dzien: NAZWY_DNI[d.getDay()], skrot: SKROTY_DNI[d.getDay()], data: `${d.getDate()} ${MIESIACE[d.getMonth()]}`, dzienMiesiaca: d.getDate() };
}

export function opisTygodnia(dni) {
  const a = zKlucza(dni[0]);
  const b = zKlucza(dni[dni.length - 1]);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MIESIACE[b.getMonth()]} ${b.getFullYear()}`;
  const rok = a.getFullYear() === b.getFullYear() ? '' : ` ${a.getFullYear()}`;
  return `${a.getDate()} ${MIESIACE[a.getMonth()]}${rok} – ${b.getDate()} ${MIESIACE[b.getMonth()]} ${b.getFullYear()}`;
}

// ---------- operacje na planie ----------

let licznik = 0;
export function noweUid() {
  licznik = (licznik + 1) % 1e6;
  return Date.now().toString(36) + licznik.toString(36) + Math.random().toString(36).slice(2, 6);
}

function kopia(plan) {
  const nowy = {};
  for (const [data, sloty] of Object.entries(plan || {})) {
    nowy[data] = {};
    for (const [slot, dania] of Object.entries(sloty)) nowy[data][slot] = dania.map((d) => ({ ...d }));
  }
  return nowy;
}

function sprzataj(plan, data, slot) {
  if (plan[data] && plan[data][slot] && !plan[data][slot].length) delete plan[data][slot];
  if (plan[data] && !Object.keys(plan[data]).length) delete plan[data];
  return plan;
}

export function daniaWSlocie(plan, data, slot) {
  return (plan[data] && plan[data][slot]) || [];
}

export function ograniczPorcje(n) {
  const x = Math.round(Number(n));
  if (!Number.isFinite(x)) return 1;
  return Math.min(50, Math.max(1, x));
}

export function dodajDanie(plan, data, slot, przepisId, porcje, uid = noweUid()) {
  const p = kopia(plan);
  p[data] = p[data] || {};
  p[data][slot] = p[data][slot] || [];
  p[data][slot].push({ uid, przepisId, porcje: ograniczPorcje(porcje) });
  return p;
}

export function znajdzDanie(plan, uid) {
  for (const [data, sloty] of Object.entries(plan)) {
    for (const [slot, dania] of Object.entries(sloty)) {
      const i = dania.findIndex((d) => d.uid === uid);
      if (i >= 0) return { data, slot, indeks: i, danie: dania[i] };
    }
  }
  return null;
}

export function usunDanie(plan, uid) {
  const gdzie = znajdzDanie(plan, uid);
  if (!gdzie) return plan;
  const p = kopia(plan);
  p[gdzie.data][gdzie.slot].splice(gdzie.indeks, 1);
  return sprzataj(p, gdzie.data, gdzie.slot);
}

export function ustawPorcje(plan, uid, porcje) {
  const gdzie = znajdzDanie(plan, uid);
  if (!gdzie) return plan;
  const p = kopia(plan);
  p[gdzie.data][gdzie.slot][gdzie.indeks].porcje = ograniczPorcje(porcje);
  return p;
}

export function zamienDanie(plan, uid, nowyPrzepisId) {
  const gdzie = znajdzDanie(plan, uid);
  if (!gdzie) return plan;
  const p = kopia(plan);
  p[gdzie.data][gdzie.slot][gdzie.indeks].przepisId = nowyPrzepisId;
  return p;
}

/** Przenosi danie do innego dnia/slotu (na koniec listy lub na pozycję indeks). */
export function przeniesDanie(plan, uid, data, slot, indeks) {
  const gdzie = znajdzDanie(plan, uid);
  if (!gdzie) return plan;
  let p = kopia(plan);
  const [danie] = p[gdzie.data][gdzie.slot].splice(gdzie.indeks, 1);
  p = sprzataj(p, gdzie.data, gdzie.slot);
  p[data] = p[data] || {};
  p[data][slot] = p[data][slot] || [];
  const docel = p[data][slot];
  const i = indeks == null ? docel.length : Math.max(0, Math.min(indeks, docel.length));
  docel.splice(i, 0, danie);
  return p;
}

export function wyczyscDni(plan, dni) {
  const p = kopia(plan);
  for (const d of dni) delete p[d];
  return p;
}

/** Wszystkie wpisy z podanych dni (i opcjonalnie tylko z wybranych slotów). */
export function wpisyWDniach(plan, dni, sloty = null) {
  const wynik = [];
  for (const data of dni) {
    const dzien = plan[data];
    if (!dzien) continue;
    for (const s of SLOTY) {
      if (sloty && !sloty.includes(s.id)) continue;
      for (const wpis of dzien[s.id] || []) wynik.push({ data, slot: s.id, ...wpis });
    }
  }
  return wynik;
}

/**
 * Uzupełnia puste sloty losowymi daniami.
 * - danie nie powtarza się w obrębie podanych dni (również względem już zaplanowanych),
 * - kandydat musi pasować do filtra i mieć dany typ posiłku (np. do śniadań tylko śniadaniowe),
 * - wybierana jest kuchnia najrzadziej dotąd używana w tygodniu (różnorodność).
 * Zwraca { plan, dodane, puste } – puste to liczba slotów, których nie dało się uzupełnić.
 */
export function wylosujReszte(plan, dni, sloty, przepisy, opcje = {}) {
  const { filtr = {}, porcje = 2, losuj = Math.random, noweId = noweUid } = opcje;
  const mapa = new Map(przepisy.map((p) => [p.id, p]));
  const pasujace = filtruj(przepisy, { ...filtr, posilek: undefined });
  const uzyte = new Set();
  const kuchnie = new Map();
  for (const w of wpisyWDniach(plan, dni)) {
    uzyte.add(w.przepisId);
    const pr = mapa.get(w.przepisId);
    if (pr) kuchnie.set(pr.kuchnia, (kuchnie.get(pr.kuchnia) || 0) + 1);
  }
  let p = kopia(plan);
  let dodane = 0;
  let puste = 0;
  for (const data of dni) {
    for (const slot of sloty) {
      if (daniaWSlocie(p, data, slot).length) continue;
      const kandydaci = pasujace.filter((pr) => pr.posilek.includes(slot) && !uzyte.has(pr.id));
      if (!kandydaci.length) { puste++; continue; }
      // kuchnie z dzisiejszego dnia traktujemy jak „częstsze”, żeby obiad i kolacja się różniły
      const dzis = new Set(daniaWSlocieDnia(p, data).map((id) => mapa.get(id)?.kuchnia));
      const waga = (k) => (kuchnie.get(k) || 0) + (dzis.has(k) ? 0.5 : 0);
      const min = Math.min(...kandydaci.map((k) => waga(k.kuchnia)));
      const najlepsi = kandydaci.filter((k) => waga(k.kuchnia) === min);
      const wybor = najlepsi[Math.floor(losuj() * najlepsi.length) % najlepsi.length];
      p = dodajDanie(p, data, slot, wybor.id, porcje, noweId());
      uzyte.add(wybor.id);
      kuchnie.set(wybor.kuchnia, (kuchnie.get(wybor.kuchnia) || 0) + 1);
      dodane++;
    }
  }
  return { plan: p, dodane, puste };
}

function daniaWSlocieDnia(plan, data) {
  return Object.values(plan[data] || {}).flat().map((d) => d.przepisId);
}

/** Podsumowanie: liczba posiłków (zajętych slotów), dań, łączny czas i rozkład kuchni. */
export function podsumowanie(plan, dni, przepisy) {
  const mapa = przepisy instanceof Map ? przepisy : new Map(przepisy.map((p) => [p.id, p]));
  let posilki = 0;
  let dania = 0;
  let czas = 0;
  const kuchnie = {};
  for (const data of dni) {
    for (const lista of Object.values(plan[data] || {})) {
      if (!lista.length) continue;
      posilki++;
      for (const w of lista) {
        const pr = mapa.get(w.przepisId);
        if (!pr) continue;
        dania++;
        czas += pr.czasMin;
        kuchnie[pr.kuchnia] = (kuchnie[pr.kuchnia] || 0) + 1;
      }
    }
  }
  return { posilki, dania, czas, kuchnie };
}
