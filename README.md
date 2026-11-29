# Działka Check

**Wklej ogłoszenie działki i w 30 sekund sprawdź, ile budynków dwu- lub czterolokalowych realnie się na niej zmieści.**

🔗 Demo: **DEMO_URL**

![CI](https://github.com/WBQ07/dzialka-check/actions/workflows/ci.yml/badge.svg)

---

## Problem

Szukam gruntów inwestycyjnych pod Poznaniem dla klienta, który chce postawić 1–3 budynki dwu- lub czterolokalowe. Ogłoszeń są setki, a większość odpada po pięciu minutach liczenia: za wąski front, plan dopuszcza tylko zabudowę jednorodzinną, brak kanalizacji, za mało miejsca na zieleń. Te pięć minut na każdą działkę to większość pracy przy researchu.

Działka Check robi ten pierwszy odsiew automatycznie, żeby czas szedł na działki, które mają sens, i na telefony do agentów.

## Jak to działa

1. **Wklejasz ogłoszenie** z portalu, MLS albo wiadomości od agenta.
2. **AI wyciąga parametry** (powierzchnia, wymiary, MPZP/WZ, przeznaczenie, wskaźniki zabudowy, media, dojazd, ryzyka). Wynik modelu jest walidowany i przycinany, a lokalny parser uzupełnia luki. Bez klucza API aplikacja działa na samym parserze.
3. **Kalkulator liczy deterministycznie**, bez AI:
   - obszar zabudowy po odsunięciu od granic (§ 12 warunków technicznych: 4 m ściana z oknami, 3 m bez) i od linii zabudowy,
   - ile budynków mieści się w jednym rzędzie albo w dwóch rzędach z dojazdem wewnętrznym,
   - limit z maksymalnej powierzchni zabudowy i minimalnej powierzchni biologicznie czynnej,
   - przeznaczenie: budynek jednorodzinny może mieć najwyżej 2 lokale (art. 3 pkt 2a Prawa budowlanego), więc 4-lokal na MN jest odrzucany,
   - miejsca postojowe, cenę gruntu na lokal i na m² PUM.
4. **Wynik**: ocena 0–100, werdykt, rzut działki w skali, lista kontrolna i notatka dla inwestora z pytaniami do sprzedającego (AI). Raport kopiuje się jednym kliknięciem.

Liczby liczy kod, a nie model. AI robi to, w czym jest dobre (czytanie nieuporządkowanego tekstu i pisanie notatki), a werdykt da się sprawdzić i powtórzyć.

## Stack

React 19 + TypeScript + Vite, Tailwind CSS 4, funkcje serverless na Vercelu (`/api`), Gemini lub OpenAI przez endpoint zgodny z OpenAI. Testy: Vitest. CI: GitHub Actions (typecheck, testy, build).

```
src/lib/engine.ts    kalkulator zabudowy i lista kontrolna
src/lib/parse.ts     parser ogłoszeń bez AI (fallback i uzupełnianie luk)
src/lib/sanitize.ts  walidacja odpowiedzi modelu
api/extract.ts       AI: ogłoszenie -> parametry
api/brief.ts         AI: wynik -> notatka dla inwestora
tests/               testy silnika, parsera i walidacji
```

## Bezpieczeństwo

- Klucz API tylko po stronie serwera (zmienne środowiskowe Vercela), nigdy w przeglądarce ani w repo. `.env` jest w `.gitignore`.
- Treść ogłoszenia trafia do modelu jako dane w znacznikach, z instrukcją ignorowania poleceń w środku (prompt injection).
- Odpowiedź modelu jest walidowana: tylko znane pola, zakresy liczb, enumy, przycięte i oczyszczone teksty.
- Limit rozmiaru zapytania i prosty limit zapytań na IP. Brak kont, bazy danych i płatności, więc nie ma czego przejąć.

## Uruchomienie

```bash
npm install
npm test
npx vercel dev        # front + funkcje /api
```

Zmienne: `GEMINI_API_KEY` albo `OPENAI_API_KEY`, opcjonalnie `LLM_MODEL` (patrz `.env.example`).

## Ograniczenia i co dalej

- To screening, nie opinia urbanistyczna. Ostatecznie liczy się treść MPZP lub decyzji WZ.
- Działka liczona jako prostokąt. Następny krok: pobieranie granic i wymiarów z ULDK/geoportalu po numerze działki.
- Zbiorczy widok wielu działek z rankingiem i eksportem dla klienta.

## Jak powstał

Zbudowałem go w jeden poranek z pomocą AI (Claude), na potrzeby realnego zlecenia researchu gruntów w biurze nieruchomości. Ja wniosłem problem, kryteria i wiedzę z rynku, a AI przyspieszyło pisanie kodu.

---

Wiktor Bernat · [LinkedIn](LINKEDIN_URL)
