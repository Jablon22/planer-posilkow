import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skaluj, odmiana, formatujIlosc, sumuj, formatujSume, liczba, formatujCzas, ileSlownie } from '../js/jednostki.js';

const SZTUKI = ['sztuka', 'sztuki', 'sztuk', 'sztuki'];

test('skalowanie porcji: ilość × (porcje / porcjeBazowe)', () => {
  assert.equal(skaluj(400, 4, 4), 400);
  assert.equal(skaluj(400, 2, 4), 200);
  assert.equal(skaluj(400, 6, 4), 600);
  assert.equal(skaluj(1, 3, 2), 1.5);
  assert.equal(skaluj(100, 5, 0), 100, 'brak porcji bazowych nie dzieli przez zero');
});

test('polska odmiana liczebników', () => {
  assert.equal(odmiana(1, SZTUKI), 'sztuka');
  assert.equal(odmiana(2, SZTUKI), 'sztuki');
  assert.equal(odmiana(4, SZTUKI), 'sztuki');
  assert.equal(odmiana(5, SZTUKI), 'sztuk');
  assert.equal(odmiana(11, SZTUKI), 'sztuk');
  assert.equal(odmiana(12, SZTUKI), 'sztuk');
  assert.equal(odmiana(14, SZTUKI), 'sztuk');
  assert.equal(odmiana(21, SZTUKI), 'sztuk');
  assert.equal(odmiana(22, SZTUKI), 'sztuki');
  assert.equal(odmiana(25, SZTUKI), 'sztuk');
  assert.equal(odmiana(102, SZTUKI), 'sztuki');
  assert.equal(odmiana(112, SZTUKI), 'sztuk');
  assert.equal(odmiana(0, SZTUKI), 'sztuk');
  assert.equal(odmiana(1.5, SZTUKI), 'sztuki', 'ułamki w dopełniaczu l.p.');
  assert.equal(odmiana(2.5, ['ząbek', 'ząbki', 'ząbków', 'ząbka']), 'ząbka');
});

test('liczby z przecinkiem dziesiętnym', () => {
  assert.equal(liczba(1.5), '1,5');
  assert.equal(liczba(2), '2');
  assert.equal(liczba(0.333333), '0,33');
});

test('formatowanie masy i objętości', () => {
  assert.equal(formatujIlosc(1500, 'g'), '1,5 kg');
  assert.equal(formatujIlosc(1000, 'g'), '1 kg');
  assert.equal(formatujIlosc(400, 'g'), '400 g');
  assert.equal(formatujIlosc(333.33, 'g'), '330 g', 'zaokrąglenie do 10 g');
  assert.equal(formatujIlosc(42, 'g'), '40 g', 'zaokrąglenie do 5 g');
  assert.equal(formatujIlosc(7.4, 'g'), '7 g');
  assert.equal(formatujIlosc(1.234, 'kg'), '1,25 kg');
  assert.equal(formatujIlosc(750, 'ml'), '750 ml');
  assert.equal(formatujIlosc(2.25, 'l'), '2,25 l');
  assert.equal(formatujIlosc(1200, 'ml'), '1,2 l');
});

test('formatowanie sztuk i łyżek z odmianą', () => {
  assert.equal(formatujIlosc(1, 'szt.'), '1 sztuka');
  assert.equal(formatujIlosc(2, 'szt.'), '2 sztuki');
  assert.equal(formatujIlosc(5, 'szt.'), '5 sztuk');
  assert.equal(formatujIlosc(1.2, 'szt.'), '1,5 sztuki', 'poniżej 2 sztuk zaokrąglenie w górę do połówek');
  assert.equal(formatujIlosc(12.33, 'ząbek'), '13 ząbków', 'od 2 sztuk zaokrąglenie w górę do pełnych');
  assert.equal(formatujIlosc(2, 'szt.'), '2 sztuki');
  assert.equal(formatujIlosc(3, 'ząbek'), '3 ząbki');
  assert.equal(formatujIlosc(6, 'ząbek'), '6 ząbków');
  assert.equal(formatujIlosc(1, 'puszka'), '1 puszka');
  assert.equal(formatujIlosc(5, 'puszka'), '5 puszek');
  assert.equal(formatujIlosc(0.5, 'pęczek'), '0,5 pęczka');
  assert.equal(formatujIlosc(2, 'łyżka'), '2 łyżki');
  assert.equal(formatujIlosc(5, 'łyżeczka'), '5 łyżeczek');
  assert.equal(formatujIlosc(0, 'g'), 'do smaku');
});

