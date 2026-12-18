// Start aplikacji, routing widoków, zapis stanu i renderowanie interfejsu.
import {
  formatujIlosc, skaluj, ileSlownie, formatujCzas, odmiana, FORMY, LISTA_JEDNOSTEK, JEDNOSTKI,
} from './jednostki.js';
import {
  DZIALY, DIETY, KUCHNIE, POSILKI, TRUDNOSCI, ladujPrzepisy, filtruj, katalogSkladnikow,
  walidujPrzepis, nowyIdWlasny, polaczPrzepisy, normalizuj,
} from './przepisy.js';
import {
  SLOTY, poczatekTygodnia, dniTygodnia, opisDaty, opisTygodnia, kluczDaty, dodajDni,
  dodajDanie, usunDanie, ustawPorcje, zamienDanie, przeniesDanie, wyczyscDni, wylosujReszte,
  podsumowanie, znajdzDanie, ograniczPorcje, zKlucza,
} from './planer.js';
import { generujListe, listaJakoTekst, DOMYSLNA_SPIZARNIA } from './zakupy.js';

// ===================== stan i zapis =====================

const KLUCZ = 'planer-posilkow:v1';

function domyslnyStan() {
  return {
    wersja: 1,
    plan: {},
    ustawienia: {
      osoby: 2,
      sloty: { 'śniadanie': true, obiad: true, kolacja: true, 'przekąska': false },
      pierwszyDzien: 1,
      wykluczone: [],
      dieta: { wege: false, weganskie: false, bezglutenowe: false, bezlaktozy: false },
      spizarnia: [...DOMYSLNA_SPIZARNIA],
      spizarniaTryb: 'osobno',
    },
    ulubione: [],
    wlasne: [],
    kupione: {},
    reczne: [],
  };
}

/** Łączy wczytany obiekt z domyślnym stanem – brakujące pola dostają wartości domyślne. */
function scalStan(wczytany) {
  const d = domyslnyStan();
  if (!wczytany || typeof wczytany !== 'object') return d;
  const u = wczytany.ustawienia && typeof wczytany.ustawienia === 'object' ? wczytany.ustawienia : {};
  return {
    wersja: 1,
    plan: wczytany.plan && typeof wczytany.plan === 'object' ? wczytany.plan : {},
    ustawienia: {
      ...d.ustawienia,
      ...u,
      sloty: { ...d.ustawienia.sloty, ...(u.sloty || {}) },
      dieta: { ...d.ustawienia.dieta, ...(u.dieta || {}) },
      osoby: ograniczPorcje(u.osoby ?? d.ustawienia.osoby),
      pierwszyDzien: u.pierwszyDzien === 0 ? 0 : 1,
      wykluczone: Array.isArray(u.wykluczone) ? u.wykluczone : [],
      spizarnia: Array.isArray(u.spizarnia) ? u.spizarnia : d.ustawienia.spizarnia,
      spizarniaTryb: u.spizarniaTryb === 'ukryj' ? 'ukryj' : 'osobno',
    },
    ulubione: Array.isArray(wczytany.ulubione) ? wczytany.ulubione : [],
    wlasne: Array.isArray(wczytany.wlasne) ? wczytany.wlasne.filter((p) => !walidujPrzepis(p).length) : [],
    kupione: wczytany.kupione && typeof wczytany.kupione === 'object' ? wczytany.kupione : {},
    reczne: Array.isArray(wczytany.reczne) ? wczytany.reczne : [],
  };
}

const magazyn = {
  dostepny: true,
  ostrzezono: false,
  czytaj() {
    try {
      const t = window.localStorage.getItem(KLUCZ);
      return t ? JSON.parse(t) : null;
    } catch (e) {
      this.dostepny = false;
      return null;
    }
  },
  zapisz(s) {
    try {
      window.localStorage.setItem(KLUCZ, JSON.stringify(s));
      this.dostepny = true;
    } catch (e) {
      this.dostepny = false;
      if (!this.ostrzezono) {
        this.ostrzezono = true;
        toast('Nie mogę zapisać danych w przeglądarce – zmiany znikną po zamknięciu strony. Zrób eksport w Ustawieniach.');
      }
    }
  },
  wyczysc() {
    try { window.localStorage.removeItem(KLUCZ); } catch (e) { /* brak dostępu */ }
  },
};

let stan = scalStan(magazyn.czytaj());
let baza = [];
let przepisy = [];
let mapa = new Map();
let katalog = new Map();

const ui = {
  widok: 'plan',
  tydzien: poczatekTygodnia(new Date(), stan.ustawienia.pierwszyDzien),
  filtr: null,
  zakres: { od: 0, do: 6 },
  zwiniete: new Set(),
  rozwiniete: new Set(),
};

function odswiezPrzepisy() {
  przepisy = polaczPrzepisy(baza, stan.wlasne);
  mapa = new Map(przepisy.map((p) => [p.id, p]));
  katalog = katalogSkladnikow(przepisy);
}

function zapisz() {
  magazyn.zapisz(stan);
}

/** Wykonuje zmianę stanu, zapisuje i odświeża; opcjonalnie pokazuje toast z „Cofnij”. */
function zmien(fn, komunikat, opcje = {}) {
  const przed = structuredClone(stan);
  fn();
  if (opcje.przepisy) odswiezPrzepisy();
  zapisz();
  render();
  if (komunikat) {
    toast(komunikat, opcje.cofnij === false ? {} : {
      akcja: 'Cofnij',
      naAkcje: () => {
        stan = przed;
        odswiezPrzepisy();
        zapisz();
        render();
        toast('Cofnięto.');
      },
    });
  }
}

// ===================== narzędzia =====================

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ODCIENIE = {
  polska: 0, bliskowschodnia: 22, indyjska: 40, 'meksykańska': 75, tajska: 110, 'włoska': 145,
  'śródziemnomorska': 185, 'amerykańska': 210, francuska: 240, 'koreańska': 270, 'japońska': 310, 'chińska': 340,
};
function odcien(kuchnia) {
  if (kuchnia in ODCIENIE) return ODCIENIE[kuchnia];
  let h = 0;
  for (const c of String(kuchnia)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function dniBiezace() {
  return dniTygodnia(ui.tydzien);
}

function aktywneSloty() {
  return SLOTY.filter((s) => stan.ustawienia.sloty[s.id]);
}

function wszystkieKuchnie() {
  const zestaw = new Set(KUCHNIE);
  for (const p of przepisy) zestaw.add(p.kuchnia);
  return [...zestaw];
}

function nowyFiltr() {
  return {
    tekst: '',
    kuchnie: [],
    posilek: '',
    dieta: { ...stan.ustawienia.dieta },
    maxCzas: 0,
    trudnosc: '',
    bezNielubianych: stan.ustawienia.wykluczone.length > 0,
    zakladka: 'wszystkie',
  };
}

function doFiltra(f, bez = {}) {
  return {
    tekst: bez.tekst ? '' : f.tekst,
    kuchnie: f.kuchnie,
    posilek: f.posilek || undefined,
    dieta: f.dieta,
    maxCzas: f.maxCzas || undefined,
    trudnosc: f.trudnosc || undefined,
    wykluczone: f.bezNielubianych ? stan.ustawienia.wykluczone : [],
    ulubione: new Set(stan.ulubione),
    tylkoUlubione: !bez.zakladka && f.zakladka === 'ulubione',
    tylkoWlasne: !bez.zakladka && f.zakladka === 'moje',
  };
}

function ileFiltrow(f) {
  return f.kuchnie.length + (f.posilek ? 1 : 0) + Object.values(f.dieta).filter(Boolean).length
    + (f.maxCzas ? 1 : 0) + (f.trudnosc ? 1 : 0) + (f.bezNielubianych && stan.ustawienia.wykluczone.length ? 1 : 0);
}

function kluczTygodnia() {
  return kluczDaty(ui.tydzien);
}

function kupioneTygodnia() {
  return new Set(stan.kupione[kluczTygodnia()] || []);
}

const IKONY_DIET = { wege: '🌱', weganskie: '🌿', bezglutenowe: '🌾', bezlaktozy: '🥛' };

function htmlDiet(p, krotko = true) {
  const diety = DIETY.filter((d) => p.dieta && p.dieta[d.id]);
  const iWege = diety.findIndex((d) => d.id === 'wege');
  if (p.dieta?.weganskie && iWege >= 0) diety.splice(iWege, 1);
  if (!diety.length) return '';
  return `<ul class="diety" aria-label="Diety">${diety.map((d) =>
    `<li title="${esc(d.nazwa)}"><span aria-hidden="true">${d.ikona}</span>${krotko ? `<span class="sr-only">${esc(d.nazwa)}</span>` : ` ${esc(d.krotko)}`}</li>`).join('')}</ul>`;
}

function tagKuchni(kuchnia) {
  return `<span class="kuchnia" style="--h:${odcien(kuchnia)}">${esc(kuchnia)}</span>`;
}

// ===================== toasty =====================

function toast(tekst, opcje = {}) {
  const pojemnik = $('#toasty');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(tekst)}</span>`;
  let timer;
  const zamknij = () => {
    clearTimeout(timer);
    el.classList.add('znika');
    setTimeout(() => el.remove(), 200);
  };
  if (opcje.akcja) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-akcja';
    b.textContent = opcje.akcja;
    b.addEventListener('click', () => { zamknij(); opcje.naAkcje(); });
    el.append(b);
  }
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'toast-zamknij';
  x.setAttribute('aria-label', 'Zamknij powiadomienie');
  x.textContent = '×';
  x.addEventListener('click', zamknij);
  el.append(x);
  pojemnik.append(el);
  while (pojemnik.children.length > 3) pojemnik.firstElementChild.remove();
  const czas = opcje.czas ?? (opcje.akcja ? 7000 : 3500);
  timer = setTimeout(zamknij, czas);
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('focusin', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { timer = setTimeout(zamknij, 2500); });
}

// ===================== okno dialogowe =====================

const dialog = $('#dialog');
let dialogOtwieracz = null;
let dialogPrzyZamknieciu = null;

function otworzDialog({ tytul, tresc, klasa = '', poOtwarciu, przyZamknieciu }) {
  if (!dialog.open) dialogOtwieracz = document.activeElement;
  dialog.className = `dialog ${klasa}`;
  dialog.innerHTML = `
    <div class="dialog-ramka">
      <header class="dialog-naglowek">
        <h2 id="dialog-tytul">${tytul}</h2>
        <button type="button" class="ikona-przycisk" data-akcja="zamknij-dialog" aria-label="Zamknij">×</button>
      </header>
      <div class="dialog-tresc">${tresc}</div>
    </div>`;
  dialogPrzyZamknieciu = przyZamknieciu || null;
  if (!dialog.open) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  if (poOtwarciu) poOtwarciu(dialog);
  const pierwszy = $('[autofocus]', dialog) || $('.dialog-tresc input, .dialog-tresc button, .dialog-tresc select', dialog);
  if (pierwszy) pierwszy.focus();
}

// Sprzątanie po zamknięciu wykonujemy synchronicznie. Zdarzenie „close” przychodzi asynchronicznie
// i mogłoby wyczyścić okno otwarte tuż po zamknięciu poprzedniego.
function sprzatnijDialog() {
  const fn = dialogPrzyZamknieciu;
  dialogPrzyZamknieciu = null;
  dialog.innerHTML = '';
  const otwieracz = dialogOtwieracz;
  dialogOtwieracz = null;
  if (fn) fn();
  if (dialog.open) return; // przyZamknieciu mogło otworzyć kolejne okno
  if (otwieracz && document.contains(otwieracz)) otwieracz.focus();
  else $('#glowna')?.focus();
}

function zamknijDialog() {
  if (!dialog.open) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
  sprzatnijDialog();
}

// zamknięcie klawiszem Esc (przeglądarka zamyka okno sama)
dialog.addEventListener('close', () => {
  if (!dialog.open && dialog.innerHTML) sprzatnijDialog();
});

dialog.addEventListener('click', (e) => {
  if (e.target === dialog) zamknijDialog();
});

/** Własne okno potwierdzenia (zamiast confirm). Zwraca Promise<boolean>. */
function potwierdz({ tytul, tekst, przycisk = 'Tak', niebezpieczny = false }) {
  return new Promise((resolve) => {
    let wynik = false;
    otworzDialog({
      tytul: esc(tytul),
      klasa: 'dialog-maly',
      tresc: `<p>${esc(tekst)}</p>
        <div class="przyciski-dialogu">
          <button type="button" class="przycisk" data-rola="nie">Anuluj</button>
          <button type="button" class="przycisk ${niebezpieczny ? 'niebezpieczny' : 'glowny'}" data-rola="tak" autofocus>${esc(przycisk)}</button>
        </div>`,
      poOtwarciu: (d) => {
        $('[data-rola="tak"]', d).addEventListener('click', () => { wynik = true; zamknijDialog(); });
        $('[data-rola="nie"]', d).addEventListener('click', () => zamknijDialog());
      },
      przyZamknieciu: () => resolve(wynik),
    });
  });
}

// ===================== routing =====================

const WIDOKI = ['plan', 'przepisy', 'zakupy', 'ustawienia'];

function ustawWidokZHash(fokus) {
  const h = location.hash.replace('#', '');
  ui.widok = WIDOKI.includes(h) ? h : 'plan';
  for (const s of $$('.widok')) s.hidden = s.dataset.widok !== ui.widok;
  for (const a of $$('.nawigacja a')) {
    if (a.dataset.widok === ui.widok) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  render();
  if (fokus) {
    const h1 = $(`#widok-${ui.widok} h1`);
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
  }
}

