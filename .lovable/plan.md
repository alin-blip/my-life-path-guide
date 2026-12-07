# Vibe Canvas în stil reMarkable Pro

Transformăm Vibe Canvas (din Tools) într-un caiet digital de scris de mână, ca reMarkable Pro, păstrând ce există deja (forme, text, sticky notes, șabloane, proiecte salvate).

## Ce primești

1. **Mod „Caiet” (pagini)** – un caiet are mai multe pagini; adaugi, ștergi, reordonezi pagini; navigare cu miniaturi în lateral.
2. **Fundaluri de hârtie** – alb, gri hârtie sau întunecat, cu linii, pătrățele, puncte, gol, plus șabloane: planner zilnic, săptămânal, Cornell notes, storyboard.
3. **Instrumente de scris realiste** – stilou fin, pix, creion (textură), marker, highlighter, calligraphy; grosime și 8 culori ca pe reMarkable Pro color.
4. **Scris cu presiune** – pe iPad cu Apple Pencil / tabletă cu stylus, linia se îngroașă după presiune; stylusul scrie, degetul doar derulează (palm rejection).
5. **Radieră inteligentă** – șterge tot traseul sau doar o porțiune, plus „șterge selecția”.
6. **Lasou** – înconjori o zonă scrisă și o muți, redimensionezi, rotești, copiezi, schimbi culoarea.
7. **Scris de mână → text** – convertește notițele scrise în text cu AI (Lovable AI), cu opțiunea de a le trimite în Notes sau ca task în HIT List.
8. **Straturi (layers)** – până la 5 straturi pe pagină, ascundere/afișare.
9. **Mod Focus** – ascunde bara de instrumente, ecran complet, fără distrageri.
10. **Export** – pagină sau caiet întreg în PDF / PNG.
11. **Salvare automată în cont** – fiecare pagină se salvează în baza de date (merge pe orice dispozitiv).

## Ordinea de lucru
- Pasul 1: pagini + fundaluri + salvare automată.
- Pasul 2: unelte de scris cu presiune + palm rejection + radieră/lasou.
- Pasul 3: straturi, mod focus, export PDF.
- Pasul 4: scris de mână → text (AI) + trimitere în Notes/HIT List.
Testez după fiecare pas.

## Detalii tehnice
- Rămânem pe Fabric.js existent (`VibeCanvas.tsx`); adăugăm brush personalizat bazat pe `perfect-freehand` cu `pointerType === 'pen'` și `pressure`.
- Fundalul de hârtie randat ca pattern pe canvas (nu se exportă ca obiect editabil).
- Tabel nou `canvas_pages` (project_id, user_id, index, background, layers JSON) cu RLS pe user_id; proiectele existente devin caiet cu o pagină.
- Export PDF cu `jspdf`.
- Edge function `canvas-handwriting-ocr` cu Lovable AI (model vizual) primește PNG-ul paginii/selecției.
- Mobil-first: bara de unelte ca bară flotantă jos pe telefon, laterală pe tabletă/desktop.
