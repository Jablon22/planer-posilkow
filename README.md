# 🌶️ Planer posiłków na tydzień

Aplikacja webowa do planowania posiłków na 7 dni, która z gotowego planu robi listę zakupów pogrupowaną według działów w sklepie. Działa w przeglądarce, także na telefonie i offline. Nie potrzebuje konta ani serwera.

**Strona:** https://jablon22.github.io/planer-posilkow/

## Co potrafi

| Widok | Funkcje |
|---|---|
| **Plan** | Siatka 7 dni z datami i nawigacją między tygodniami. Sloty: śniadanie, obiad, kolacja i opcjonalnie przekąska, a w jednym slocie może być kilka dań. Każde danie ma własną liczbę porcji (−/+). Dania przeciągasz myszką albo przenosisz przez menu „⋯” na telefonie. **Wylosuj resztę** wypełnia puste sloty bez powtórzeń, z różnymi kuchniami i z uwzględnieniem filtrów. **Wyczyść tydzień** pyta o potwierdzenie i pozwala cofnąć. Podsumowanie pokazuje liczbę posiłków, czas gotowania i rozkład kuchni. |
| **Przepisy** | 75 przepisów z 12 kuchni. Wyszukiwanie po nazwie i składniku (działa też bez polskich znaków). Filtry: kuchnia (wielokrotny wybór), posiłek, dieta, maksymalny czas, trudność i „bez składników, których nie lubię”. Zakładki Ulubione i Moje. Szczegóły przepisu przeliczają składniki na wybraną liczbę porcji. |
| **Własne przepisy** | Formularz z dynamicznymi wierszami składników. Nazwy podpowiadają się z bazy, a dział uzupełnia się sam. Przepisy można edytować i usuwać. |
| **Zakupy** | Lista dla całego tygodnia albo wybranych dni. Ilości są skalowane do porcji i sumowane między daniami, z przeliczaniem g↔kg, ml↔l i łyżek na ml. Pozycje są pogrupowane w działy sklepu, które można zwijać. Kupione pozycje są przekreślone i przesunięte na dół. Przy każdej pozycji widać, do których dań jest potrzebna. Produkty ze spiżarni trafiają do sekcji „Sprawdź, czy masz” albo są ukryte. Można dopisać własne pozycje. Akcje: **Kopiuj** (tekst do SMS-a lub Messengera), **Drukuj** i **Udostępnij**. |
| **Ustawienia** | Liczba osób (domyślne porcje), aktywne posiłki, pierwszy dzień tygodnia, domyślne diety, nielubiane składniki, spiżarnia, eksport i import JSON oraz reset. |

Dodatkowo:

- jasny i ciemny motyw według ustawień systemu,
- układ mobile-first z dolną nawigacją na telefonie,
- obsługa klawiatury, etykiety pól i `prefers-reduced-motion`,
- własne okna dialogowe i powiadomienia z przyciskiem „Cofnij” zamiast `alert`/`confirm`,
- PWA: service worker i `manifest.json`, więc stronę można zainstalować na telefonie.

## Uruchomienie lokalne

Aplikacja nie ma kroku budowania, ale przepisy są ładowane przez `fetch`, więc potrzebny jest prosty serwer statyczny:

```bash
git clone https://github.com/Jablon22/planer-posilkow.git
cd planer-posilkow
python3 -m http.server 8000
```

Potem otwórz <http://localhost:8000>. Na Windowsie zamiast `python3` użyj `python`.

## Testy

Testy korzystają z wbudowanego `node:test` i nie mają zależności (wymagany Node.js 20 lub nowszy):

```bash
node --test
```

Testy sprawdzają:

- skalowanie porcji,
- agregację i przeliczanie jednostek,
- formatowanie ilości i polską odmianę liczebników,
- losowanie (brak powtórzeń, filtry, typy posiłków, różnorodność kuchni),
- filtrowanie,
- walidację całego pliku `data/przepisy.json`.

## Jak dodać przepis do bazy

Dopisz obiekt do tablicy w `data/przepisy.json`:

```json
{
  "id": "zupa-ogorkowa",
  "nazwa": "Zupa ogórkowa",
  "kuchnia": "polska",
  "posilek": ["obiad"],
  "porcjeBazowe": 4,
  "czasMin": 40,
  "trudnosc": "łatwe",
  "tagi": ["zupa"],
  "dieta": { "wege": true, "weganskie": false, "bezglutenowe": true, "bezlaktozy": false },
  "skladniki": [
    { "nazwa": "ogórki kiszone", "ilosc": 6, "jednostka": "szt.", "dzial": "konserwy-i-sloiki" },
    { "nazwa": "ziemniaki", "ilosc": 500, "jednostka": "g", "dzial": "warzywa-i-owoce" }
  ],
  "kroki": ["Ugotuj ziemniaki w bulionie.", "Dodaj starte ogórki i gotuj 10 minut."]
}
```

Zasady:

- **`id`**: unikalne, tylko małe litery `a-z`, cyfry i myślniki.
- **`posilek`**: dowolne z `śniadanie`, `obiad`, `kolacja`, `przekąska`.
- **`trudnosc`**: `łatwe`, `średnie` albo `trudne`.
- **Jednostki**: `g`, `kg`, `ml`, `l`, `łyżka`, `łyżeczka`, `szt.`, `ząbek`, `puszka`, `pęczek`, `kromka`, `szczypta`, `opak.`.
- **Działy** (w kolejności na liście): `warzywa-i-owoce`, `pieczywo`, `nabial-i-jajka`, `mieso`, `ryby-i-owoce-morza`, `makarony-i-kasze`, `konserwy-i-sloiki`, `przyprawy-i-sosy`, `oleje-i-ocet`, `mrozonki`, `miedzynarodowe`, `napoje`, `inne`.
- **Nazwy składników** pisz małymi literami, dokładnie tak jak w innych przepisach (np. zawsze `pomidory krojone w puszce`, nigdy `pomidory z puszki`). Tylko wtedy produkty zsumują się na liście zakupów.

Po zmianach uruchom `node --test`. Test walidacji pokaże brakujące pola, nieznane jednostki i działy, zdublowane `id` oraz składniki o niespójnej nazwie lub dziale.

## Struktura

```
index.html            – szkielet strony
css/style.css         – wygląd (mobile-first, ciemny motyw, styl druku)
js/app.js             – start, routing widoków, renderowanie, zapis stanu w localStorage
js/planer.js          – logika planu tygodnia i losowania
js/zakupy.js          – agregacja listy zakupów
js/przepisy.js        – baza przepisów, filtrowanie, walidacja, własne przepisy
js/jednostki.js       – przeliczanie i formatowanie jednostek, odmiana liczebników
data/przepisy.json    – baza przepisów
sw.js, manifest.json  – działanie offline i instalacja jako aplikacja
tests/                – testy node:test
.github/workflows/pages.yml – testy i publikacja na GitHub Pages po pushu na main
```

Dane użytkownika (plan, porcje, odhaczone produkty, własne przepisy, ulubione, spiżarnia) są zapisywane w `localStorage` pod kluczem `planer-posilkow:v1`. Nie trafiają na żaden serwer. Do przeniesienia ich na inne urządzenie służy eksport i import w Ustawieniach.

## Publikacja

Workflow `.github/workflows/pages.yml` uruchamia testy i publikuje stronę przy każdym pushu na `main`. W ustawieniach repozytorium (**Settings → Pages → Build and deployment**) wybierz źródło **GitHub Actions**. Wszystkie ścieżki są względne, więc strona działa pod adresem `/planer-posilkow/`.