window.addEventListener('hashchange', () => ustawWidokZHash(true));

// ===================== render =====================

function kluczFokusu(el) {
  if (!el || !el.dataset) return null;
  const d = el.dataset;
  if (!d.akcja && !d.pole) return null;
  return [d.akcja, d.pole, d.uid, d.id, d.data, d.slot, d.klucz, el.value && el.type === 'checkbox' ? el.value : ''].join('|');
}

function render() {
  if (!baza.length) return;
  const aktywny = document.activeElement;
  const fokus = aktywny && $(`#widok-${ui.widok}`)?.contains(aktywny) ? kluczFokusu(aktywny) : null;
  if (ui.widok === 'plan') renderPlan();
  else if (ui.widok === 'przepisy') renderPrzepisy();
  else if (ui.widok === 'zakupy') renderZakupy();
  else renderUstawienia();
  if (fokus) {
    const el = $$(`#widok-${ui.widok} [data-akcja], #widok-${ui.widok} [data-pole]`).find((x) => kluczFokusu(x) === fokus);
    if (el) el.focus({ preventScroll: true });
  }
}

function htmlNawigacjiTygodnia() {
  const dzis = poczatekTygodnia(new Date(), stan.ustawienia.pierwszyDzien);
  const biezacy = kluczDaty(dzis) === kluczDaty(ui.tydzien);
  return `<div class="tydzien-nawigacja">
      <button type="button" class="ikona-przycisk" data-akcja="tydzien" data-id="-1" aria-label="Poprzedni tydzień">‹</button>
      <p class="tydzien-opis"><span class="sr-only">Tydzień: </span>${esc(opisTygodnia(dniBiezace()))}</p>
      <button type="button" class="ikona-przycisk" data-akcja="tydzien" data-id="1" aria-label="Następny tydzień">›</button>
      ${biezacy ? '<span class="znacznik">ten tydzień</span>' : '<button type="button" class="przycisk maly" data-akcja="tydzien" data-id="0">Wróć do bieżącego</button>'}
    </div>`;
}

// ---------- widok: plan ----------

function renderPlan() {
  const el = $('#widok-plan');
  const dni = dniBiezace();
  const sloty = aktywneSloty();
  const dzis = kluczDaty(new Date());
  const pods = podsumowanie(stan.plan, dni, mapa);
  const wolne = dni.reduce((s, d) => s + sloty.filter((sl) => !(stan.plan[d]?.[sl.id]?.length)).length, 0);
  const filtry = ileFiltrow(ui.filtr);

  const kuchnieSort = Object.entries(pods.kuchnie).sort((a, b) => b[1] - a[1]);
  const pasek = pods.dania
    ? `<div class="pasek-kuchni" role="img" aria-label="Rozkład kuchni: ${esc(kuchnieSort.map(([k, n]) => `${k} ${n}`).join(', '))}">
        ${kuchnieSort.map(([k, n]) => `<span style="--h:${odcien(k)};flex-grow:${n}" title="${esc(k)}: ${n}"></span>`).join('')}
      </div>
      <ul class="legenda-kuchni">${kuchnieSort.map(([k, n]) => `<li><span class="kropka" style="--h:${odcien(k)}"></span>${esc(k)} <b>${n}</b></li>`).join('')}</ul>`
    : '<p class="podpowiedz">Dodaj dania albo użyj „Wylosuj resztę”, żeby szybko wypełnić tydzień.</p>';

  el.innerHTML = `
    <div class="pasek-widoku">
      <div>
        <h1 id="tytul-plan">Plan tygodnia</h1>
        ${htmlNawigacjiTygodnia()}
      </div>
      <div class="akcje-planu">
        <button type="button" class="przycisk glowny" data-akcja="wylosuj" ${wolne ? '' : 'disabled'}>
          <span aria-hidden="true">🎲</span> Wylosuj resztę${wolne ? ` <span class="licznik-wolnych">(${wolne})</span>` : ''}
        </button>
        <button type="button" class="przycisk" data-akcja="wyczysc-tydzien" ${pods.dania ? '' : 'disabled'}>Wyczyść tydzień</button>
      </div>
    </div>
    ${filtry ? `<p class="info-filtry">Losowanie uwzględnia ${filtry} ${odmiana(filtry, ['aktywny filtr', 'aktywne filtry', 'aktywnych filtrów'])} z zakładki <a href="#przepisy">Przepisy</a>.</p>` : ''}
    <section class="podsumowanie" aria-label="Podsumowanie tygodnia">
      <div class="statystyki">
        <div class="stat"><b>${pods.posilki}</b><span>${odmiana(pods.posilki, FORMY.posilek)}</span></div>
        <div class="stat"><b>${pods.dania}</b><span>${odmiana(pods.dania, FORMY.danie)}</span></div>
        <div class="stat"><b>${pods.czas ? esc(formatujCzas(pods.czas)) : '0 min'}</b><span>gotowania</span></div>
      </div>
      <div class="kuchnie-tygodnia">${pasek}</div>
    </section>
    <div class="siatka-dni" style="--sloty:${sloty.length}">
      ${dni.map((d) => htmlDnia(d, sloty, d === dzis)).join('')}
    </div>`;
}

function htmlDnia(data, sloty, dzis) {
  const o = opisDaty(data);
  return `<article class="dzien${dzis ? ' dzis' : ''}" aria-labelledby="dz-${data}">
    <h2 class="dzien-naglowek" id="dz-${data}">
      <span class="dzien-nazwa">${esc(o.dzien)}</span>
      <span class="dzien-data">${esc(o.data)}</span>
      ${dzis ? '<span class="znacznik">dziś</span>' : ''}
    </h2>
    ${sloty.map((s) => htmlSlotu(data, s)).join('')}
  </article>`;
}

function htmlSlotu(data, s) {
  const dania = stan.plan[data]?.[s.id] || [];
  return `<section class="slot${dania.length ? '' : ' pusty'}" data-strefa="${data}|${s.id}" aria-label="${esc(s.nazwa)}, ${esc(opisDaty(data).dzien)}">
    <h3 class="slot-nazwa"><span aria-hidden="true">${s.ikona}</span> ${esc(s.nazwa)}</h3>
    ${dania.length ? `<ul class="dania">${dania.map((w) => htmlDania(w)).join('')}</ul>` : ''}
    <button type="button" class="dodaj-danie" data-akcja="dodaj" data-data="${data}" data-slot="${esc(s.id)}">
      <span aria-hidden="true">+</span> ${dania.length ? 'Dodaj kolejne' : 'Dodaj danie'}
    </button>
  </section>`;
}

