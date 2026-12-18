import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  wylosujReszte, dodajDanie, usunDanie, przeniesDanie, ustawPorcje, zamienDanie, wyczyscDni,
  poczatekTygodnia, dniTygodnia, kluczDaty, podsumowanie, wpisyWDniach, znajdzDanie,
} from '../js/planer.js';

const BAZA = JSON.parse(readFileSync(new URL('../data/przepisy.json', import.meta.url), 'utf8'));
const MAPA = new Map(BAZA.map((p) => [p.id, p]));
const DNI = dniTygodnia(new Date(2026, 11, 14));
const SLOTY = ['śniadanie', 'obiad', 'kolacja'];

/** Deterministyczny generator liczb losowych (mulberry32). */
function ziarno(s) {
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('daty tygodnia: poniedziałek lub niedziela jako pierwszy dzień', () => {
  const czwartek = new Date(2026, 11, 17);
  assert.equal(kluczDaty(poczatekTygodnia(czwartek, 1)), '2026-12-14');
  assert.equal(kluczDaty(poczatekTygodnia(czwartek, 0)), '2026-12-13');
  assert.equal(kluczDaty(poczatekTygodnia(new Date(2026, 11, 20), 1)), '2026-12-14', 'niedziela należy do tygodnia od poniedziałku');
  assert.deepEqual(dniTygodnia(new Date(2026, 11, 28)), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
});

test('operacje na planie nie zmieniają oryginału', () => {
  const pusty = {};
  const p1 = dodajDanie(pusty, DNI[0], 'obiad', 'bigos', 4, 'x');
  assert.deepEqual(pusty, {});
  const p2 = dodajDanie(p1, DNI[0], 'obiad', 'rosol-z-kurczaka', 4, 'y');
  assert.equal(p2[DNI[0]].obiad.length, 2, 'kilka dań w jednym slocie');
  assert.equal(p1[DNI[0]].obiad.length, 1);
  const p3 = ustawPorcje(p2, 'x', 7);
  assert.equal(znajdzDanie(p3, 'x').danie.porcje, 7);
  assert.equal(znajdzDanie(p2, 'x').danie.porcje, 4);
  assert.equal(znajdzDanie(ustawPorcje(p2, 'x', 0), 'x').danie.porcje, 1, 'porcje co najmniej 1');
  assert.equal(znajdzDanie(zamienDanie(p2, 'y', 'dal-z-czerwonej-soczewicy'), 'y').danie.przepisId, 'dal-z-czerwonej-soczewicy');
  const p4 = przeniesDanie(p2, 'y', DNI[3], 'kolacja');
  assert.equal(p4[DNI[0]].obiad.length, 1);
  assert.equal(p4[DNI[3]].kolacja[0].uid, 'y');
  const p5 = usunDanie(usunDanie(p4, 'x'), 'y');
  assert.deepEqual(p5, {}, 'puste dni i sloty są sprzątane');
  assert.deepEqual(wyczyscDni(p2, DNI), {});
});

test('losowanie wypełnia puste sloty bez powtórzeń w tygodniu', () => {
  let plan = dodajDanie({}, DNI[2], 'obiad', 'bigos', 4, 'stały');
  const { plan: nowy, dodane, puste } = wylosujReszte(plan, DNI, SLOTY, BAZA, { porcje: 3, losuj: ziarno(1) });
  assert.equal(dodane, 7 * 3 - 1);
  assert.equal(puste, 0);
  const wpisy = wpisyWDniach(nowy, DNI);
  const ids = wpisy.map((w) => w.przepisId);
  assert.equal(new Set(ids).size, ids.length, 'brak powtórzeń');
  assert.equal(nowy[DNI[2]].obiad[0].przepisId, 'bigos', 'istniejące danie zostaje');
  assert.ok(wpisy.filter((w) => w.uid !== 'stały').every((w) => w.porcje === 3));
});

test('losowanie respektuje typ posiłku (śniadania tylko śniadaniowe)', () => {
  for (let s = 1; s <= 20; s++) {
    const { plan } = wylosujReszte({}, DNI, SLOTY, BAZA, { losuj: ziarno(s) });
    for (const w of wpisyWDniach(plan, DNI)) {
      assert.ok(MAPA.get(w.przepisId).posilek.includes(w.slot), `${w.przepisId} w slocie ${w.slot}`);
    }
  }
});

test('losowanie respektuje filtry diety, czasu i wykluczonych składników', () => {
  const { plan } = wylosujReszte({}, DNI, ['obiad'], BAZA, {
    filtr: { dieta: { wege: true }, maxCzas: 45, wykluczone: ['cebula'] },
    losuj: ziarno(7),
  });
  const wpisy = wpisyWDniach(plan, DNI);
  assert.ok(wpisy.length > 0);
  for (const w of wpisy) {
    const p = MAPA.get(w.przepisId);
    assert.ok(p.dieta.wege, `${p.id} nie jest wege`);
    assert.ok(p.czasMin <= 45, `${p.id} trwa za długo`);
    assert.ok(!p.skladniki.some((s) => s.nazwa.includes('cebula')), `${p.id} zawiera cebulę`);
  }
});

test('losowanie respektuje wybrane kuchnie i zgłasza brakujące sloty', () => {
  const { plan, dodane, puste } = wylosujReszte({}, DNI, ['obiad'], BAZA, { filtr: { kuchnie: ['koreańska'] }, losuj: ziarno(3) });
  assert.equal(dodane, 3, 'są tylko 3 koreańskie dania obiadowe');
  assert.equal(puste, 4);
  assert.ok(wpisyWDniach(plan, DNI).every((w) => MAPA.get(w.przepisId).kuchnia === 'koreańska'));
});

test('losowanie różnicuje kuchnie', () => {
  const { plan } = wylosujReszte({}, DNI, ['obiad', 'kolacja'], BAZA, { losuj: ziarno(11) });
  const kuchnie = {};
  for (const w of wpisyWDniach(plan, DNI)) {
    const k = MAPA.get(w.przepisId).kuchnia;
    kuchnie[k] = (kuchnie[k] || 0) + 1;
  }
  // 14 dań, 12 kuchni: żadna nie powinna wystąpić więcej niż 2 razy
  assert.ok(Object.values(kuchnie).every((n) => n <= 2), JSON.stringify(kuchnie));
  assert.ok(Object.keys(kuchnie).length >= 10);
});

test('przekąski losowane tylko z przepisów oznaczonych jako przekąska', () => {
  const { plan, puste } = wylosujReszte({}, DNI, ['przekąska'], BAZA, { losuj: ziarno(5) });
  assert.equal(puste, 0);
  assert.ok(wpisyWDniach(plan, DNI).every((w) => MAPA.get(w.przepisId).posilek.includes('przekąska')));
});

test('podsumowanie tygodnia', () => {
  let p = dodajDanie({}, DNI[0], 'obiad', 'bigos', 4, 'a');
  p = dodajDanie(p, DNI[0], 'obiad', 'zupa-pomidorowa', 4, 'b');
  p = dodajDanie(p, DNI[1], 'śniadanie', 'jajecznica-ze-szczypiorkiem', 2, 'c');
  const s = podsumowanie(p, DNI, BAZA);
  assert.equal(s.posilki, 2);
  assert.equal(s.dania, 3);
  assert.equal(s.czas, MAPA.get('bigos').czasMin + MAPA.get('zupa-pomidorowa').czasMin + MAPA.get('jajecznica-ze-szczypiorkiem').czasMin);
  assert.deepEqual(s.kuchnie, { polska: 3 });
});
