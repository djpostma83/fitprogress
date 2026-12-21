# FitProgress

Persoonlijke fitnesscoach en trainingslogboek voor twee full-body trainingen per week (kracht + hypertrofie).
React, TypeScript, Tailwind CSS, IndexedDB en Recharts. Installeerbaar als app (PWA) en offline bruikbaar.

## Online zetten (GitHub Pages)
1. Ga in deze repository naar **Settings → Pages**.
2. Kies bij **Source**: **GitHub Actions**.
3. Elke push naar `main` test, bouwt en publiceert de app automatisch.
   De app staat daarna op `https://<gebruikersnaam>.github.io/<repositorynaam>/`.

## Lokaal ontwikkelen
```bash
npm install
npm run dev      # ontwikkelserver
npm test         # tests van de trainingslogica
npm run build    # productiebuild in dist/
```

## Structuur
- `src/domain/` – trainingslogica zonder UI: schema's, progressive overload, analyses, back-up
- `src/data/` – opslag (IndexedDB) en optionele synchronisatie
- `src/state/` – app-state en acties
- `src/components/`, `src/pages/` – gebruikersinterface

## Gegevens
Alles wordt lokaal in je browser opgeslagen (IndexedDB). Maak regelmatig een back-up via
**Instellingen → Back-up exporteren**; lokale opslag is geen garantie tegen gegevensverlies.
