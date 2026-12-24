# Reparare salvare Impossible Game + audit salvări

## Ce am găsit

### De ce nu s-a salvat Impossible Game
- Asistentul de obiective salvează obiectivul anual, cel pe 90 de zile și cel lunar cu „actualizează dacă există deja", pe baza unei reguli de unicitate din baza de date.
- Regula aceea a fost scoasă pe 2 iulie 2026, ca să poți avea mai multe obiective lunare în aceeași zonă (ai două la Business pentru iulie).
- De atunci, salvarea din asistent este respinsă. Jurnalul bazei de date arată exact această respingere de 3 ori azi, la 06:42–06:43, adică la încercările tale.
- Nimic din sesiunea de azi nu a ajuns în baza de date: ultimul obiectiv salvat la tine este din septembrie.

### A doua problemă, din aceeași sesiune
- Când asistentul a trecut la proiectul 3 („6 case în UK"), aplicația a resetat contorul la proiectul 1.
- Rezultatul: reperele pentru „6 case" au fost scrise peste „1200 studenți", iar rezumatul final a arătat un singur proiect cu reperele greșite. Chiar dacă salvarea mergea, datele ar fi fost amestecate.

### Audit: alte salvări care depind de reguli inexistente
Am comparat toate cele ~95 de salvări de acest tip cu regulile reale din baza de date. 20 nu au regulă corespunzătoare:

| Unde | Efect |
|---|---|
| Asistent obiective (anual / 90 zile / lunar) | salvarea eșuează – cazul tău |
| Planificarea de după Life Score (3 salvări) | obiectivele nu se salvează |
| Răspunsurile la întrebările Impossible Game și Misiune lunară | rămân doar pe dispozitiv, nu în cont; tipul lor este și el respins de baza de date |
| Daily Flow – pasul Conținut | nu se salvează |
| God's School Stack – progres zilnic | nu se salvează |
| Marcarea abonatului la autentificare, Life Score Quiz, Business 2026 | eșuează în tăcere |
| Lead-uri Vision Board 2026 și Business 2026 | emailul nu se înregistrează |
| Emailuri de follow-up Power și Vision | jurnalul de secvență nu se scrie |
| Migrarea datelor vechi de pe dispozitiv (HIT list, plan săptămânal, Fact Maps) | eșuează |

### Ce funcționează corect
- Domino Door: planul săptămânal, ciornele, listele HIT / DO / HOT și obiectivele săptămânale au reguli potrivite și se salvează.
- Editarea directă din tab-urile Viziune anuală, 90 de zile și Misiune lunară folosește altă metodă și nu este afectată.

### Erori ascunse
- În asistent, salvarea obiectivului lunar, a sarcinii din HIT List și a planului săptămânal nu verifică rezultatul: pot eșua și tot apare „Obiective salvate!".
- Dacă verificarea obiectivelor existente eșuează, nu apare niciun mesaj.

## Ce voi face

1. **Impossible Game / asistent obiective**
   - Salvarea caută obiectivul existent (zonă + tip + perioadă + nume proiect) și îl actualizează, altfel îl creează. Nu mai depinde de regula scoasă, deci poți păstra mai multe obiective lunare pe zonă.
   - Fiecare pas verifică rezultatul; dacă unul eșuează, vezi mesaj clar și conversația rămâne deschisă ca să reîncerci.
   - Repar contorul de proiecte, ca reperele să ajungă la proiectul corect.
   - Conversația în curs se păstrează ca ciornă, ca să nu pierzi totul la o eroare sau la închidere accidentală.
   - Verific că sarcina de săptămâna 1 ajunge în aceeași săptămână pe care o afișează Domino Door.

2. **Planificarea Life Score și răspunsurile la întrebări** – aceeași metodă de salvare; răspunsurile ajung în cont, nu doar pe dispozitiv.

3. **Restul din tabel** – corectez fiecare salvare ca să folosească o regulă care există (de exemplu utilizator + dată, email + sursă). Unde lipsește regula și datele permit, o adaug (Conținut zilnic, Fact Maps).

4. **Mesaje de eroare** – nicio salvare din Domino Door și obiective nu mai afișează succes dacă a eșuat.

5. **Verificare**
   - Teste automate pentru: actualizare vs. creare obiectiv, mai multe proiecte în aceeași zonă, atribuirea reperelor pe proiectul corect.
   - Parcurg asistentul în aplicație cu 3 proiecte, salvez și confirm în baza de date că apar toate trei, cu reperele corecte.
   - Rulez din nou comparația tuturor salvărilor; trebuie să rămână zero nepotriviri.
   - Verific jurnalul bazei de date după teste.

## Ce nu pot recupera
Sesiunea de azi nu a fost stocată. Răspunsurile tale apar însă în jurnalul asistentului și le pot reintroduce pentru Business, dacă vrei:
- 1200 studenți în Eduforyou → 300 studenți / 150 studenți / plan pentru 5 membri noi
- Aprobare OFS + FDE Colegiu UK → dosar depus și taxă achitată / contract semnat și asociere cu Alin / accept verbal către Alin
- 6 case în UK → prima casă cumpărată / strategie cu Atik / discuția cu Atik

## Detalii tehnice
- Cauza: `upsert(..., { onConflict: 'user_id,category,mission_type,period,project_name' })` pe `missions`; constrângerea `missions_unique_user_category_type_period_project` a fost ștearsă în migrarea `20260702040323`. Eroare Postgres 42P10.
- Soluție: helper comun `saveMission` (select → update / insert) în `missionsService`, folosit de `GoalWizardModal`, `LifeScorePlanningFlow` și de răspunsurile la întrebări. Nu readaug constrângerea, pentru că există deja rânduri duble valide.
- `saveAnnualGoalAnswers` / `saveMonthlyMissionAnswers` folosesc `mission_type` `annual_answers` / `monthly_answers`, interzise de `missions_mission_type_check`; trec pe tipurile permise cu un marcaj în `goal_data`, sau extind constrângerea prin migrare.
- Contor proiecte: `GoalWizardModal` linia ~321 face `setCurrentProjectIndex(0)` la fiecare pas de reper; folosesc `extractedData.currentProjectIndex` de la asistent.
- Ținte de conflict de corectat: `subscribers` (`user_id` → `email`), `email_leads` (`email` → `email,lead_magnet`), `daily_progress` (`date` → `user_id,date`), `email_sequence_log` (`lead_id,...` → `email,...`), `weekly_planning` în migrare (`+category`), `hot_list_items` în migrare (fără `item_id`).
- Migrări: index unic `content_creation(user_id,date)` și `fact_maps(user_id,category)`, după verificarea duplicatelor.
- Funcțiile de email modificate se redeployează și se testează.

## Idei opționale
- Raport săptămânal automat cu salvările respinse de baza de date.
