# DriftausPeli

Selaimessa pyörivä 3D-driftauspeli: kuusitoista yöllistä kenttää, katuvalot ja sivuluisu. Jokaisella voi ajaa myös päivällä.
Kolmellatoista kentällä ajetaan autolla, Tunturissa moottorikelkalla, Motocrossradalla motocrosspyörällä ja Riutassa surffilaudalla.
Tehty Three.js:llä ja Vitellä.

Peliä voi pelata näppäimistöllä, peliohjaimella ja puhelimella. Puhelimella ajetaan vaakanäytöllä kosketusnapeilla, ja pelin voi lisätä aloitusnäyttöön.

https://driftaus-peli.vercel.app/



## Teknologiat

- **Three.js** (WebGL 2, GLSL-varjostimet): 3D-grafiikka
- **JavaScript** (ES-moduulit): pelilogiikka ja ajofysiikka ilman pelimoottoria
- **Vite**: kehityspalvelin ja tuotantoversio
- **Blender** (Python-skripti): autojen mallit
- **Web Audio API** ja **Gamepad API**: äänet ja peliohjain
- **Firebase** (Authentication, Cloud Firestore ja Realtime Database): vapaaehtoinen kirjautuminen (Google tai sähköposti), tulosten pilvitallennus ja kenttien parhaat driftipisteet ja crossin nopeimmat ajat sekä moninpeli, johon pääsee myös vieraana
- **Node.js**: testit (`node --test`)
- **GitHub Actions** ja **Vercel**: testien ajo ja julkaisu
