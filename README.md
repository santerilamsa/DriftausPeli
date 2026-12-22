# DriftausPeli

Selaimessa pyörivä 3D-driftauspeli: neljä yöllistä kenttää, katuvalot ja sivuluisu.
Tehty Three.js:llä ja Vitellä.

https://driftaus-peli.vercel.app/

## Käynnistys

```
npm install
npm run dev
```

## Ohjaus

| Näppäin | Toiminto |
|---|---|
| W / ↑ | Kaasu |
| S / ↓ | Jarru ja peruutus |
| A D / ← → | Ohjaus |
| Välilyönti | Käsijarru |
| R | Takaisin lähtöpaikalle |
| M | Äänet pois ja päälle |
| Esc | Tauko |

### PS5-ohjain

| Nappi | Ajossa | Valikossa |
|---|---|---|
| R2 | Kaasu | |
| L2 | Jarru ja peruutus | |
| Vasen tatti | Ohjaus | Siirtää valintaa |
| Ristiohjain | | Siirtää valintaa |
| Risti | Käsijarru | Hyväksyy |
| Ympyrä | | Palaa |
| Kolmio | Takaisin lähtöpaikalle | |
| Options | Tauko | Jatkaa tauolta |

Yhdistä ohjain USB-johdolla tai Bluetoothilla ja paina jotakin nappia, niin selain löytää sen.
Ohjaimen voi kytkeä kesken pelin, ja näppäimistö toimii rinnalla. Jos ohjain irtoaa ajossa, peli menee tauolle.
Peli tukee selaimen vakiojärjestystä (`standard`). Muut vakiojärjestystä käyttävät ohjaimet toimivat samoilla paikoilla.
Jos ääni ei kuulu, kun peli aloitetaan pelkällä ohjaimella, napauta peliä kerran tai paina jotakin näppäintä.

Drifti: ota vauhtia ja pidä kaasu ja ohjaus pohjassa mutkaan. Käsijarru irrottaa takapään nopeammin.
Myös jarrutus mutkaan keventää perää ja kääntää autoa. Oikaise auto nostamalla kaasu.

Pisteitä kertyy driftatusta matkasta: jyrkempi luisukulma antaa enemmän. Törmäys vie käynnissä olevan driftin pisteet.
Ajon aikana ruudulla ei ole tekstejä: pisteet näkyvät maalissa.
Kierros päättyy maaliviivalle ja kestää 1–2 minuuttia.

## Autojen mallit

Autot ovat Nissan Skyline GT-R R34 (`viima`), Toyota Corolla AE86 (`kulma`), Ford Mustang (`jyry`), Mazda RX-7 (`varjo`) ja Volvo 740 (`karhu`).
Ne mallinnetaan skriptillä, joka vaatii Blender 5.3:n. Peliä varten sitä ei tarvitse ajaa.

```
blender -b --factory-startup -P tools/blender/car.py -- --car kulma --out public/models/kulma.glb
```

## Askeleet

- [x] 1. Yöllinen tie, metsä ja paikallaan oleva auto
- [x] 2. Aidomman näköinen auto
- [x] 3. CI: automaattinen build jokaisella pushilla
- [x] 4. Auto Blender-mallina
- [x] 5. Auton ajaminen (kaasu, jarru, ohjaus) ja seuraava kamera
- [x] 6. Driftausfysiikka ja käsijarru
- [x] 7. Rengassavu ja jarrutusjäljet
- [x] 8. Törmäykset kaiteisiin
- [x] 9. Äänet
- [x] 10. Aidompi maisema: kuuset, märkä tie, sumu ja yötaivas
- [x] 11. Drifti lähtee myös kaasulla ilman käsijarrua
- [x] 12. Pelivalikko: kentän valinta ja tauko
- [x] 13. Pisteet ja maali
- [x] 14. Kaiteiden tilalle hidastava piennar ja kiviä
- [x] 15. Uudet kentät: Talvitie ja Satama
- [x] 16. Kaksi uutta autoa ja autovalinta
- [x] 17. Aidompi kuva: katuvalot, karkea asfaltti, rinteet ja valojen hehku
- [x] 18. Tarkemmat autot: levikkeet, yksityiskohdat, tarrat ja lika
- [x] 19. Paksu rengassavu ja ajonäkymä ilman tekstejä
- [x] 20. Viiman muoto uusiksi ja tarrat pois
- [x] 21. Neljäs auto: Varjo
- [x] 22. Viides auto: farmari Karhu
- [x] 23. Valikon väri
- [x] 24. Neljäs kenttä: Kaupunki
- [x] 25. Vauhdin tuntu: elävä kamera ja reunojen sumennus
- [x] 26. Autot heijastavat ympäristönsä valot
- [x] 27. Hienommat kentät: järvet, mökit, sataman kalusto ja elävä kaupunki
- [x] 28. Parempi ajotuntuma: painonsiirto, vaiheittainen pito ja viisi erilaista autoa
- [x] 29. Pidemmät kentät: noin kahden kilometrin radat ja 1–2 minuutin kierrokset
- [x] 30. Peliä voi pelata PS5-ohjaimella
- [x] 31. Autoille oikeat nimet
