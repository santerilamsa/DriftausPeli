# DriftausPeli

Selaimessa pyörivä 3D-driftauspeli: kuusi yöllistä kenttää, katuvalot ja sivuluisu. Metsätiellä, Talvitiellä ja Vuoristossa voi ajaa myös päivällä.
Tehty Three.js:llä ja Vitellä.

https://driftaus-peli.vercel.app/



## Teknologiat

- **Three.js** (WebGL 2, GLSL-varjostimet): 3D-grafiikka
- **JavaScript** (ES-moduulit): pelilogiikka ja ajofysiikka ilman pelimoottoria
- **Vite**: kehityspalvelin ja tuotantoversio
- **Blender** (Python-skripti): autojen mallit
- **Web Audio API** ja **Gamepad API**: äänet ja peliohjain
- **Firebase** (Authentication ja Cloud Firestore): vapaaehtoinen kirjautuminen (Google tai sähköposti), tulosten pilvitallennus ja kenttien parhaat driftipisteet
- **Node.js**: testit (`node --test`)
- **GitHub Actions** ja **Vercel**: testien ajo ja julkaisu
