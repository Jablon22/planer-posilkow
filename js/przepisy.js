// Baza przepisów: ładowanie, filtrowanie, walidacja i własne przepisy.
import { JEDNOSTKI } from './jednostki.js';

export const DZIALY = [
  { id: 'warzywa-i-owoce', nazwa: 'Warzywa i owoce', ikona: '🥕' },
  { id: 'pieczywo', nazwa: 'Pieczywo', ikona: '🍞' },
  { id: 'nabial-i-jajka', nazwa: 'Nabiał i jajka', ikona: '🥚' },
  { id: 'mieso', nazwa: 'Mięso', ikona: '🥩' },
  { id: 'ryby-i-owoce-morza', nazwa: 'Ryby i owoce morza', ikona: '🐟' },
  { id: 'makarony-i-kasze', nazwa: 'Makarony, ryż i kasze', ikona: '🍝' },
  { id: 'konserwy-i-sloiki', nazwa: 'Konserwy i słoiki', ikona: '🥫' },
  { id: 'przyprawy-i-sosy', nazwa: 'Przyprawy i sosy', ikona: '🧂' },
  { id: 'oleje-i-ocet', nazwa: 'Oleje i ocet', ikona: '🫒' },
  { id: 'mrozonki', nazwa: 'Mrożonki', ikona: '🧊' },
  { id: 'miedzynarodowe', nazwa: 'Produkty azjatyckie/międzynarodowe', ikona: '🥢' },
  { id: 'napoje', nazwa: 'Napoje', ikona: '🍷' },
  { id: 'inne', nazwa: 'Inne', ikona: '🛒' },
];
export const ID_DZIALOW = DZIALY.map((d) => d.id);

export const POSILKI = ['śniadanie', 'obiad', 'kolacja', 'przekąska'];
export const TRUDNOSCI = ['łatwe', 'średnie', 'trudne'];
export const KUCHNIE = [
  'polska', 'włoska', 'chińska', 'japońska', 'tajska', 'koreańska', 'indyjska',
  'meksykańska', 'śródziemnomorska', 'bliskowschodnia', 'francuska', 'amerykańska',
];
export const DIETY = [
  { id: 'wege', nazwa: 'Wegetariańskie', krotko: 'wege', ikona: '🌱' },
  { id: 'weganskie', nazwa: 'Wegańskie', krotko: 'wegańskie', ikona: '🌿' },
  { id: 'bezglutenowe', nazwa: 'Bezglutenowe', krotko: 'bez glutenu', ikona: '🌾' },
  { id: 'bezlaktozy', nazwa: 'Bez laktozy', krotko: 'bez laktozy', ikona: '🥛' },
];

