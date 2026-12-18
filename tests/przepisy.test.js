import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walidujPrzepis, filtruj, ID_DZIALOW, POSILKI, normalizuj, nowyIdWlasny } from '../js/przepisy.js';
import { JEDNOSTKI } from '../js/jednostki.js';

const BAZA = JSON.parse(readFileSync(new URL('../data/przepisy.json', import.meta.url), 'utf8'));

test('baza ma co najmniej 60 przepisów', () => {
  assert.ok(Array.isArray(BAZA));
  assert.ok(BAZA.length >= 60, `jest ${BAZA.length}`);
});

test('każdy przepis ma wymagane pola, poprawne działy i jednostki', () => {
  for (const p of BAZA) {
    const bledy = walidujPrzepis(p);
    assert.deepEqual(bledy, [], `${p.id}: ${bledy.join('; ')}`);
    for (const s of p.skladniki) {
      assert.ok(ID_DZIALOW.includes(s.dzial), `${p.id}/${s.nazwa}: dział ${s.dzial}`);
      assert.ok(s.jednostka in JEDNOSTKI, `${p.id}/${s.nazwa}: jednostka ${s.jednostka}`);
    }
  }
});

test('identyfikatory są unikalne', () => {
  const ids = BAZA.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('ten sam składnik ma zawsze tę samą nazwę i dział', () => {
  const dzialy = new Map();
  const pisownia = new Map();
  for (const p of BAZA) {
    for (const s of p.skladniki) {
      const k = normalizuj(s.nazwa);
      if (pisownia.has(k)) assert.equal(s.nazwa, pisownia.get(k), `różna pisownia: ${s.nazwa} / ${pisownia.get(k)}`);
      else pisownia.set(k, s.nazwa);
      if (dzialy.has(s.nazwa)) assert.equal(s.dzial, dzialy.get(s.nazwa), `${s.nazwa} w dwóch działach`);
      else dzialy.set(s.nazwa, s.dzial);
      assert.equal(s.nazwa, s.nazwa.trim().toLowerCase().replace(/\s+/g, ' '), `${s.nazwa}: małe litery, bez podwójnych spacji`);
    }
  }
});

test('przepisy z różnych kuchni i wszystkie typy posiłków', () => {
  const kuchnie = new Set(BAZA.map((p) => p.kuchnia));
  for (const k of ['polska', 'włoska', 'chińska', 'japońska', 'tajska', 'koreańska', 'indyjska', 'meksykańska', 'francuska', 'amerykańska']) {
    assert.ok(kuchnie.has(k), `brak kuchni ${k}`);
  }
  assert.ok(kuchnie.has('śródziemnomorska') || kuchnie.has('bliskowschodnia'));
  for (const m of POSILKI) {
    const n = BAZA.filter((p) => p.posilek.includes(m)).length;
    assert.ok(n >= 7, `za mało przepisów typu ${m}: ${n} (potrzeba 7 na tydzień)`);
  }
  assert.ok(BAZA.filter((p) => p.dieta.wege).length >= 15);
  assert.ok(BAZA.filter((p) => p.dieta.weganskie).length >= 10);
});

test('diety są spójne: wegańskie ⇒ wegetariańskie i bez laktozy', () => {
  for (const p of BAZA) {
    if (p.dieta.weganskie) {
      assert.ok(p.dieta.wege, `${p.id}`);
      assert.ok(p.dieta.bezlaktozy, `${p.id}`);
    }
  }
});

test('wyszukiwanie po nazwie i składniku, bez polskich znaków', () => {
  assert.ok(filtruj(BAZA, { tekst: 'zurek' }).length === 0);
  assert.ok(filtruj(BAZA, { tekst: 'losos' }).some((p) => p.id === 'losos-teriyaki'));
  const zCiecierzyca = filtruj(BAZA, { tekst: 'ciecierzyca' });
  assert.ok(zCiecierzyca.length >= 3);
  assert.ok(zCiecierzyca.every((p) => p.nazwa.toLowerCase().includes('ciecierzy') || p.skladniki.some((s) => s.nazwa.includes('ciecierzyca'))));
});

test('filtry: kuchnie, posiłek, dieta, czas, trudność, wykluczone, ulubione', () => {
  const r = filtruj(BAZA, { kuchnie: ['włoska', 'polska'], posilek: 'śniadanie' });
  assert.ok(r.length > 0 && r.every((p) => ['włoska', 'polska'].includes(p.kuchnia) && p.posilek.includes('śniadanie')));
  assert.ok(filtruj(BAZA, { dieta: { bezglutenowe: true, weganskie: true } }).every((p) => p.dieta.bezglutenowe && p.dieta.weganskie));
  assert.ok(filtruj(BAZA, { maxCzas: 20 }).every((p) => p.czasMin <= 20));
  assert.ok(filtruj(BAZA, { trudnosc: 'trudne' }).every((p) => p.trudnosc === 'trudne'));
  assert.ok(filtruj(BAZA, { wykluczone: ['cebula'] }).every((p) => !p.skladniki.some((s) => s.nazwa.includes('cebula'))));
  assert.ok(filtruj(BAZA, { wykluczone: ['ser'] }).some((p) => p.skladniki.some((s) => s.nazwa === 'seler korzeń')), '„ser” nie wyklucza selera');
  assert.deepEqual(filtruj(BAZA, { tylkoUlubione: true, ulubione: ['bigos'] }).map((p) => p.id), ['bigos']);
});

test('walidacja odrzuca błędne przepisy, a id własnych są unikalne', () => {
  assert.ok(walidujPrzepis({}).length > 5);
  const zly = { ...BAZA[0], skladniki: [{ nazwa: 'x', ilosc: 1, jednostka: 'wiadro', dzial: 'kosmos' }] };
  const bledy = walidujPrzepis(zly);
  assert.ok(bledy.some((b) => b.includes('jednostka')));
  assert.ok(bledy.some((b) => b.includes('dzial')));
  assert.equal(nowyIdWlasny('Zupa ogórkowa'), 'moj-zupa-ogorkowa');
  assert.equal(nowyIdWlasny('Zupa ogórkowa', new Set(['moj-zupa-ogorkowa'])), 'moj-zupa-ogorkowa-2');
});