function htmlDania(w) {
  const p = mapa.get(w.przepisId);
  const nazwa = p ? p.nazwa : 'Usunięty przepis';
  return `<li class="danie" draggable="true" data-uid="${w.uid}" style="--h:${p ? odcien(p.kuchnia) : 0}">
    <div class="danie-gora">
      <button type="button" class="danie-nazwa" data-akcja="szczegoly-dania" data-uid="${w.uid}">${esc(nazwa)}</button>
      <button type="button" class="ikona-przycisk danie-menu" data-akcja="menu-dania" data-uid="${w.uid}" aria-label="Akcje: ${esc(nazwa)}" aria-haspopup="dialog">⋯</button>
    </div>
    ${p ? `<p class="danie-meta">${esc(p.kuchnia)} · ${esc(formatujCzas(p.czasMin))}</p>` : ''}
    <div class="porcje" role="group" aria-label="Porcje: ${esc(nazwa)}">
      <button type="button" class="porcje-przycisk" data-akcja="porcje" data-id="-1" data-uid="${w.uid}" aria-label="Mniej porcji" ${w.porcje <= 1 ? 'disabled' : ''}>−</button>
      <input type="number" inputmode="numeric" min="1" max="50" value="${w.porcje}" data-pole="porcje" data-uid="${w.uid}" aria-label="Liczba porcji: ${esc(nazwa)}">
      <button type="button" class="porcje-przycisk" data-akcja="porcje" data-id="1" data-uid="${w.uid}" aria-label="Więcej porcji">+</button>
      <span class="porcje-opis" aria-hidden="true">${odmiana(w.porcje, FORMY.porcja)}</span>
    </div>
  </li>`;
}

// ---------- komponent filtrów ----------