/** Normalizacja do wyszukiwania: małe litery, bez polskich znaków i akcentów. */
export function normalizuj(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Klucz składnika do agregacji (ta sama nazwa niezależnie od wielkości liter i spacji). */
export function kluczSkladnika(nazwa) {
  return String(nazwa || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export async function ladujPrzepisy(url = 'data/przepisy.json') {
  const odp = await fetch(url);
  if (!odp.ok) throw new Error(`Nie udało się wczytać przepisów (${odp.status})`);
  return odp.json();
}

/**
 * Filtruje przepisy.
 * filtr: { tekst, kuchnie[], posilek, dieta{wege,weganskie,bezglutenowe,bezlaktozy}, maxCzas,
 *          trudnosc, wykluczone[], ulubione(Set|array), tylkoUlubione, tylkoWlasne }
 */
export function filtruj(przepisy, filtr = {}) {
  const tekst = normalizuj(filtr.tekst);
  const kuchnie = filtr.kuchnie && filtr.kuchnie.length ? new Set(filtr.kuchnie) : null;
  const wykluczone = (filtr.wykluczone || []).map(normalizuj).filter(Boolean);
  const ulubione = filtr.ulubione instanceof Set ? filtr.ulubione : new Set(filtr.ulubione || []);
  return przepisy.filter((p) => {
    if (kuchnie && !kuchnie.has(p.kuchnia)) return false;
    if (filtr.posilek && !(p.posilek || []).includes(filtr.posilek)) return false;
    if (filtr.dieta) {
      for (const [k, v] of Object.entries(filtr.dieta)) {
        if (v && !(p.dieta && p.dieta[k])) return false;
      }
    }
    if (filtr.maxCzas && p.czasMin > filtr.maxCzas) return false;
    if (filtr.trudnosc && p.trudnosc !== filtr.trudnosc) return false;
    if (filtr.tylkoUlubione && !ulubione.has(p.id)) return false;
    if (filtr.tylkoWlasne && !p.wlasny) return false;
    if (wykluczone.length) {
      const nazwy = p.skladniki.map((s) => normalizuj(s.nazwa));
      // dopasowanie od początku słowa: „cebula” wyklucza też „czerwona cebula”, ale „ser” nie wyklucza „seler”
      if (wykluczone.some((w) => nazwy.some((n) => (' ' + n).includes(' ' + w)))) return false;
    }
    if (tekst) {
      const wNazwie = normalizuj(p.nazwa).includes(tekst) || normalizuj(p.kuchnia).includes(tekst);
      const wSkladnikach = p.skladniki.some((s) => normalizuj(s.nazwa).includes(tekst));
      const wTagach = (p.tagi || []).some((t) => normalizuj(t).includes(tekst));
      if (!wNazwie && !wSkladnikach && !wTagach) return false;
    }
    return true;
  });
}

/** Wszystkie znane składniki: Map nazwa → dział (pierwsze wystąpienie). */
export function katalogSkladnikow(przepisy) {
  const m = new Map();
  for (const p of przepisy) for (const s of p.skladniki) if (!m.has(s.nazwa)) m.set(s.nazwa, s.dzial);
  return new Map([...m].sort((a, b) => a[0].localeCompare(b[0], 'pl')));
}

/** Walidacja przepisu. Zwraca listę błędów (pusta = poprawny). */
export function walidujPrzepis(p) {
  const b = [];
  if (!p || typeof p !== 'object') return ['Przepis nie jest obiektem'];
  if (!p.id || typeof p.id !== 'string' || !/^[a-z0-9-]+$/.test(p.id)) b.push('id: wymagany, tylko a-z, 0-9 i myślniki');
  if (!p.nazwa || typeof p.nazwa !== 'string') b.push('nazwa: wymagana');
  if (!p.kuchnia || typeof p.kuchnia !== 'string') b.push('kuchnia: wymagana');
  if (!Array.isArray(p.posilek) || !p.posilek.length || p.posilek.some((x) => !POSILKI.includes(x))) b.push('posilek: niepusta lista z ' + POSILKI.join(', '));
  if (!Number.isInteger(p.porcjeBazowe) || p.porcjeBazowe < 1) b.push('porcjeBazowe: liczba całkowita ≥ 1');
  if (!(typeof p.czasMin === 'number' && p.czasMin > 0)) b.push('czasMin: liczba > 0');
  if (!TRUDNOSCI.includes(p.trudnosc)) b.push('trudnosc: ' + TRUDNOSCI.join(' / '));
  if (!Array.isArray(p.tagi)) b.push('tagi: lista');
  if (!p.dieta || typeof p.dieta !== 'object') b.push('dieta: obiekt');
  else for (const d of DIETY) if (typeof p.dieta[d.id] !== 'boolean') b.push(`dieta.${d.id}: true/false`);
  if (!Array.isArray(p.skladniki) || !p.skladniki.length) b.push('skladniki: niepusta lista');
  else p.skladniki.forEach((s, i) => {
    if (!s.nazwa || typeof s.nazwa !== 'string') b.push(`skladniki[${i}].nazwa: wymagana`);
    if (!(typeof s.ilosc === 'number' && s.ilosc > 0)) b.push(`skladniki[${i}].ilosc: liczba > 0`);
    if (!JEDNOSTKI[s.jednostka]) b.push(`skladniki[${i}].jednostka: nieznana „${s.jednostka}”`);
    if (!ID_DZIALOW.includes(s.dzial)) b.push(`skladniki[${i}].dzial: nieznany „${s.dzial}”`);
  });
  if (!Array.isArray(p.kroki) || !p.kroki.length || p.kroki.some((k) => typeof k !== 'string' || !k.trim())) b.push('kroki: niepusta lista tekstów');
  return b;
}

export function slug(tekst) {
  return normalizuj(tekst).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'przepis';
}

export function nowyIdWlasny(nazwa, istniejace = new Set()) {
  const baza = 'moj-' + slug(nazwa);
  let id = baza;
  let i = 2;
  while (istniejace.has(id)) id = `${baza}-${i++}`;
  return id;
}

/** Łączy bazę z własnymi przepisami (własne oznaczone flagą wlasny). */
export function polaczPrzepisy(baza, wlasne) {
  return [...baza, ...(wlasne || []).map((p) => ({ ...p, wlasny: true }))];
}
