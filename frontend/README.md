# Quest Todo — frontend

React, TypeScript i Vite. Publikacja na Render: [instrukcja krok po kroku](RENDER.md).

Roczny kalendarz nawyku przyjmujący dane przez propsy:
[komponent, kontrakt i weryfikacja](HABIT_HISTORY.md).

## Lokalnie

```powershell
npm ci
npm run dev
```

W `.env.local` ustaw `DEV_API_TARGET=http://localhost:8080` dla lokalnego backendu
lub `DEV_API_TARGET=https://quest-todo-api.onrender.com` dla backendu na Render.
Po zmianie zrestartuj Vite. `.env.local` jest ignorowany przez Git.

W trybie developerskim żądania `/api` przechodzą przez proxy Vite.
`VITE_API_BASE_URL` jest używane tylko w zbudowanej aplikacji, nie podczas `npm run dev`.

## Wyzwania

Przycisk `+ Dodaj` przy „Moich priorytetach” i „Pozostałych zadaniach” otwiera menu
z wyborem `Zadanie` lub `Wyzwanie`. Zwykłe zadanie trafia do wybranej sekcji;
priorytet wyzwania wynika z jego okresu. Formularz wyzwania
korzysta z dotychczasowej notatki oraz wyboru celu i kategorii. Dodatkowo wymaga
punktów za ukończenie, celu ilościowego, jednostki i dat od–do. Rozpoczęte wyzwanie
zachowuje datę startu. Niezapisane zmiany wymagają potwierdzenia przed zamknięciem.

Karta wyzwania pokazuje okres, status, wynik i nagrodę. `Zmień postęp` zapisuje
łączny wynik, więc pozwala też poprawić częściowy postęp. Pełny wynik zamyka
wyzwanie; po sukcesie nie ma przycisku cofnięcia. Ta sama karta działa w zadaniach
i szczegółach celu: pozwala zmieniać postęp, edytować, zmieniać priorytet, usuwać
oraz odpinać wyzwanie od celu. W osiągniętym celu pozostaje tylko do odczytu.

W menu dodawania zadania do celu dostępne jest `Utwórz wyzwanie`; formularz ma już
wybrany ten cel. Nieudane wyzwania nie zwiększają licznika „Do zrobienia”. Sukcesy
i niepowodzenia są dostępne w rozwijanej „Historii wyzwań” wewnątrz celu, a picker
istniejących zadań pokazuje je po wybraniu `Pokaż zakończone`.

Historia zadań zawiera zarówno ukończone zadania, jak i wyzwania zakończone sukcesem
lub niepowodzeniem. Po powrocie do aplikacji i co minutę stan jest odświeżany;
zmiana dnia w Warszawie wymusza odświeżenie. Spóźniona odpowiedź odczytu nie może
nadpisać lokalnego zapisu. Wyzwania korzystają z API i reguł opisanych w backendowym README.

Testy walidacji i stanów: `npm test`. Scenariusz przeglądarkowy z atrapami API:
`node test/challenges.browser.mjs` oraz `node test/challengeRefresh.browser.mjs`
przy działającym Vite na porcie 5188 (lub adresie
w `CHALLENGES_TEST_URL`); używa lokalnego Playwright jak pozostałe testy `.browser.mjs`.

## Build i sprawdzenie kodu

```powershell
npm run build
npm run lint
```

Wynik znajduje się w `dist`. Dla publicznego hostingu ustaw przed buildem
`VITE_API_BASE_URL` na adres backendu bez `/api`, a w backendzie skonfiguruj
`CORS_ALLOWED_ORIGINS` z adresem frontendu. Zmiana adresu API wymaga ponownego builda.
Bez `VITE_API_BASE_URL` build używa względnego `/api` i wymaga serwera z proxy pod tą ścieżką.

Zmienne `VITE_*` są publiczne — nie wpisuj do nich haseł, tokenów ani danych połączenia z bazą.