function htmlFiltrow(f, kontekst) {
  const ile = ileFiltrow(f);
  const wykl = stan.ustawienia.wykluczone.length;
  const ulub = stan.ulubione.filter((id) => mapa.has(id)).length;
  return `<div class="filtry" data-kontekst="${kontekst}">
    <div class="zakladki" role="group" aria-label="Pokaż">
      ${[['wszystkie', 'Wszystkie', przepisy.length], ['ulubione', 'Ulubione', ulub], ['moje', 'Moje', stan.wlasne.length]].map(([id, n, c]) =>
        `<button type="button" class="zakladka" data-akcja="zakladka" data-id="${id}" aria-pressed="${f.zakladka === id}">${n} <span class="licznik">${c}</span></button>`).join('')}
    </div>
    <label class="szukaj">
      <span class="sr-only">Szukaj przepisu</span>
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
      <input type="search" data-pole="tekst" value="${esc(f.tekst)}" placeholder="Szukaj po nazwie lub składniku…" autocomplete="off">
    </label>
    <details class="filtry-wiecej"${kontekst === 'glowny' && window.matchMedia('(min-width: 900px)').matches ? ' open' : ''}>
      <summary>Filtry <span class="licznik-filtrow">${ile ? `(${ile})` : ''}</span></summary>
      <div class="filtry-siatka">
        <fieldset class="pole-szerokie">
          <legend>Kuchnia</legend>
          <div class="chipy">${wszystkieKuchnie().map((k) =>
            `<label class="chip" style="--h:${odcien(k)}"><input type="checkbox" data-pole="kuchnia" value="${esc(k)}" ${f.kuchnie.includes(k) ? 'checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div>
        </fieldset>
        <fieldset>
          <legend>Dieta</legend>
          <div class="chipy">${DIETY.map((d) =>
            `<label class="chip"><input type="checkbox" data-pole="dieta" value="${d.id}" ${f.dieta[d.id] ? 'checked' : ''}><span>${d.ikona} ${esc(d.krotko)}</span></label>`).join('')}</div>
        </fieldset>
        <label class="pole">Posiłek
          <select data-pole="posilek">
            <option value="">dowolny</option>
            ${POSILKI.map((p) => `<option value="${p}" ${f.posilek === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </label>
        <label class="pole">Maks. czas
          <select data-pole="maxCzas">
            <option value="0">dowolny</option>
            ${[15, 20, 30, 45, 60, 90].map((m) => `<option value="${m}" ${f.maxCzas === m ? 'selected' : ''}>do ${m} min</option>`).join('')}
          </select>
        </label>
        <label class="pole">Trudność
          <select data-pole="trudnosc">
            <option value="">dowolna</option>
            ${TRUDNOSCI.map((t) => `<option value="${t}" ${f.trudnosc === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </label>
        <label class="przelacznik pole-szerokie">
          <input type="checkbox" data-pole="bezNielubianych" ${f.bezNielubianych ? 'checked' : ''} ${wykl ? '' : 'disabled'}>
          <span>Bez składników, których nie lubię ${wykl ? `(${wykl})` : '– <a href="#ustawienia">dodaj je w ustawieniach</a>'}</span>
        </label>
        <div class="pole-szerokie"><button type="button" class="przycisk maly" data-akcja="filtry-reset">Wyczyść filtry</button></div>
      </div>
    </details>
  </div>`;
}

/** Aktualizuje obiekt filtra na podstawie zmienionego pola. */
function zmienFiltr(f, pole) {
  const p = pole.dataset.pole;
  if (p === 'tekst') f.tekst = pole.value;
  else if (p === 'kuchnia') {
    f.kuchnie = pole.checked ? [...new Set([...f.kuchnie, pole.value])] : f.kuchnie.filter((k) => k !== pole.value);
  } else if (p === 'dieta') f.dieta = { ...f.dieta, [pole.value]: pole.checked };
  else if (p === 'posilek') f.posilek = pole.value;
  else if (p === 'maxCzas') f.maxCzas = Number(pole.value) || 0;
  else if (p === 'trudnosc') f.trudnosc = pole.value;
  else if (p === 'bezNielubianych') f.bezNielubianych = pole.checked;
  else return false;
  return true;
}

function htmlKarty(p, tryb) {
  const ulub = stan.ulubione.includes(p.id);
  return `<article class="karta" style="--h:${odcien(p.kuchnia)}">
    <div class="karta-gora">
      ${tagKuchni(p.kuchnia)}
      ${p.wlasny ? '<span class="znacznik moje">moje</span>' : ''}
      <button type="button" class="serce" data-akcja="ulubione" data-id="${esc(p.id)}" aria-pressed="${ulub}" aria-label="${ulub ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}: ${esc(p.nazwa)}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/></svg>
      </button>
    </div>
    <h3 class="karta-tytul"><button type="button" data-akcja="przepis" data-id="${esc(p.id)}">${esc(p.nazwa)}</button></h3>
    <p class="karta-meta"><span>⏱ ${esc(formatujCzas(p.czasMin))}</span><span>${esc(p.trudnosc)}</span><span>${esc(p.posilek.join(', '))}</span></p>
    <div class="karta-dol">
      ${htmlDiet(p)}
      ${tryb === 'wybor' ? `<button type="button" class="przycisk glowny maly" data-akcja="wybierz" data-id="${esc(p.id)}">Wybierz</button>` : ''}
    </div>
  </article>`;
}

function htmlWynikow(f, tryb) {
  const wyniki = filtruj(przepisy, doFiltra(f));
  if (!wyniki.length) {
    const tekst = f.zakladka === 'ulubione' && !stan.ulubione.length
      ? 'Nie masz jeszcze ulubionych. Kliknij serduszko na karcie przepisu.'
      : f.zakladka === 'moje' && !stan.wlasne.length
        ? 'Nie masz jeszcze własnych przepisów.'
        : 'Brak przepisów pasujących do filtrów.';
    const bezPosilku = f.posilek ? filtruj(przepisy, { ...doFiltra(f), posilek: undefined }).length : 0;
    const wskazowka = bezPosilku
      ? `<br>Bez filtra „${esc(f.posilek)}” pasuje ${ileSlownie(bezPosilku, 'przepis')} – zmień „Posiłek” w filtrach na „dowolny”.`
      : '';
    return `<p class="pusto">${tekst}${wskazowka}</p>`;
  }
  return `<p class="liczba-wynikow" role="status">${ileSlownie(wyniki.length, 'przepis')}</p>
    <div class="karty">${wyniki.map((p) => htmlKarty(p, tryb)).join('')}</div>`;
}

// ---------- widok: przepisy ----------

function renderPrzepisy() {
  const el = $('#widok-przepisy');
  if (!$('.filtry', el)) {
    el.innerHTML = `
      <div class="pasek-widoku">
        <div>
          <h1 id="tytul-przepisy">Przepisy</h1>
          <p class="podtytul">${ileSlownie(przepisy.length, 'przepis')} z ${wszystkieKuchnie().length} kuchni</p>
        </div>
        <div class="akcje-planu"><button type="button" class="przycisk glowny" data-akcja="nowy-przepis"><span aria-hidden="true">+</span> Nowy przepis</button></div>
      </div>
      <div class="filtry-kontener">${htmlFiltrow(ui.filtr, 'glowny')}</div>
      <div class="wyniki" data-wyniki="glowny"></div>`;
  } else {
    // odśwież liczniki i zakładki bez gubienia stanu pól
    const nowy = document.createElement('div');
    nowy.innerHTML = htmlFiltrow(ui.filtr, 'glowny');
    const otwarte = $('.filtry-wiecej', el).open;
    $('.zakladki', el).replaceWith($('.zakladki', nowy));
    $('.licznik-filtrow', el).innerHTML = $('.licznik-filtrow', nowy).innerHTML;
    $('.filtry-wiecej', el).open = otwarte;
    $('.podtytul', el).textContent = `${ileSlownie(przepisy.length, 'przepis')} z ${wszystkieKuchnie().length} kuchni`;
  }
  $('[data-wyniki="glowny"]', el).innerHTML = htmlWynikow(ui.filtr, 'lista');
}

/** Pełne przerysowanie filtrów (po resecie lub zmianie listy kuchni). */
function przerysujFiltry(kontener, f, kontekst) {
  const otwarte = $('.filtry-wiecej', kontener)?.open;
  $('.filtry', kontener).outerHTML = htmlFiltrow(f, kontekst);
  if (otwarte != null) $('.filtry-wiecej', kontener).open = otwarte;
}

// ---------- wybór dania (okno) ----------

let wybor = null; // { tryb: 'dodaj'|'zamien', data, slot, uid, filtr }

function otworzWybor(opcje) {
  const f = { ...nowyFiltr(), dieta: { ...ui.filtr.dieta }, kuchnie: [...ui.filtr.kuchnie], bezNielubianych: ui.filtr.bezNielubianych };
  f.posilek = opcje.slot || '';
  wybor = { ...opcje, filtr: f };
  const s = SLOTY.find((x) => x.id === opcje.slot);
  const o = opcje.data ? opisDaty(opcje.data) : null;
  const tytul = opcje.tryb === 'zamien' ? 'Zamień danie' : 'Wybierz danie';
  otworzDialog({
    tytul: `${tytul}${o ? ` <small>${esc(o.dzien)}, ${esc(s ? s.nazwa.toLowerCase() : '')}</small>` : ''}`,
    klasa: 'dialog-duzy',
    tresc: `<div class="filtry-kontener">${htmlFiltrow(f, 'wybor')}</div><div class="wyniki" data-wyniki="wybor">${htmlWynikow(f, 'wybor')}</div>`,
    poOtwarciu: (d) => $('[data-pole="tekst"]', d).focus(),
    przyZamknieciu: () => { wybor = null; },
  });
}

function odswiezWybor() {
  if (!wybor || !dialog.open) return;
  const w = $('[data-wyniki="wybor"]', dialog);
  if (w) w.innerHTML = htmlWynikow(wybor.filtr, 'wybor');
  const l = $('.licznik-filtrow', dialog);
  if (l) { const n = ileFiltrow(wybor.filtr); l.textContent = n ? `(${n})` : ''; }
  for (const b of $$('.zakladka', dialog)) b.setAttribute('aria-pressed', String(b.dataset.id === wybor.filtr.zakladka));
}

function wybierzPrzepis(id) {
  if (!wybor) return;
  const p = mapa.get(id);
  const w = wybor;
  zamknijDialog();
  if (w.tryb === 'zamien') {
    zmien(() => { stan.plan = zamienDanie(stan.plan, w.uid, id); }, `Zamieniono na: ${p.nazwa}`);
  } else {
    zmien(() => { stan.plan = dodajDanie(stan.plan, w.data, w.slot, id, stan.ustawienia.osoby); }, `Dodano: ${p.nazwa}`);
  }
}

// ---------- szczegóły przepisu ----------

function otworzPrzepis(id, opcje = {}) {
  const p = mapa.get(id);
  if (!p) return;
  let porcje = opcje.porcje || stan.ustawienia.osoby;
  const dni = dniBiezace();
  const rysuj = () => {
    const ulub = stan.ulubione.includes(p.id);
    return `
      <div class="przepis-meta">
        ${tagKuchni(p.kuchnia)}
        <span>⏱ ${esc(formatujCzas(p.czasMin))}</span>
        <span>${esc(p.trudnosc)}</span>
        <span>${esc(p.posilek.join(', '))}</span>
        ${p.wlasny ? '<span class="znacznik moje">moje</span>' : ''}
      </div>
      ${htmlDiet(p, false)}
      <div class="przepis-uklad">
        <section class="przepis-skladniki" aria-labelledby="sk-tytul">
          <div class="naglowek-skladnikow">
            <h3 id="sk-tytul">Składniki</h3>
            <div class="porcje" role="group" aria-label="Porcje">
              <button type="button" class="porcje-przycisk" data-rola="porcje" data-id="-1" aria-label="Mniej porcji" ${porcje <= 1 ? 'disabled' : ''}>−</button>
              <input type="number" min="1" max="50" value="${porcje}" data-rola="porcje-pole" aria-label="Liczba porcji">
              <button type="button" class="porcje-przycisk" data-rola="porcje" data-id="1" aria-label="Więcej porcji">+</button>
              <span class="porcje-opis">${odmiana(porcje, FORMY.porcja)}</span>
            </div>
          </div>
          <ul class="lista-skladnikow">
            ${p.skladniki.map((s) => `<li><span>${esc(s.nazwa)}</span><b>${esc(formatujIlosc(skaluj(s.ilosc, porcje, p.porcjeBazowe), s.jednostka))}</b></li>`).join('')}
          </ul>
          <p class="podpowiedz">Przepis bazowy: ${ileSlownie(p.porcjeBazowe, 'porcja')}.</p>
        </section>
        <section class="przepis-kroki" aria-labelledby="kr-tytul">
          <h3 id="kr-tytul">Przygotowanie</h3>
          <ol>${p.kroki.map((k) => `<li>${esc(k)}</li>`).join('')}</ol>
        </section>
      </div>
      ${opcje.uid ? '' : `<form class="dodaj-do-planu" data-rola="dodaj-do-planu">
        <span class="etykieta">Dodaj do planu:</span>
        <label><span class="sr-only">Dzień</span><select name="data">${dni.map((d) => { const o = opisDaty(d); return `<option value="${d}">${esc(o.skrot)} ${esc(o.data)}</option>`; }).join('')}</select></label>
        <label><span class="sr-only">Posiłek</span><select name="slot">${SLOTY.map((s) => `<option value="${s.id}" ${p.posilek[0] === s.id ? 'selected' : ''}>${esc(s.nazwa)}</option>`).join('')}</select></label>
        <button type="submit" class="przycisk glowny maly">Dodaj</button>
      </form>`}
      <div class="przyciski-dialogu">
        <button type="button" class="przycisk" data-rola="ulubione" aria-pressed="${ulub}">${ulub ? '♥ W ulubionych' : '♡ Do ulubionych'}</button>
        ${p.wlasny ? `<button type="button" class="przycisk" data-rola="edytuj">Edytuj</button>
          <button type="button" class="przycisk niebezpieczny" data-rola="usun">Usuń przepis</button>` : ''}
      </div>`;
  };
  const podepnij = (d) => {
    const tresc = $('.dialog-tresc', d);
    const przerysuj = () => {
      const f = document.activeElement?.dataset?.rola;
      tresc.innerHTML = rysuj();
      podepnij(d);
      if (f) $(`[data-rola="${f}"]`, d)?.focus();
    };
    for (const b of $$('[data-rola="porcje"]', d)) b.addEventListener('click', () => { porcje = ograniczPorcje(porcje + Number(b.dataset.id)); przerysuj(); });
    $('[data-rola="porcje-pole"]', d).addEventListener('change', (e) => { porcje = ograniczPorcje(e.target.value); przerysuj(); });
    $('[data-rola="ulubione"]', d).addEventListener('click', () => { przelaczUlubione(p.id); przerysuj(); });
    $('[data-rola="edytuj"]', d)?.addEventListener('click', () => otworzFormularzPrzepisu(p));
    $('[data-rola="usun"]', d)?.addEventListener('click', () => usunWlasny(p));
    $('[data-rola="dodaj-do-planu"]', d)?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const data = fd.get('data');
      const slot = fd.get('slot');
      zmien(() => { stan.plan = dodajDanie(stan.plan, data, slot, p.id, porcje); },
        `Dodano „${p.nazwa}” – ${opisDaty(data).dzien}, ${SLOTY.find((s) => s.id === slot).nazwa.toLowerCase()}`);
      if (!stan.ustawienia.sloty[slot]) toast(`Uwaga: posiłek „${slot}” jest wyłączony w ustawieniach.`);
    });
  };
  otworzDialog({ tytul: esc(p.nazwa), klasa: 'dialog-duzy', tresc: rysuj(), poOtwarciu: podepnij });
}

function przelaczUlubione(id) {
  const p = mapa.get(id);
  const jest = stan.ulubione.includes(id);
  stan.ulubione = jest ? stan.ulubione.filter((x) => x !== id) : [...stan.ulubione, id];
  zapisz();
  render();
  odswiezWybor();
  toast(jest ? `Usunięto z ulubionych: ${p?.nazwa}` : `Dodano do ulubionych: ${p?.nazwa}`);
}

// ---------- akcje dania w planie ----------

function menuDania(uid) {
  const g = znajdzDanie(stan.plan, uid);
  if (!g) return;
  const p = mapa.get(g.danie.przepisId);
  const nazwa = p ? p.nazwa : 'Usunięty przepis';
  const dni = dniBiezace();
  otworzDialog({
    tytul: esc(nazwa),
    klasa: 'dialog-maly',
    tresc: `
      <div class="menu-akcji">
        ${p ? '<button type="button" class="przycisk" data-rola="szczegoly">📖 Pokaż przepis</button>' : ''}
        <button type="button" class="przycisk" data-rola="zamien">🔄 Zamień na inne danie</button>
        <button type="button" class="przycisk niebezpieczny" data-rola="usun">🗑 Usuń z planu</button>
      </div>
      <form class="przenies" data-rola="przenies">
        <h3>Przenieś</h3>
        <label class="pole">Dzień
          <select name="data">${dni.map((d) => { const o = opisDaty(d); return `<option value="${d}" ${d === g.data ? 'selected' : ''}>${esc(o.dzien)}, ${esc(o.data)}</option>`; }).join('')}</select>
        </label>
        <label class="pole">Posiłek
          <select name="slot">${SLOTY.map((s) => `<option value="${s.id}" ${s.id === g.slot ? 'selected' : ''}>${esc(s.nazwa)}${stan.ustawienia.sloty[s.id] ? '' : ' (wyłączony)'}</option>`).join('')}</select>
        </label>
        <button type="submit" class="przycisk glowny">Przenieś</button>
      </form>`,
    poOtwarciu: (d) => {
      $('[data-rola="szczegoly"]', d)?.addEventListener('click', () => otworzPrzepis(p.id, { porcje: g.danie.porcje, uid }));
      $('[data-rola="zamien"]', d).addEventListener('click', () => otworzWybor({ tryb: 'zamien', uid, data: g.data, slot: g.slot }));
      $('[data-rola="usun"]', d).addEventListener('click', () => {
        zamknijDialog();
        zmien(() => { stan.plan = usunDanie(stan.plan, uid); }, `Usunięto: ${nazwa}`);
      });
      $('[data-rola="przenies"]', d).addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        zamknijDialog();
        przenies(uid, fd.get('data'), fd.get('slot'));
      });
    },
  });
}

function przenies(uid, data, slot) {
  const g = znajdzDanie(stan.plan, uid);
  if (!g || (g.data === data && g.slot === slot)) return;
  const nazwa = mapa.get(g.danie.przepisId)?.nazwa || 'Danie';
  zmien(() => { stan.plan = przeniesDanie(stan.plan, uid, data, slot); },
    `Przeniesiono „${nazwa}” na: ${opisDaty(data).dzien}, ${SLOTY.find((s) => s.id === slot).nazwa.toLowerCase()}`);
}

function wylosuj() {
  const dni = dniBiezace();
  const sloty = aktywneSloty().map((s) => s.id);
  const wynik = wylosujReszte(stan.plan, dni, sloty, przepisy, {
    filtr: doFiltra(ui.filtr, { tekst: true, zakladka: true }),
    porcje: stan.ustawienia.osoby,
  });
  if (!wynik.dodane) {
    toast(wynik.puste ? 'Brak przepisów spełniających filtry – poluzuj filtry w zakładce Przepisy.' : 'Wszystkie posiłki są już zaplanowane.');
    return;
  }
  let msg = `Wylosowano ${ileSlownie(wynik.dodane, 'danie')}.`;
  if (wynik.puste) msg += ` ${wynik.puste} ${odmiana(wynik.puste, ['slot został pusty', 'sloty zostały puste', 'slotów zostało pustych'])} – za mało pasujących przepisów.`;
  zmien(() => { stan.plan = wynik.plan; }, msg);
}

async function wyczyscTydzien() {
  const ok = await potwierdz({
    tytul: 'Wyczyścić tydzień?',
    tekst: `Usuniesz wszystkie dania z tygodnia ${opisTygodnia(dniBiezace())}. Przez kilka sekund możesz to cofnąć.`,
    przycisk: 'Wyczyść tydzień',
    niebezpieczny: true,
  });
  if (!ok) return;
  zmien(() => { stan.plan = wyczyscDni(stan.plan, dniBiezace()); }, 'Wyczyszczono tydzień.');
}

// ---------- widok: zakupy ----------

function listaZakupow() {
  const dni = dniBiezace().slice(ui.zakres.od, ui.zakres.do + 1);
  return generujListe(stan.plan, dni, mapa, { spizarnia: stan.ustawienia.spizarnia });
}

function opisZakresu() {
  const dni = dniBiezace();
  const a = opisDaty(dni[ui.zakres.od]);
  const b = opisDaty(dni[ui.zakres.do]);
  return ui.zakres.od === ui.zakres.do ? `${a.dzien}, ${a.data}` : `${a.skrot} ${a.data} – ${b.skrot} ${b.data}`;
}

function htmlPozycji(poz, kupione) {
  const kup = kupione.has(poz.klucz);
  const rozw = ui.rozwiniete.has(poz.klucz);
  const idDan = `dania-${poz.klucz.replace(/[^a-z0-9]/gi, '_')}`;
  return `<li class="pozycja${kup ? ' kupiona' : ''}">
    <label class="pozycja-check">
      <input type="checkbox" data-akcja="kupione" data-klucz="${esc(poz.klucz)}" ${kup ? 'checked' : ''}>
      <span class="pozycja-nazwa">${esc(poz.nazwa)}</span>
      <span class="pozycja-ilosc">${esc(poz.tekst)}</span>
    </label>
    <button type="button" class="ikona-przycisk pozycja-info" data-akcja="pokaz-dania" data-klucz="${esc(poz.klucz)}" aria-expanded="${rozw}" aria-controls="${idDan}" aria-label="Do jakich dań: ${esc(poz.nazwa)}">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg>
    </button>
    <ul class="pozycja-dania" id="${idDan}" ${rozw ? '' : 'hidden'}>
      ${poz.dania.map((d) => { const o = opisDaty(d.data); return `<li>${esc(d.nazwa)} <span>${esc(o.skrot)}, ${esc(d.slot)} · ${ileSlownie(d.porcje, 'porcja')}</span></li>`; }).join('')}
    </ul>
  </li>`;
}

function htmlDzialu(id, tytul, pozycje, kupione, klasa = '') {
  const kup = pozycje.filter((p) => kupione.has(p.klucz)).length;
  const sort = [...pozycje.filter((p) => !kupione.has(p.klucz)), ...pozycje.filter((p) => kupione.has(p.klucz))];
  return `<details class="dzial ${klasa}${kup === pozycje.length ? ' gotowy' : ''}" data-dzial="${id}" ${ui.zwiniete.has(id) ? '' : 'open'}>
    <summary><span class="dzial-nazwa">${tytul}</span><span class="licznik">${kup}/${pozycje.length}</span></summary>
    <ul class="pozycje">${sort.map((p) => htmlPozycji(p, kupione)).join('')}</ul>
  </details>`;
}

function renderZakupy() {
  const el = $('#widok-zakupy');
  const dni = dniBiezace();
  const lista = listaZakupow();
  const kupione = kupioneTygodnia();
  const reczne = stan.reczne;
  const wszystkie = lista.dzialy.flatMap((d) => d.pozycje);
  const pokazSpiz = stan.ustawienia.spizarniaTryb === 'osobno' && lista.spizarnia.length;
  const razem = wszystkie.length + reczne.length + (pokazSpiz ? lista.spizarnia.length : 0);
  const kupionych = wszystkie.filter((p) => kupione.has(p.klucz)).length + reczne.filter((r) => r.kupione).length
    + (pokazSpiz ? lista.spizarnia.filter((p) => kupione.has(p.klucz)).length : 0);
  const opcjeDni = (wybrany, min) => dni.map((d, i) => {
    const o = opisDaty(d);
    return `<option value="${i}" ${i === wybrany ? 'selected' : ''} ${i < min ? 'disabled' : ''}>${esc(o.dzien)} ${esc(o.data)}</option>`;
  }).join('');

  el.innerHTML = `
    <div class="pasek-widoku">
      <div>
        <h1 id="tytul-zakupy">Lista zakupów</h1>
        ${htmlNawigacjiTygodnia()}
      </div>
      <div class="akcje-zakupow">
        <button type="button" class="przycisk" data-akcja="kopiuj"><span aria-hidden="true">📋</span> Kopiuj listę</button>
        <button type="button" class="przycisk" data-akcja="drukuj"><span aria-hidden="true">🖨</span> Drukuj</button>
        ${navigator.share ? '<button type="button" class="przycisk" data-akcja="udostepnij"><span aria-hidden="true">📤</span> Udostępnij</button>' : ''}
      </div>
    </div>
    <p class="tylko-druk druk-tytul">Lista zakupów: ${esc(opisZakresu())}</p>
    <div class="zakres" role="group" aria-label="Zakres dni">
      <label class="pole">Od<select data-pole="zakres-od">${opcjeDni(ui.zakres.od, 0)}</select></label>
      <label class="pole">Do<select data-pole="zakres-do">${opcjeDni(ui.zakres.do, ui.zakres.od)}</select></label>
      <button type="button" class="przycisk maly" data-akcja="zakres-tydzien" ${ui.zakres.od === 0 && ui.zakres.do === 6 ? 'disabled' : ''}>Cały tydzień</button>
    </div>
    ${razem ? `<div class="postep" aria-label="Postęp zakupów">
        <div class="postep-pasek"><span style="width:${razem ? Math.round((kupionych / razem) * 100) : 0}%"></span></div>
        <p><b>${kupionych}</b> z ${razem} kupione ${kupionych ? '<button type="button" class="link" data-akcja="odznacz-wszystkie">odznacz wszystkie</button>' : ''}</p>
      </div>` : ''}
    <form class="dodaj-reczne" data-rola="dodaj-reczne">
      <label for="nowa-pozycja" class="sr-only">Dodaj własną pozycję</label>
      <input id="nowa-pozycja" name="nazwa" type="text" placeholder="Dodaj coś od siebie, np. papier toaletowy" autocomplete="off" maxlength="80">
      <button type="submit" class="przycisk glowny">Dodaj</button>
    </form>
    ${!wszystkie.length && !reczne.length && !lista.spizarnia.length ? `
      <div class="pusto duze">
        <p>Lista jest pusta – w wybranym zakresie nie ma zaplanowanych dań.</p>
        <p><a class="przycisk glowny" href="#plan">Przejdź do planu</a></p>
      </div>` : ''}
    <div class="dzialy">
      ${lista.dzialy.map((d) => htmlDzialu(d.id, `<span aria-hidden="true">${d.ikona}</span> ${esc(d.nazwa)}`, d.pozycje, kupione)).join('')}
      ${reczne.length ? `<details class="dzial reczne" data-dzial="reczne" ${ui.zwiniete.has('reczne') ? '' : 'open'}>
        <summary><span class="dzial-nazwa"><span aria-hidden="true">➕</span> Dodane ręcznie</span><span class="licznik">${reczne.filter((r) => r.kupione).length}/${reczne.length}</span></summary>
        <ul class="pozycje">${[...reczne.filter((r) => !r.kupione), ...reczne.filter((r) => r.kupione)].map((r) => `
          <li class="pozycja${r.kupione ? ' kupiona' : ''}">
            <label class="pozycja-check"><input type="checkbox" data-akcja="kupione-reczne" data-id="${esc(r.id)}" ${r.kupione ? 'checked' : ''}><span class="pozycja-nazwa">${esc(r.nazwa)}</span></label>
            <button type="button" class="ikona-przycisk" data-akcja="usun-reczne" data-id="${esc(r.id)}" aria-label="Usuń: ${esc(r.nazwa)}">×</button>
          </li>`).join('')}</ul>
      </details>` : ''}
      ${pokazSpiz ? htmlDzialu('spizarnia', '<span aria-hidden="true">🏠</span> Sprawdź, czy masz', lista.spizarnia, kupione, 'spizarnia') : ''}
    </div>
    ${lista.spizarnia.length && !pokazSpiz ? `<p class="podpowiedz">Pominięto ${ileSlownie(lista.spizarnia.length, 'produkt')} ze spiżarni (${esc(lista.spizarnia.map((p) => p.nazwa).join(', '))}).</p>` : ''}`;
}

function tekstListy() {
  const lista = listaZakupow();
  return listaJakoTekst(lista, {
    tytul: `Lista zakupów (${opisZakresu()})`,
    kupione: kupioneTygodnia(),
    reczne: stan.reczne,
    pokazSpizarnie: stan.ustawienia.spizarniaTryb === 'osobno',
  });
}

async function kopiujTekst(tekst) {
  try {
    await navigator.clipboard.writeText(tekst);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = tekst;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    return ok;
  }
}

function przelaczKupione(klucz, zaznaczone) {
  const k = kluczTygodnia();
  const zestaw = new Set(stan.kupione[k] || []);
  if (zaznaczone) zestaw.add(klucz); else zestaw.delete(klucz);
  stan.kupione[k] = [...zestaw];
  if (!stan.kupione[k].length) delete stan.kupione[k];
  zapisz();
  render();
}

// ---------- własne przepisy ----------

function htmlWierszaSkladnika(s = {}, i = 0) {
  return `<div class="wiersz-skladnika" data-wiersz>
    <label class="pole pole-nazwa"><span class="${i ? 'sr-only' : ''}">Składnik</span>
      <input name="sk-nazwa" list="lista-skladnikow" value="${esc(s.nazwa || '')}" required autocomplete="off" placeholder="np. cebula"></label>
    <label class="pole pole-ilosc"><span class="${i ? 'sr-only' : ''}">Ilość</span>
      <input name="sk-ilosc" type="number" min="0.01" step="any" inputmode="decimal" value="${s.ilosc ?? ''}" required></label>
    <label class="pole pole-jednostka"><span class="${i ? 'sr-only' : ''}">Jednostka</span>
      <select name="sk-jednostka">${LISTA_JEDNOSTEK.map((j) => `<option value="${esc(j)}" ${(s.jednostka || 'g') === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
    <label class="pole pole-dzial"><span class="${i ? 'sr-only' : ''}">Dział</span>
      <select name="sk-dzial">${DZIALY.map((d) => `<option value="${d.id}" ${(s.dzial || 'inne') === d.id ? 'selected' : ''}>${esc(d.nazwa)}</option>`).join('')}</select></label>
    <button type="button" class="ikona-przycisk" data-rola="usun-wiersz" aria-label="Usuń składnik">×</button>
  </div>`;
}

function otworzFormularzPrzepisu(edytowany = null) {
  const p = edytowany || {
    nazwa: '', kuchnia: '', posilek: ['obiad'], porcjeBazowe: stan.ustawienia.osoby, czasMin: 30, trudnosc: 'łatwe',
    tagi: [], dieta: { wege: false, weganskie: false, bezglutenowe: false, bezlaktozy: false }, skladniki: [{}, {}, {}], kroki: [],
  };
  otworzDialog({
    tytul: edytowany ? 'Edytuj przepis' : 'Nowy przepis',
    klasa: 'dialog-duzy',
    tresc: `
      <form class="formularz-przepisu" novalidate data-rola="formularz">
        <div class="bledy" role="alert" hidden></div>
        <div class="siatka-formularza">
          <label class="pole pole-szerokie">Nazwa
            <input name="nazwa" value="${esc(p.nazwa)}" required maxlength="80" autofocus></label>
          <label class="pole">Kuchnia
            <input name="kuchnia" list="lista-kuchni" value="${esc(p.kuchnia)}" required placeholder="wybierz lub wpisz własną" autocomplete="off"></label>
          <label class="pole">Trudność
            <select name="trudnosc">${TRUDNOSCI.map((t) => `<option ${p.trudnosc === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="pole">Porcje bazowe
            <input name="porcjeBazowe" type="number" min="1" max="50" value="${p.porcjeBazowe}" required></label>
          <label class="pole">Czas (min)
            <input name="czasMin" type="number" min="1" max="1440" value="${p.czasMin}" required></label>
          <fieldset class="pole-szerokie"><legend>Rodzaj posiłku</legend>
            <div class="chipy">${POSILKI.map((m) => `<label class="chip"><input type="checkbox" name="posilek" value="${m}" ${p.posilek.includes(m) ? 'checked' : ''}><span>${m}</span></label>`).join('')}</div>
          </fieldset>
          <fieldset class="pole-szerokie"><legend>Diety</legend>
            <div class="chipy">${DIETY.map((d) => `<label class="chip"><input type="checkbox" name="dieta" value="${d.id}" ${p.dieta[d.id] ? 'checked' : ''}><span>${d.ikona} ${esc(d.krotko)}</span></label>`).join('')}</div>
          </fieldset>
          <label class="pole pole-szerokie">Tagi <small>(po przecinku, opcjonalnie)</small>
            <input name="tagi" value="${esc((p.tagi || []).join(', '))}" placeholder="np. szybkie, zupa"></label>
        </div>
        <fieldset class="skladniki-formularza"><legend>Składniki</legend>
          <div data-rola="wiersze">${(p.skladniki.length ? p.skladniki : [{}]).map((s, i) => htmlWierszaSkladnika(s, i)).join('')}</div>
          <button type="button" class="przycisk maly" data-rola="dodaj-wiersz"><span aria-hidden="true">+</span> Dodaj składnik</button>
          <p class="podpowiedz">Wybierz nazwę z podpowiedzi, żeby produkt łączył się na liście zakupów z innymi daniami – dział uzupełni się sam.</p>
        </fieldset>
        <label class="pole">Kroki <small>(każdy w osobnej linii)</small>
          <textarea name="kroki" rows="6" required>${esc(p.kroki.join('\n'))}</textarea></label>
        <datalist id="lista-skladnikow">${[...katalog.keys()].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <datalist id="lista-kuchni">${wszystkieKuchnie().map((k) => `<option value="${esc(k)}">`).join('')}</datalist>
        <div class="przyciski-dialogu">
          <button type="button" class="przycisk" data-rola="anuluj">Anuluj</button>
          <button type="submit" class="przycisk glowny">${edytowany ? 'Zapisz zmiany' : 'Dodaj przepis'}</button>
        </div>
      </form>`,
    poOtwarciu: (d) => {
      const form = $('form', d);
      const wiersze = $('[data-rola="wiersze"]', d);
      $('[data-rola="anuluj"]', d).addEventListener('click', zamknijDialog);
      $('[data-rola="dodaj-wiersz"]', d).addEventListener('click', () => {
        wiersze.insertAdjacentHTML('beforeend', htmlWierszaSkladnika({}, wiersze.children.length));
        $('input', wiersze.lastElementChild).focus();
      });
      wiersze.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rola="usun-wiersz"]');
        if (!b) return;
        if (wiersze.children.length > 1) {
          const w = b.closest('[data-wiersz]');
          const nast = w.nextElementSibling || w.previousElementSibling;
          w.remove();
          $('input', nast)?.focus();
        }
      });
      wiersze.addEventListener('change', (e) => {
        if (e.target.name !== 'sk-nazwa') return;
        const dz = katalog.get(e.target.value.trim());
        if (dz) e.target.closest('[data-wiersz]').querySelector('[name="sk-dzial"]').value = dz;
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        zapiszFormularz(form, edytowany);
      });
    },
  });
}

function zapiszFormularz(form, edytowany) {
  const fd = new FormData(form);
  const nazwa = String(fd.get('nazwa') || '').trim();
  const skladniki = $$('[data-wiersz]', form).map((w) => ({
    nazwa: $('[name="sk-nazwa"]', w).value.trim(),
    ilosc: Number(String($('[name="sk-ilosc"]', w).value).replace(',', '.')),
    jednostka: $('[name="sk-jednostka"]', w).value,
    dzial: $('[name="sk-dzial"]', w).value,
  })).filter((s) => s.nazwa || s.ilosc);
  const dieta = Object.fromEntries(DIETY.map((d) => [d.id, fd.getAll('dieta').includes(d.id)]));
  if (dieta.weganskie) dieta.wege = true;
  const p = {
    id: edytowany ? edytowany.id : nowyIdWlasny(nazwa, new Set(mapa.keys())),
    nazwa,
    kuchnia: String(fd.get('kuchnia') || '').trim().toLowerCase(),
    posilek: fd.getAll('posilek'),
    porcjeBazowe: parseInt(fd.get('porcjeBazowe'), 10),
    czasMin: parseInt(fd.get('czasMin'), 10),
    trudnosc: fd.get('trudnosc'),
    tagi: String(fd.get('tagi') || '').split(',').map((t) => t.trim()).filter(Boolean),
    dieta,
    skladniki,
    kroki: String(fd.get('kroki') || '').split('\n').map((k) => k.trim()).filter(Boolean),
  };
  const bledy = walidujPrzepis(p);
  const czytelne = {
    id: 'Podaj nazwę przepisu.', nazwa: 'Podaj nazwę przepisu.', kuchnia: 'Podaj kuchnię.', posilek: 'Zaznacz przynajmniej jeden rodzaj posiłku.',
    porcjeBazowe: 'Porcje bazowe muszą być liczbą od 1.', czasMin: 'Podaj czas przygotowania w minutach.',
    skladniki: 'Dodaj przynajmniej jeden składnik z nazwą i ilością większą od zera.', kroki: 'Opisz przynajmniej jeden krok.',
  };
  if (bledy.length) {
    const komunikaty = [...new Set(bledy.map((b) => czytelne[b.split(/[.:[]/)[0]] || b))];
    const box = $('.bledy', form);
    box.hidden = false;
    box.innerHTML = `<p><b>Popraw formularz:</b></p><ul>${komunikaty.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>`;
    box.scrollIntoView({ block: 'nearest' });
    box.setAttribute('tabindex', '-1');
    box.focus();
    return;
  }
  zamknijDialog();
  zmien(() => {
    if (edytowany) stan.wlasne = stan.wlasne.map((x) => (x.id === p.id ? p : x));
    else stan.wlasne = [...stan.wlasne, p];
  }, edytowany ? `Zapisano zmiany: ${p.nazwa}` : `Dodano przepis: ${p.nazwa}`, { przepisy: true });
  if (ui.widok === 'przepisy') przerysujFiltry($('#widok-przepisy .filtry-kontener'), ui.filtr, 'glowny');
  render();
}

async function usunWlasny(p) {
  const wPlanie = Object.values(stan.plan).flatMap((d) => Object.values(d).flat()).filter((w) => w.przepisId === p.id).length;
  const ok = await potwierdz({
    tytul: 'Usunąć przepis?',
    tekst: `„${p.nazwa}” zniknie z Twoich przepisów${wPlanie ? ` i z planu (${ileSlownie(wPlanie, 'danie')})` : ''}.`,
    przycisk: 'Usuń',
    niebezpieczny: true,
  });
  if (!ok) return;
  zmien(() => {
    stan.wlasne = stan.wlasne.filter((x) => x.id !== p.id);
    stan.ulubione = stan.ulubione.filter((x) => x !== p.id);
    for (const [data, sloty] of Object.entries(stan.plan)) {
      for (const [slot, dania] of Object.entries(sloty)) {
        sloty[slot] = dania.filter((w) => w.przepisId !== p.id);
        if (!sloty[slot].length) delete sloty[slot];
      }
      if (!Object.keys(sloty).length) delete stan.plan[data];
    }
  }, `Usunięto przepis: ${p.nazwa}`, { przepisy: true });
}

// ---------- widok: ustawienia ----------

function htmlListyTagow(lista, rola, etykieta) {
  return `<ul class="tagi" aria-label="${esc(etykieta)}">${lista.length ? lista.map((t, i) =>
    `<li class="tag">${esc(t)}<button type="button" data-akcja="${rola}-usun" data-id="${i}" aria-label="Usuń: ${esc(t)}">×</button></li>`).join('')
    : '<li class="pusto-maly">brak</li>'}</ul>`;
}

function renderUstawienia() {
  const u = stan.ustawienia;
  $('#widok-ustawienia').innerHTML = `
    <div class="pasek-widoku"><div><h1 id="tytul-ustawienia">Ustawienia</h1>
      <p class="podtytul">Zapisywane automatycznie w tej przeglądarce.</p></div></div>
    ${magazyn.dostepny ? '' : '<p class="ostrzezenie" role="alert">Przeglądarka nie pozwala zapisywać danych (np. tryb prywatny). Zmiany znikną po zamknięciu strony – użyj eksportu.</p>'}
    <div class="ustawienia">
      <section class="karta-ustawien">
        <h2>Domownicy</h2>
        <div class="pole">
          <span id="osoby-etykieta">Ile osób (domyślna liczba porcji)</span>
          <div class="porcje duze" role="group" aria-labelledby="osoby-etykieta">
            <button type="button" class="porcje-przycisk" data-akcja="osoby" data-id="-1" aria-label="Mniej osób" ${u.osoby <= 1 ? 'disabled' : ''}>−</button>
            <input type="number" min="1" max="50" value="${u.osoby}" data-pole="osoby" aria-label="Liczba osób">
            <button type="button" class="porcje-przycisk" data-akcja="osoby" data-id="1" aria-label="Więcej osób">+</button>
            <span class="porcje-opis">${odmiana(u.osoby, FORMY.osoba)}</span>
          </div>
        </div>
      </section>

      <section class="karta-ustawien">
        <h2>Posiłki w planie</h2>
        <fieldset><legend class="sr-only">Aktywne posiłki</legend>
          <div class="chipy">${SLOTY.map((s) => `<label class="chip"><input type="checkbox" data-pole="slot" value="${s.id}" ${u.sloty[s.id] ? 'checked' : ''}><span>${s.ikona} ${esc(s.nazwa)}</span></label>`).join('')}</div>
        </fieldset>
        <fieldset class="odstep"><legend>Pierwszy dzień tygodnia</legend>
          <div class="chipy">
            <label class="chip"><input type="radio" name="pierwszy" data-pole="pierwszyDzien" value="1" ${u.pierwszyDzien === 1 ? 'checked' : ''}><span>poniedziałek</span></label>
            <label class="chip"><input type="radio" name="pierwszy" data-pole="pierwszyDzien" value="0" ${u.pierwszyDzien === 0 ? 'checked' : ''}><span>niedziela</span></label>
          </div>
        </fieldset>
      </section>

      <section class="karta-ustawien">
        <h2>Domyślne filtry diet</h2>
        <p class="podpowiedz">Włączane automatycznie w wyszukiwarce i przy losowaniu.</p>
        <div class="chipy">${DIETY.map((d) => `<label class="chip"><input type="checkbox" data-pole="dieta-domyslna" value="${d.id}" ${u.dieta[d.id] ? 'checked' : ''}><span>${d.ikona} ${esc(d.nazwa)}</span></label>`).join('')}</div>
      </section>

      <section class="karta-ustawien">
        <h2>Składniki, których nie lubię</h2>
        <p class="podpowiedz">Przepisy z tymi składnikami ukryjesz filtrem „bez składników, których nie lubię”. Wpisanie „cebula” wyklucza też „czerwona cebula”.</p>
        ${htmlListyTagow(u.wykluczone, 'wykluczone', 'Wykluczone składniki')}
        <form class="dodaj-tag" data-rola="wykluczone">
          <label for="nowe-wykluczone" class="sr-only">Dodaj nielubiany składnik</label>
          <input id="nowe-wykluczone" name="tag" list="ustawienia-skladniki" placeholder="np. kolendra" autocomplete="off">
          <button type="submit" class="przycisk">Dodaj</button>
        </form>
      </section>

      <section class="karta-ustawien">
        <h2>Spiżarnia – mam w domu</h2>
        <p class="podpowiedz">Produkty, które zwykle masz. Nie trafiają na główną listę zakupów.</p>
        ${htmlListyTagow(u.spizarnia, 'spizarnia', 'Produkty w spiżarni')}
        <form class="dodaj-tag" data-rola="spizarnia">
          <label for="nowa-spizarnia" class="sr-only">Dodaj produkt do spiżarni</label>
          <input id="nowa-spizarnia" name="tag" list="ustawienia-skladniki" placeholder="np. kmin rzymski" autocomplete="off">
          <button type="submit" class="przycisk">Dodaj</button>
        </form>
        <fieldset class="odstep"><legend>Na liście zakupów</legend>
          <div class="chipy">
            <label class="chip"><input type="radio" name="spiz-tryb" data-pole="spizarniaTryb" value="osobno" ${u.spizarniaTryb === 'osobno' ? 'checked' : ''}><span>pokaż osobno jako „Sprawdź, czy masz”</span></label>
            <label class="chip"><input type="radio" name="spiz-tryb" data-pole="spizarniaTryb" value="ukryj" ${u.spizarniaTryb === 'ukryj' ? 'checked' : ''}><span>pomiń całkiem</span></label>
          </div>
        </fieldset>
      </section>

      <section class="karta-ustawien">
        <h2>Kopia zapasowa</h2>
        <p class="podpowiedz">Plan, porcje, ulubione, własne przepisy i ustawienia w jednym pliku JSON – np. do przeniesienia na inne urządzenie.</p>
        <div class="rzad-przyciskow">
          <button type="button" class="przycisk" data-akcja="eksport"><span aria-hidden="true">⬇</span> Eksportuj do pliku</button>
          <label class="przycisk plik"><span aria-hidden="true">⬆</span> Importuj z pliku<input type="file" accept="application/json,.json" data-pole="import" class="sr-only"></label>
        </div>
      </section>

      <section class="karta-ustawien strefa-zagrozenia">
        <h2>Reset</h2>
        <p class="podpowiedz">Usuwa plan, własne przepisy, ulubione i ustawienia z tej przeglądarki.</p>
        <button type="button" class="przycisk niebezpieczny" data-akcja="reset">Wyczyść wszystkie dane</button>
      </section>
    </div>
    <datalist id="ustawienia-skladniki">${[...katalog.keys()].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <p class="stopka">Baza: ${ileSlownie(baza.length, 'przepis')} · Planer posiłków działa offline po pierwszym wczytaniu.</p>`;
}

function eksportuj() {
  const dane = JSON.stringify({ aplikacja: 'planer-posilkow', eksport: new Date().toISOString(), ...stan }, null, 2);
  const blob = new Blob([dane], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `planer-posilkow-${kluczDaty(new Date())}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Zapisano plik z kopią zapasową.');
}

async function importuj(plik) {
  let dane;
  try {
    dane = JSON.parse(await plik.text());
  } catch (e) {
    toast('Ten plik nie jest poprawnym plikiem JSON.');
    return;
  }
  if (!dane || typeof dane !== 'object' || (!dane.plan && !dane.ustawienia)) {
    toast('Plik nie wygląda na kopię planera posiłków.');
    return;
  }
  const ok = await potwierdz({
    tytul: 'Zaimportować dane?',
    tekst: 'Obecny plan, ustawienia i własne przepisy zostaną zastąpione danymi z pliku. Możesz to cofnąć przez kilka sekund.',
    przycisk: 'Importuj',
  });
  if (!ok) return;
  zmien(() => { stan = scalStan(dane); }, 'Zaimportowano dane.', { przepisy: true });
  ui.filtr = nowyFiltr();
  ui.tydzien = poczatekTygodnia(ui.tydzien, stan.ustawienia.pierwszyDzien);
  render();
}

async function resetuj() {
  const ok = await potwierdz({
    tytul: 'Wyczyścić wszystkie dane?',
    tekst: 'Plan, własne przepisy, ulubione, spiżarnia i ustawienia wrócą do stanu początkowego.',
    przycisk: 'Wyczyść wszystko',
    niebezpieczny: true,
  });
  if (!ok) return;
  zmien(() => { stan = domyslnyStan(); }, 'Wyczyszczono wszystkie dane.', { przepisy: true });
  ui.filtr = nowyFiltr();
  render();
}

// ===================== zdarzenia =====================

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-akcja]');
  if (!el || el.disabled) return;
  const a = el.dataset.akcja;
  const { uid, id, data, slot, klucz } = el.dataset;
  switch (a) {
    case 'zamknij-dialog': zamknijDialog(); break;
    case 'tydzien': {
      const n = Number(id);
      ui.tydzien = n === 0 ? poczatekTygodnia(new Date(), stan.ustawienia.pierwszyDzien) : dodajDni(ui.tydzien, 7 * n);
      render();
      break;
    }
    case 'wylosuj': wylosuj(); break;
    case 'wyczysc-tydzien': wyczyscTydzien(); break;
    case 'dodaj': otworzWybor({ tryb: 'dodaj', data, slot }); break;
    case 'menu-dania': menuDania(uid); break;
    case 'szczegoly-dania': {
      const g = znajdzDanie(stan.plan, uid);
      if (g && mapa.has(g.danie.przepisId)) otworzPrzepis(g.danie.przepisId, { porcje: g.danie.porcje, uid });
      else menuDania(uid);
      break;
    }
    case 'porcje': {
      const g = znajdzDanie(stan.plan, uid);
      if (g) zmien(() => { stan.plan = ustawPorcje(stan.plan, uid, g.danie.porcje + Number(id)); });
      break;
    }
    case 'zakladka': {
      const f = el.closest('[data-kontekst="wybor"]') ? wybor?.filtr : ui.filtr;
      if (!f) break;
      f.zakladka = id;
      if (f === ui.filtr) render(); else odswiezWybor();
      break;
    }
    case 'filtry-reset': {
      const wDialogu = !!el.closest('[data-kontekst="wybor"]');
      if (wDialogu && wybor) {
        wybor.filtr = { ...nowyFiltr(), dieta: { wege: false, weganskie: false, bezglutenowe: false, bezlaktozy: false }, bezNielubianych: false, posilek: '' };
        przerysujFiltry($('.filtry-kontener', dialog), wybor.filtr, 'wybor');
        odswiezWybor();
      } else {
        ui.filtr = { ...nowyFiltr(), dieta: { wege: false, weganskie: false, bezglutenowe: false, bezlaktozy: false }, bezNielubianych: false };
        przerysujFiltry($('#widok-przepisy .filtry-kontener'), ui.filtr, 'glowny');
        render();
      }
      break;
    }
    case 'ulubione': przelaczUlubione(id); break;
    case 'przepis': otworzPrzepis(id); break;
    case 'wybierz': wybierzPrzepis(id); break;
    case 'nowy-przepis': otworzFormularzPrzepisu(); break;
    case 'kopiuj': {
      const ok = await kopiujTekst(tekstListy());
      toast(ok ? 'Skopiowano listę – wklej ją w SMS-ie lub komunikatorze.' : 'Nie udało się skopiować listy.');
      break;
    }
    case 'drukuj': window.print(); break;
    case 'udostepnij': {
      try {
        await navigator.share({ title: 'Lista zakupów', text: tekstListy() });
      } catch (err) {
        if (err && err.name !== 'AbortError') toast('Nie udało się udostępnić listy.');
      }
      break;
    }
    case 'pokaz-dania': {
      if (ui.rozwiniete.has(klucz)) ui.rozwiniete.delete(klucz); else ui.rozwiniete.add(klucz);
      const otw = ui.rozwiniete.has(klucz);
      el.setAttribute('aria-expanded', String(otw));
      document.getElementById(el.getAttribute('aria-controls')).hidden = !otw;
      break;
    }
    case 'zakres-tydzien': ui.zakres = { od: 0, do: 6 }; render(); break;
    case 'odznacz-wszystkie': {
      zmien(() => {
        delete stan.kupione[kluczTygodnia()];
        stan.reczne = stan.reczne.map((r) => ({ ...r, kupione: false }));
      }, 'Odznaczono wszystkie pozycje.');
      break;
    }
    case 'usun-reczne': {
      const r = stan.reczne.find((x) => x.id === id);
      zmien(() => { stan.reczne = stan.reczne.filter((x) => x.id !== id); }, `Usunięto: ${r?.nazwa}`);
      break;
    }
    case 'osoby': zmien(() => { stan.ustawienia.osoby = ograniczPorcje(stan.ustawienia.osoby + Number(id)); }); break;
    case 'wykluczone-usun':
    case 'spizarnia-usun': {
      const pole = a.startsWith('wykluczone') ? 'wykluczone' : 'spizarnia';
      const t = stan.ustawienia[pole][Number(id)];
      zmien(() => { stan.ustawienia[pole] = stan.ustawienia[pole].filter((_, i) => i !== Number(id)); }, `Usunięto: ${t}`);
      if (pole === 'wykluczone' && !stan.ustawienia.wykluczone.length) ui.filtr.bezNielubianych = false;
      break;
    }
    case 'eksport': eksportuj(); break;
    case 'reset': resetuj(); break;
    default: break;
  }
});

// zmiana pól (filtry, porcje, kupione, ustawienia)
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.akcja === 'kupione') { przelaczKupione(el.dataset.klucz, el.checked); return; }
  if (el.dataset.akcja === 'kupione-reczne') {
    stan.reczne = stan.reczne.map((r) => (r.id === el.dataset.id ? { ...r, kupione: el.checked } : r));
    zapisz();
    render();
    return;
  }
  const pole = el.dataset.pole;
  if (!pole) return;
  const filtrowy = el.closest('[data-kontekst]');
  if (filtrowy && pole !== 'tekst') {
    const f = filtrowy.dataset.kontekst === 'wybor' ? wybor?.filtr : ui.filtr;
    if (f && zmienFiltr(f, el)) {
      if (f === ui.filtr) render(); else odswiezWybor();
    }
    return;
  }
  const u = stan.ustawienia;
  switch (pole) {
    case 'porcje': zmien(() => { stan.plan = ustawPorcje(stan.plan, el.dataset.uid, el.value); }); break;
    case 'zakres-od': ui.zakres.od = Number(el.value); ui.zakres.do = Math.max(ui.zakres.do, ui.zakres.od); render(); break;
    case 'zakres-do': ui.zakres.do = Math.max(Number(el.value), ui.zakres.od); render(); break;
    case 'osoby': zmien(() => { u.osoby = ograniczPorcje(el.value); }); break;
    case 'slot': {
      const nowe = { ...u.sloty, [el.value]: el.checked };
      if (!Object.values(nowe).some(Boolean)) { el.checked = true; toast('Zostaw włączony przynajmniej jeden posiłek.'); break; }
      zmien(() => { u.sloty = nowe; });
      break;
    }
    case 'pierwszyDzien':
      zmien(() => { u.pierwszyDzien = Number(el.value); });
      ui.tydzien = poczatekTygodnia(ui.tydzien, u.pierwszyDzien);
      break;
    case 'dieta-domyslna':
      zmien(() => { u.dieta = { ...u.dieta, [el.value]: el.checked }; });
      ui.filtr.dieta = { ...ui.filtr.dieta, [el.value]: el.checked };
      break;
    case 'spizarniaTryb': zmien(() => { u.spizarniaTryb = el.value; }); break;
    case 'import': if (el.files[0]) importuj(el.files[0]); el.value = ''; break;
    default: break;
  }
});

// wyszukiwarka – na bieżąco, bez przerysowywania pola
let opoznienie;
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.pole !== 'tekst') return;
  const kont = el.closest('[data-kontekst]');
  const f = kont?.dataset.kontekst === 'wybor' ? wybor?.filtr : ui.filtr;
  if (!f) return;
  f.tekst = el.value;
  clearTimeout(opoznienie);
  opoznienie = setTimeout(() => {
    if (f === ui.filtr) $('[data-wyniki="glowny"]').innerHTML = htmlWynikow(ui.filtr, 'lista');
    else odswiezWybor();
  }, 120);
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  const rola = form.dataset.rola;
  if (rola === 'dodaj-reczne') {
    e.preventDefault();
    const nazwa = String(new FormData(form).get('nazwa') || '').trim();
    if (!nazwa) return;
    stan.reczne = [...stan.reczne, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nazwa, kupione: false }];
    zapisz();
    render();
    $('#nowa-pozycja')?.focus();
  } else if (rola === 'wykluczone' || rola === 'spizarnia') {
    e.preventDefault();
    const t = String(new FormData(form).get('tag') || '').trim().toLowerCase();
    if (!t) return;
    const lista = stan.ustawienia[rola];
    if (lista.map(normalizuj).includes(normalizuj(t))) { toast('Ten produkt już jest na liście.'); return; }
    zmien(() => { stan.ustawienia[rola] = [...lista, t]; });
    if (rola === 'wykluczone') ui.filtr.bezNielubianych = true;
    $(rola === 'wykluczone' ? '#nowe-wykluczone' : '#nowa-spizarnia')?.focus();
  }
});

// zwijanie działów listy zakupów – zapamiętane w sesji
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDetailsElement) || !d.dataset.dzial) return;
  if (d.open) ui.zwiniete.delete(d.dataset.dzial); else ui.zwiniete.add(d.dataset.dzial);
}, true);

