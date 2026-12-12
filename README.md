# Document QR Scanner

A mobile app (Android and iPhone) that scans the QR code on an attested document and opens
the official verification result from `econsulate.mfa.gov.af`.

- The app stores no document data. Every detail on screen comes from the ministry's official site.
- Only links on `https://econsulate.mfa.gov.af` are opened. Any other QR code is flagged as
  "Not an official MFA link" and is not opened.
- The in-app browser can't navigate away from the official site.

Built with Expo (React Native), `expo-camera` for scanning and `react-native-webview` for the result page.

## Run it

```bash
npm install
npx expo start      # scan the terminal QR with the Expo Go app on your phone
npm test            # checks the official-link rule
```

## Project layout

| Path | What it does |
|---|---|
| `App.js` | Header with menu (Scan / About), camera scanner, result screen |
| `src/officialLink.js` | Decides whether a scanned code is an official MFA link |
| `src/officialLink.test.mjs` | Tests for that rule, including look-alike domains |
| `app.json` | App name, icon colours, camera permission text |

## Next steps

- App icon and splash screen
- Dari and Pashto interface (right-to-left)
- Torch toggle and scanning a QR from a gallery photo
- Release builds with EAS (`eas build`)