test('agregacja: g + kg', () => {
  assert.deepEqual(sumuj([{ ilosc: 500, jednostka: 'g' }, { ilosc: 1, jednostka: 'kg' }]), [{ ilosc: 1.5, jednostka: 'kg' }]);
  assert.deepEqual(sumuj([{ ilosc: 200, jednostka: 'g' }, { ilosc: 300, jednostka: 'g' }]), [{ ilosc: 500, jednostka: 'g' }]);
  assert.equal(formatujSume([{ ilosc: 750, jednostka: 'g' }, { ilosc: 0.75, jednostka: 'kg' }]), '1,5 kg');
});

test('agregacja: ml + l', () => {
  assert.deepEqual(sumuj([{ ilosc: 300, jednostka: 'ml' }, { ilosc: 0.75, jednostka: 'l' }]), [{ ilosc: 1.05, jednostka: 'l' }]);
  assert.equal(formatujSume([{ ilosc: 250, jednostka: 'ml' }, { ilosc: 250, jednostka: 'ml' }]), '500 ml');
});

test('agregacja: łyżki i łyżeczki – z płynem do ml, bez płynu w łyżkach', () => {
  // 2 łyżki (30 ml) + 100 ml = 130 ml
  assert.deepEqual(sumuj([{ ilosc: 2, jednostka: 'łyżka' }, { ilosc: 100, jednostka: 'ml' }]), [{ ilosc: 130, jednostka: 'ml' }]);
  // 1 łyżka + 3 łyżeczki = 30 ml = 2 łyżki
  assert.deepEqual(sumuj([{ ilosc: 1, jednostka: 'łyżka' }, { ilosc: 3, jednostka: 'łyżeczka' }]), [{ ilosc: 2, jednostka: 'łyżka' }]);
  // same łyżeczki poniżej łyżki zostają w łyżeczkach
  assert.deepEqual(sumuj([{ ilosc: 1, jednostka: 'łyżeczka' }, { ilosc: 1, jednostka: 'łyżeczka' }]), [{ ilosc: 2, jednostka: 'łyżeczka' }]);
  assert.equal(formatujSume([{ ilosc: 3, jednostka: 'łyżka' }, { ilosc: 0.5, jednostka: 'l' }]), '550 ml', '45 ml + 500 ml = 545 ml, zaokrąglone do 10 ml');
});

test('agregacja: jednostki nieprzeliczalne nie mieszają się z wagą', () => {
  const wynik = sumuj([
    { ilosc: 2, jednostka: 'szt.' },
    { ilosc: 300, jednostka: 'g' },
    { ilosc: 1, jednostka: 'szt.' },
    { ilosc: 1, jednostka: 'puszka' },
    { ilosc: 2, jednostka: 'ząbek' },
    { ilosc: 3, jednostka: 'ząbek' },
  ]);
  assert.deepEqual(wynik, [
    { ilosc: 300, jednostka: 'g' },
    { ilosc: 3, jednostka: 'szt.' },
    { ilosc: 1, jednostka: 'puszka' },
    { ilosc: 5, jednostka: 'ząbek' },
  ]);
  assert.equal(formatujSume([{ ilosc: 1, jednostka: 'puszka' }, { ilosc: 400, jednostka: 'g' }]), '400 g + 1 puszka');
});

test('czas i podpisy z liczebnikami', () => {
  assert.equal(formatujCzas(45), '45 min');
  assert.equal(formatujCzas(60), '1 godz.');
  assert.equal(formatujCzas(150), '2 godz. 30 min');
  assert.equal(ileSlownie(1, 'porcja'), '1 porcja');
  assert.equal(ileSlownie(3, 'porcja'), '3 porcje');
  assert.equal(ileSlownie(6, 'porcja'), '6 porcji');
  assert.equal(ileSlownie(22, 'posilek'), '22 posiłki');
  assert.equal(ileSlownie(5, 'danie'), '5 dań');
});