// przeciąganie dań między dniami i slotami (desktop)
let przeciagane = null;
document.addEventListener('dragstart', (e) => {
  const li = e.target.closest?.('.danie[data-uid]');
  if (!li) return;
  przeciagane = li.dataset.uid;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', przeciagane);
  li.classList.add('przeciagane');
});
document.addEventListener('dragend', () => {
  przeciagane = null;
  $$('.przeciagane, .nad-strefa').forEach((x) => x.classList.remove('przeciagane', 'nad-strefa'));
});
document.addEventListener('dragover', (e) => {
  const strefa = e.target.closest?.('[data-strefa]');
  if (!strefa || !przeciagane) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  $$('.nad-strefa').forEach((x) => x !== strefa && x.classList.remove('nad-strefa'));
  strefa.classList.add('nad-strefa');
});
document.addEventListener('drop', (e) => {
  const strefa = e.target.closest?.('[data-strefa]');
  if (!strefa || !przeciagane) return;
  e.preventDefault();
  const [data, slot] = strefa.dataset.strefa.split('|');
  const uid = przeciagane;
  przeciagane = null;
  przenies(uid, data, slot);
});

// druk: rozwiń wszystkie działy
window.addEventListener('beforeprint', () => $$('#widok-zakupy details').forEach((d) => { d.dataset.byloOtwarte = d.open; d.open = true; }));
window.addEventListener('afterprint', () => $$('#widok-zakupy details').forEach((d) => { d.open = d.dataset.byloOtwarte === 'true'; }));

// zmiana danych w innej karcie przeglądarki
window.addEventListener('storage', (e) => {
  if (e.key !== KLUCZ) return;
  stan = scalStan(magazyn.czytaj());
  odswiezPrzepisy();
  render();
});

// ===================== start =====================

async function start() {
  ui.filtr = nowyFiltr();
  try {
    baza = await ladujPrzepisy('data/przepisy.json');
  } catch (e) {
    $('#ladowanie').innerHTML = `Nie udało się wczytać bazy przepisów. Uruchom stronę przez serwer (np. <code>python3 -m http.server</code>) i odśwież.<br><small>${esc(e.message)}</small>`;
    return;
  }
  odswiezPrzepisy();
  $('#ladowanie').remove();
  ustawWidokZHash(false);
  if (!magazyn.dostepny) toast('Przeglądarka blokuje zapis danych – plan nie zostanie zapamiętany.');
}

start();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline niedostępny – aplikacja działa dalej */ });
  });
}

// eksport do debugowania w konsoli
window.planer = { get stan() { return stan; }, get przepisy() { return przepisy; }, JEDNOSTKI, zKlucza };
