// --- SUPABASE INICIALIZÁCIA ---
const supabaseUrl = 'https://osgfwjpqtyvjrurhovob.supabase.co';
const supabaseKey = 'sb_publishable_2WS13vLq8lvRXXKgYbRjvA_JS86ULQU';
supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

let currentUserProfile = null; 
let bootSplashShown = false;

// --- STAV AKADÉMIE A OCHE 57 ---
let isAcademyMode = false;
let academyTrainingType = 'Home'; // 'Club' alebo 'Home'
let academyDuration = 30; // 30 alebo 45
let activeClubSessionId = null;
const MASTER_EVENTS_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSWWdHKHJ8Te8u3ddgaXLlqAEmFHkgBQj3I8YByX5nkYp2LTIt6twgsCRtVel7sp3ueWpOaeTEmP34s/pub?gid=1050354872&single=true&output=csv";
let nextAcademyEvent = null;

let jdcContext = 'standalone'; // 'standalone' (jdc_logs) alebo 'academy' (academy_logs)
let jdcHistory = [];
let lastJdcResult = null;
let top3Period = 'all';
let top3ModalPeriod = 'all';
let cachedTop3Rows = { all: [], month: [] };
let cachedProfileBestO57 = null;

// --- STAV MERANIA BLOKOV A ODPORÚČANÍ ---
let currentBlockMetricType = 'NONE';
let currentBlockEntries = [];
let currentBlockHistory = { prevScore: null, bestScore: null, loaded: false };
let currentBlockHistoryPromise = null;
let currentBlockResult = null;
let sessionDrillResults = [];
let sessionStartIso = null;
let cachedSummaryCareer = null;
let recommendedFocus = null;
let recommendedReasonKey = null;
let zeroWaitTimeout = null;
let drillFeedbackTimeout = null;
const WHATS_NEW_KEY = 'ocheCoach_seenUpdate_v6_count';
const WHATS_NEW_MAX_VIEWS = 3;
let whatsNewShownThisLoad = false;
let cachedProfileDrills = [];
let profSelectedCat = 'ALL';

// --- STAV AKTUALIZÁCIE SERVICE WORKERA ---
let swWaitingWorker = null;
let swUpdateTriggered = false;

// 57-šípková sekvencia (18 + 21 + 18)
const JDC_STEPS = [];
[10, 11, 12, 13, 14, 15].forEach((num, rIdx) => {
    for (let d = 0; d < 3; d++) {
        JDC_STEPS.push({ section: 1, label: String(num), num, dartInRound: d, roundKey: `s1_${rIdx}`, isDouble: false, isBull: false });
    }
});
for (let n = 1; n <= 20; n++) {
    JDC_STEPS.push({ section: 2, label: `D${n}`, num: n, dartInRound: 0, roundKey: `d_${n}`, isDouble: true, isBull: false, hitPoints: 50 });
}
JDC_STEPS.push({ section: 2, label: 'BULL', num: 50, dartInRound: 0, roundKey: 'd_bull', isDouble: true, isBull: true, hitPoints: 100 });
[15, 16, 17, 18, 19, 20].forEach((num, rIdx) => {
    for (let d = 0; d < 3; d++) {
        JDC_STEPS.push({ section: 3, label: String(num), num, dartInRound: d, roundKey: `s3_${rIdx}`, isDouble: false, isBull: false });
    }
});

const OCHE57_RANKS = [
    { min: 0,    max: 149,  name: 'ROOKIE',     color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
    { min: 150,  max: 299,  name: 'CHALLENGER', color: '#f8fafc', bg: 'rgba(248,250,252,0.12)' },
    { min: 300,  max: 449,  name: 'CLUB',       color: '#22c55e', bg: 'rgba(34,197,94,0.14)' },
    { min: 450,  max: 599,  name: 'COMPETITOR', color: '#38bdf8', bg: 'rgba(56,189,248,0.14)' },
    { min: 600,  max: 699,  name: 'COUNTY',     color: '#a855f7', bg: 'rgba(168,85,247,0.15)' },
    { min: 700,  max: 849,  name: 'PRO',        color: '#ef4444', bg: 'rgba(239,68,68,0.15)' },
    { min: 850,  max: 1249, name: 'ELITE',      color: '#d5b39a', bg: 'rgba(213,179,154,0.16)' },
    { min: 1250, max: 9999, name: 'MASTER',     color: '#dfb15b', bg: 'rgba(223,177,91,0.2)', glow: true }
];

// --- AUTOMATICKÉ NAČÍTANIE PROFILU PRI PRIHLÁSENÍ ---
supabase.auth.onAuthStateChange(async (event, session) => {
    if (session && session.user) {
        const { data, error } = await supabase.from('profiles').select('*').eq('id', session.user.id).limit(1);
        if (!error && data && data.length > 0) {
            currentUserProfile = data[0];
        } else {
            currentUserProfile = { id: session.user.id, is_premium: false }; 
        }
    } else {
        currentUserProfile = null; 
    }
    
    if (document.readyState === "complete" || document.readyState === "interactive") {
        applyFreemiumLocks();
        applyLanguage();
        checkOnboarding();
        if (currentUserProfile) {
            restoreActiveState();
            loadCoachRecommendation();
            maybeShowWhatsNew();
        } else {
            hideCoachRecommendation();
        }
    }
});

let currentLang = ['sk', 'cs'].includes((navigator.language || 'en').slice(0, 2).toLowerCase()) ? 'SK' : 'EN', currentState = 'READY', timeLeft = 0, timerId = null, selectedTime = null, selectedFocus = null, currentGameIndex = 0, currentActiveGames = [];
let currentBlockPlan = [], currentBlockIndex = 0, timePassedInBlock = 0, audioCtx = null;
let currentTargets = [], targetInterval = 0, currentTargetIndex = 0;
const bellSound = new Audio("https://raw.githubusercontent.com/dcpoprad/dc-poprad-assets/main/ship-bell-two-chimes-102730%20(1).mp3");

let TIME_MULTIPLIER = 1; 

const dict = {
    EN: { 
        welcomeTitle: "WELCOME TO OCHE COACH", welcomeText: "Structured darts training with instant 1-tap hit tracking, personal bests, and real measurable progress.", 
        btnUnderstand: "30-MIN FREE TRIAL", duration: "DURATION", focus: "FOCUS", tournament: "SPECIAL", 
        btnGoToOche: "GO TO OCHE", back: "BACK", exit: "EXIT", btnChange: "CHANGE", btnGameOn: "GAME ON!", 
        btnPause: "|| PAUSE", btnResume: "► RESUME", btnNextBlock: "NEXT BLOCK", btnDone: "DONE", 
        coachTip: "Take a short break between blocks. Switch off your focus, hydrate, and rest your arm. Matches take about 10-20 minutes, so it's important to practice resting and restarting your concentration.", 
        summaryTitle: "SESSION COMPLETE", ultimateTitle: "ULTIMATE SURVIVOR", 
        summaryQuote: "\"You are on a great path. All this practice will pay off 100% in your tournaments and matches. Maybe not tomorrow, maybe not next week, but it will absolutely come.\"", 
        tourneyQuote: "\"Good luck in the tournament! Let them fly and enjoy the darts.\"", 
        statsWeek: "This week", statsMonth: "This month", seqText: "SEQUENCE", freeText: "FREE CHOICE",
        tabLogin: "LOGIN", tabReg: "NEW ACCOUNT", 
        phEmail: "E-mail", phPass: "Password", phFName: "First Name", phLName: "Last Name",
        btnLogin: "LOG IN", btnReg: "CREATE ACCOUNT",
        msgProcessing: "Processing...", msgCreated: "Account created! Logging in...", msgCheck: "Checking...", msgSuccess: "Login successful!", msgErrLogin: "Login failed. Check your details.",
        phPassConf: "Confirm Password", forgotPass: "Forgot password?", btnReset: "SEND RESET LINK", msgPassMismatch: "Passwords do not match!", msgResetSent: "Reset link sent to your email.", msgErrReset: "Error sending reset link.",
        profWeek: "This week", profMonth: "This month", profTotal: "Total", profRemains: "Remaining: ", profDaysTxt: " days", profExpired: "Expired", profLogOut: "Log out", profFree: "FREE ACCOUNT", profUpgrade: "Upgrade to unlock",
        salesSubtitle: "Unlock all times and games, long-term training stats, and your full potential.",
        salesP1: "Access to 45, 60, 90 min blocks and Ultimate mode",
        salesP2: "Unlock the comprehensive MIX mode & OCHE 57 SKILL TEST",
        salesP3: "Detailed history, personal bests, and progress trends",
        salesPriceSub: "(Less than 0.85 € per month)",
        btnBuy: "GET PREMIUM",
        salesToProfile: "My profile / Log out",
        installTitle: "Install Oche Coach",
        installText: "Add app to home screen",
        btnInstall: "INSTALL",
        updateReady: "New version available",
        btnUpdate: "REFRESH",
        splashWelcome: "WELCOME BACK",
        // Academy & OCHE 57
        acadLobby: "ACADEMY", acadTitle: "ACADEMY DC POPRAD", acadSub: "Club training",
        acadNeedAuth: "Log in or create a free account to enter Academy.",
        acadNeedProfile: "Name and e-mail are required for Academy.",
        acadTypeLabel: "TRAINING TYPE", acadClub: "CLUB", acadHome: "HOME", acadHomeHint: "includes OCHE 57",
        acadClubWait: "waiting for coach", acadClubLive: "session active",
        acadDurLabel: "DURATION", btnStartAcad: "START TRAINING",
        acadInfoHome: "Mandatory OCHE 57 SKILL TEST follows after home training.",
        acadInfoClub: "After club training you can run OCHE 57 SKILL TEST or save attendance.",
        adminActive: "CLUB SESSION: ACTIVE", adminInactive: "CLUB SESSION: INACTIVE",
        btnStartSession: "START CLUB SESSION", btnStopSession: "END CLUB SESSION",
        acadDoneTitle: "TRAINING COMPLETE", acadDoneSub: "Great work at the oche! Do you want to add OCHE 57 SKILL TEST?",
        btnAcadGoJdc: "OCHE 57 TEST", btnAcadSaveNoJdc: "SAVE WITHOUT TEST",
        jdcSec1: "SECTION 1: 10–15", jdcSec2: "SECTION 2: DOUBLES", jdcSec3: "SECTION 3: 15–20",
        jdcHint3: "3 DARTS AT NUMBER", jdcHint1: "1 DART AT DOUBLE (+50)", jdcHintBull: "1 DART AT RED BULL (+100)",
        jdcScoreLabel: "SCORE", jdcResTitle: "TEST COMPLETE",
        jdcNextRank: "pts to", jdcMaxRank: "TOP RANK ACHIEVED!",
        savingDb: "Saving result...", savedDb: "✓ Saved to database", saveErrDb: "Save error: ",
        confirmExitJdc: "Exit OCHE 57 SKILL TEST? Current progress will be lost.",
        // TOP 3, Share & OCHE 57 Unlock
        top3Title: "TOP 3 OCHE 57",
        top3ModalTitle: "🏆 TOP 3 PODIUM",
        btnTop3Play: "PLAY OCHE 57",
        btnSharePodium: "SHARE PODIUM",
        btnShareRecord: "SHARE PERSONAL BEST",
        podiumAllCard: "ALL-TIME LEADERBOARD",
        podiumMonthCard: "THIS MONTH LEADERBOARD",
        pbCardSubtitle: "PERSONAL BEST",
        cardDateLbl: "DATE",
        top3All: "ALL-TIME",
        top3Month: "MONTH",
        top3Empty: "Open podium spot…",
        btnShareResult: "SHARE RESULT",
        shareGenerating: "PREPARING CARD...",
        shareDownloaded: "CARD SAVED TO DEVICE",
        o57LockTitle: "OCHE 57 SKILL TEST",
        o57LockSub: "Direct Lobby access is for Premium players. With a FREE account you can still unlock it for free:",
        o57LockFreeTag: "FREE VIA ACADEMY",
        o57LockFreeText: "Complete a 30-min training block in Academy and the app will automatically launch OCHE 57 — including TOP 3 & share card.",
        o57LockGoAcad: "GO TO ACADEMY",
        o57LockOr: "OR",
        o57LockPremText: "Want instant access to OCHE 57 anytime without waiting?",
        // Drill Tracking & Coach Recommendations
        recoTag: "TIP:",
        recoDrop: "form dip",
        recoMissing: "skipped",
        recoStagnant: "plateau",
        recoNext: "up next",
        drillCoMiss: "✕ MISS",
        drillCoHit: "✓ CHECKOUT",
        drillCountAdd: "+1 COMPLETED",
        drillVisits: "vis.",
        drillBest: "PB",
        drillPrev: "Last",
        drillToday: "Today",
        drillFirstSaved: "First result saved — baseline set for next time.",
        drillGuestNote: "Log in to save results & personal bests.",
        blockResLabel: "BLOCK RESULT",
        blockResPb: "★ PERSONAL BEST",
        drillCompletedLbl: "completed",
        drillHitsLbl: "hits",
        drillCheckoutsLbl: "checkouts",
        sumOverallLbl: "SESSION SCORE",
        sumAvgLbl: "Avg",
        sumBlockSing: "block",
        sumBlockPlur: "blocks",
        wnTitle: "WHAT'S NEW IN OCHE COACH",
        wnSub: "Your training now tracks real results without slowing you down:",
        wnP1: "<strong>1-tap tracking:</strong> tap hits (0–3) or checkouts right after your visit.",
        wnP2: "<strong>Personal bests:</strong> instant comparison with your previous result after every block.",
        wnP3: "<strong>Smart recommendation:</strong> based on your thrown data, Coach suggests what to train next.",
        wnBtn: "GOT IT, LET'S THROW",
        profTabOverview: "PROFILE", profTabStats: "RESULTS", profCatAll: "All",
        profO57None: "No OCHE 57 test completed yet",
        profO57Best: "Best", profO57Last: "Last",
        profDrillsEmpty: "No tracked blocks yet.",
        profBlocksCnt: "blocks"
    },
    SK: { 
        welcomeTitle: "VITAJ V OCHE COACH", welcomeText: "Štruktúrovaný šípkarský tréning s rýchlym zápisom zásahov na 1 klik, osobnými rekordmi a reálnym progresom.", 
        btnUnderstand: "30-MIN FREE TRIAL", duration: "DURATION", focus: "FOCUS", tournament: "SPECIAL", 
        btnGoToOche: "GO TO OCHE", back: "BACK", exit: "EXIT", btnChange: "CHANGE", btnGameOn: "GAME ON!", 
        btnPause: "|| PAUSE", btnResume: "► RESUME", btnNextBlock: "NEXT BLOCK", btnDone: "DONE", 
        coachTip: "Medzi blokmi si daj krátku pauzu. Vypni sústredenie, napi sa a zves ruky. Zápasy trvajú cca 10-20 minút, preto je dôležité trénovať aj oddych a reštart koncentrácie.", 
        summaryTitle: "TRÉNING UKONČENÝ", ultimateTitle: "ULTIMATE SURVIVOR", 
        summaryQuote: "\"Si na skvelej ceste. Všetok tento tréning sa ti 100% vráti v turnajoch a zápasoch. Možno nie zajtra, ani o týždeň, ale určite to príde.\"", 
        tourneyQuote: "\"Držím palce v turnaji! Nech to lieta a hlavne sa bav šípkami.\"", 
        statsWeek: "Tento týždeň", statsMonth: "Tento mesiac", seqText: "SEKVENCIA", freeText: "VOĽNÝ VÝBER",
        tabLogin: "PRIHLÁSENIE", tabReg: "NOVÉ KONTO", 
        phEmail: "E-mail", phPass: "Heslo", phFName: "Meno", phLName: "Priezvisko",
        btnLogin: "PRIHLÁSIŤ SA", btnReg: "VYTVORIŤ KONTO",
        msgProcessing: "Spracovávam...", msgCreated: "Konto vytvorené! Prebieha prihlasovanie...", msgCheck: "Overujem...", msgSuccess: "Úspešne prihlásený!", msgErrLogin: "Chyba prihlásenia. Skontroluj údaje.",
        phPassConf: "Potvrď heslo", forgotPass: "Zabudnuté heslo?", btnReset: "ODOSLAŤ LINK", msgPassMismatch: "Heslá sa nezhodujú!", msgResetSent: "Link na obnovu hesla bol odoslaný.", msgErrReset: "Chyba pri odosielaní linku.",
        profWeek: "Tento týždeň", profMonth: "Tento mesiac", profTotal: "Celkovo", profRemains: "Zostáva: ", profDaysTxt: " dní", profExpired: "Vypršalo", profLogOut: "Odhlásiť sa", profFree: "BEZPLATNÉ KONTO", profUpgrade: "Získaj Premium",
        salesSubtitle: "Odomkni všetky časy a hry, dlhodobé štatistiky tréningu a celý svoj potenciál.",
        salesP1: "Prístup k 45, 60, 90 min. blokom a Ultimátnemu režimu",
        salesP2: "Odomknutý najkomplexnejší MIX režim a OCHE 57 SKILL TEST",
        salesP3: "Podrobné ukladanie histórie, osobných rekordov a trendov",
        salesPriceSub: "(Menej ako 0,85 € mesačne)",
        btnBuy: "ZÍSKAŤ PREMIUM",
        salesToProfile: "Môj profil / Odhlásiť sa",
        installTitle: "Nainštaluj si appku",
        installText: "Pridaj si appku na plochu",
        btnInstall: "INSTALL",
        updateReady: "Nová verzia pripravená",
        btnUpdate: "OBNOVIŤ",
        splashWelcome: "VITAJ SPÄŤ",
        // Academy & OCHE 57
        acadLobby: "AKADÉMIA", acadTitle: "AKADÉMIA DC POPRAD", acadSub: "Klubový tréning",
        acadNeedAuth: "Pre vstup do Akadémie sa prihlás alebo vytvor bezplatné konto.",
        acadNeedProfile: "Pre vstup do Akadémie je potrebné meno a e-mail.",
        acadTypeLabel: "TYP TRÉNINGU", acadClub: "KLUBOVÝ", acadHome: "DOMÁCI", acadHomeHint: "vrátane OCHE 57",
        acadClubWait: "čaká na trénera", acadClubLive: "tréning aktívny",
        acadDurLabel: "DĹŽKA TRÉNINGU", btnStartAcad: "ŠTART TRÉNINGU",
        acadInfoHome: "Po domácom tréningu nasleduje povinný OCHE 57 SKILL TEST.",
        acadInfoClub: "Po klubovom tréningu môžeš spustiť OCHE 57 SKILL TEST alebo uložiť účasť.",
        adminActive: "KLUBOVÝ TRÉNING: AKTÍVNY", adminInactive: "KLUBOVÝ TRÉNING: NEAKTÍVNY",
        btnStartSession: "SPUSTIŤ KLUBOVÝ TRÉNING", btnStopSession: "UKONČIŤ KLUBOVÝ TRÉNING",
        acadDoneTitle: "TRÉNING DOKONČENÝ", acadDoneSub: "Skvelá práca na čiare! Chceš teraz pridať aj OCHE 57 SKILL TEST?",
        btnAcadGoJdc: "OCHE 57 TEST", btnAcadSaveNoJdc: "ULOŽIŤ BEZ TESTU",
        jdcSec1: "SEKCIA 1: 10–15", jdcSec2: "SEKCIA 2: DOUBLES", jdcSec3: "SEKCIA 3: 15–20",
        jdcHint3: "3 ŠÍPKY NA ČÍSLO", jdcHint1: "1 ŠÍPKA NA DOUBLE (+50)", jdcHintBull: "1 ŠÍPKA NA ČERVENÝ BULL (+100)",
        jdcScoreLabel: "SKÓRE", jdcResTitle: "TEST UKONČENÝ",
        jdcNextRank: "bodov do", jdcMaxRank: "MAXIMÁLNY STUPEŇ!",
        savingDb: "Ukladám výsledok...", savedDb: "✓ Uložené do databázy", saveErrDb: "Chyba ukladania: ",
        confirmExitJdc: "Ukončiť OCHE 57 SKILL TEST? Aktuálny progres sa stratí.",
        // TOP 3, Share & OCHE 57 Unlock
        top3Title: "TOP 3 OCHE 57",
        top3ModalTitle: "🏆 TOP 3 PÓDIUM",
        btnTop3Play: "HÁDZAŤ OCHE 57",
        btnSharePodium: "ZDIEĽAŤ PÓDIUM",
        btnShareRecord: "ZDIEĽAŤ REKORD",
        podiumAllCard: "CELKOVÉ PORADIE",
        podiumMonthCard: "PORADIE – TENTO MESIAC",
        pbCardSubtitle: "OSOBNÝ REKORD",
        cardDateLbl: "DÁTUM",
        top3All: "CELKOVO",
        top3Month: "MESIAC",
        top3Empty: "Voľné miesto na pódiu…",
        btnShareResult: "ZDIEĽAŤ VÝSLEDOK",
        shareGenerating: "PRIPRAVUJEM KARTU...",
        shareDownloaded: "KARTA ULOŽENÁ DO ZARIADENIA",
        o57LockTitle: "OCHE 57 SKILL TEST",
        o57LockSub: "Samostatný test z Lobby je pre Premium hráčov. Aj s FREE kontom si ho však vieš odomknúť zadarmo:",
        o57LockFreeTag: "ZDARMA CEZ AKADÉMIU",
        o57LockFreeText: "Odtrénuj 30-min blok v Akadémii a na záver ťa appka automaticky pustí na OCHE 57 – vrátane zápisu do TOP 3 a zdieľacej karty.",
        o57LockGoAcad: "ÍSŤ DO AKADÉMIE",
        o57LockOr: "ALEBO",
        o57LockPremText: "Chceš hádzať OCHE 57 kedykoľvek hneď bez čakania?",
        // Drill Tracking & Coach Recommendations
        recoTag: "TIP:",
        recoDrop: "pokles",
        recoMissing: "dlho nehrané",
        recoStagnant: "stagnácia",
        recoNext: "na rade",
        drillCoMiss: "✕ MINUL",
        drillCoHit: "✓ ZATVORENÉ",
        drillCountAdd: "+1 SPLNENÉ",
        drillVisits: "návš.",
        drillBest: "PB",
        drillPrev: "Minule",
        drillToday: "Dnes",
        drillFirstSaved: "Prvý výsledok uložený — nabudúce už bude s čím porovnávať.",
        drillGuestNote: "Prihlás sa pre ukladanie výsledkov a osobných rekordov.",
        blockResLabel: "VÝSLEDOK BLOKU",
        blockResPb: "★ OSOBNÝ REKORD",
        drillCompletedLbl: "splnení",
        drillHitsLbl: "zásahov",
        drillCheckoutsLbl: "zatvorení",
        sumOverallLbl: "VÝSLEDOK TRÉNINGU",
        sumAvgLbl: "Priemer",
        sumBlockSing: "blok",
        sumBlockPlur: "blokov",
        wnTitle: "ČO JE NOVÉ V OCHE COACH",
        wnSub: "Tréning teraz meria tvoje reálne výsledky bez zdržiavania:",
        wnP1: "<strong>Zápis na 1 klik:</strong> po návšteve označíš zásahy (0–3) alebo zatvorenie.",
        wnP2: "<strong>Osobné rekordy:</strong> po každom bloku vidíš porovnanie s minulým pokusom.",
        wnP3: "<strong>Inteligentné odporúčanie:</strong> z nahádzaných dát appka poradí, čo trénovať nabudúce.",
        wnBtn: "SUPER, IDEM NA ČIARU",
        profTabOverview: "PROFIL", profTabStats: "VÝSLEDKY", profCatAll: "Všetky",
        profO57None: "Zatiaľ bez OCHE 57 testu",
        profO57Best: "Rekord", profO57Last: "Posledný",
        profDrillsEmpty: "Zatiaľ žiadne odmerané bloky.",
        profBlocksCnt: "blokov"
    }
};

let gamesDB = { Singles: [], Scoring: [], Doubles: [], Checkouts: [], Mix: [], Tournament: [], Academy: [] };
let isDbLoaded = false;
const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQlZbjJjH1cgIPJAB_dythYDtgd4joUx6ujzPBQUK_VSe3OhSEzzUvLNzOGGA6_EBuuqWd22KJMuKzC/pub?output=csv";

// --- WAKE LOCK API ---
let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (err) {
    console.error('Wake Lock chyba:', err);
  }
}
function releaseWakeLock() {
  if (wakeLock !== null) {
    wakeLock.release().then(() => { wakeLock = null; });
  }
}
document.addEventListener('visibilitychange', async () => {
  if (wakeLock !== null && document.visibilityState === 'visible') {
    requestWakeLock();
  }
});

document.addEventListener('DOMContentLoaded', () => { applyLanguage(); checkOnboarding(); setupEventListeners(); applyFreemiumLocks(); });

function showBootSplash() {
    if (bootSplashShown) return;
    const overlay = document.getElementById('splashOverlay');
    if (!overlay) return;
    bootSplashShown = true;

    const sub = document.getElementById('splashSub');
    if (sub) {
        const fname = currentUserProfile && currentUserProfile.first_name ? currentUserProfile.first_name.trim() : '';
        sub.innerText = fname ? `${dict[currentLang].splashWelcome}, ${fname}` : '';
    }

    overlay.classList.remove('hidden', 'fade-out');
    setTimeout(() => {
        overlay.classList.add('fade-out');
        setTimeout(() => {
            overlay.classList.add('hidden');
            overlay.classList.remove('fade-out');
        }, 360);
    }, 950);
}

function applyLanguage() {
    const d = dict[currentLang];
    document.getElementById('t_welcomeTitle').innerText = d.welcomeTitle; 
    document.getElementById('t_welcomeText').innerText = d.welcomeText;
    document.getElementById('btnUnderstand').innerText = d.btnUnderstand; 
    document.getElementById('t_duration').innerText = d.duration;
    document.getElementById('t_focus').innerText = d.focus; 
    document.getElementById('t_tournament').innerText = d.tournament;
    document.getElementById('enterBtn').innerText = d.btnGoToOche; 
    document.getElementById('t_back').innerText = d.back;
    document.getElementById('t_exit').innerText = d.exit; 
    document.getElementById('btnChangeGame').innerText = d.btnChange;
    document.getElementById('hintReadyBtn').innerText = d.btnGameOn;
    
    if(document.getElementById('t_coachTipText')) document.getElementById('t_coachTipText').innerText = d.coachTip;
    if(document.getElementById('t_summaryQuote')) document.getElementById('t_summaryQuote').innerText = (selectedFocus === 'Tournament') ? d.tourneyQuote : d.summaryQuote;
    if(document.getElementById('t_statsWeek')) document.getElementById('t_statsWeek').innerText = d.statsWeek + ":";
    if(document.getElementById('t_statsMonth')) document.getElementById('t_statsMonth').innerText = d.statsMonth + ":";
    if(document.getElementById('btnDone')) document.getElementById('btnDone').innerText = d.btnDone;
    if(document.getElementById('btnJdcDone')) document.getElementById('btnJdcDone').innerText = d.btnDone;
    if(document.getElementById('regPasswordConfirm')) document.getElementById('regPasswordConfirm').placeholder = d.phPassConf;
    if(document.getElementById('btnShowReset')) document.getElementById('btnShowReset').innerText = d.forgotPass;
    if(document.getElementById('btnResetSubmit')) document.getElementById('btnResetSubmit').innerText = d.btnReset;
    if(document.getElementById('t_updateText')) document.getElementById('t_updateText').innerText = d.updateReady;
    if(document.getElementById('btnApplyUpdate')) document.getElementById('btnApplyUpdate').innerText = d.btnUpdate;

    // Academy & OCHE 57 preklady
    if(document.getElementById('academyLobbyBtn')) document.getElementById('academyLobbyBtn').innerText = d.acadLobby;
    if(document.getElementById('t_acadBack')) document.getElementById('t_acadBack').innerText = d.back;
    if(document.getElementById('t_acadTitle')) document.getElementById('t_acadTitle').innerText = d.acadTitle;
    if(document.getElementById('t_acadSub')) document.getElementById('t_acadSub').innerText = d.acadSub;
    if(document.getElementById('t_acadTypeLabel')) document.getElementById('t_acadTypeLabel').innerText = d.acadTypeLabel;
    if(document.getElementById('t_acadClub')) document.getElementById('t_acadClub').innerText = d.acadClub;
    if(document.getElementById('t_acadHome')) document.getElementById('t_acadHome').innerText = d.acadHome;
    if(document.getElementById('t_acadHomeHint')) document.getElementById('t_acadHomeHint').innerText = d.acadHomeHint;
    if(document.getElementById('t_acadDurLabel')) document.getElementById('t_acadDurLabel').innerText = d.acadDurLabel;
    if(document.getElementById('btnStartAcademy')) document.getElementById('btnStartAcademy').innerText = d.btnStartAcad;
    if(document.getElementById('t_acadDoneTitle')) document.getElementById('t_acadDoneTitle').innerText = d.acadDoneTitle;
    if(document.getElementById('t_acadDoneSub')) document.getElementById('t_acadDoneSub').innerText = d.acadDoneSub;
    if(document.getElementById('btnAcadGoJdc')) document.getElementById('btnAcadGoJdc').innerText = d.btnAcadGoJdc;
    if(document.getElementById('btnAcadSaveNoJdc')) document.getElementById('btnAcadSaveNoJdc').innerText = d.btnAcadSaveNoJdc;
    if(document.getElementById('t_jdcExit')) document.getElementById('t_jdcExit').innerText = d.exit;
    if(document.getElementById('t_jdcScoreLabel')) document.getElementById('t_jdcScoreLabel').innerText = d.jdcScoreLabel;
    if(document.getElementById('t_jdcResTitle')) document.getElementById('t_jdcResTitle').innerText = d.jdcResTitle;

    // TOP 3, Share & OCHE 57 Unlock
    if(document.getElementById('t_jdcTop3Title')) document.getElementById('t_jdcTop3Title').innerText = d.top3Title;
    if(document.getElementById('t_top3All')) document.getElementById('t_top3All').innerText = d.top3All;
    if(document.getElementById('t_top3Month')) document.getElementById('t_top3Month').innerText = d.top3Month;
    if(document.getElementById('t_top3ModalTitle')) document.getElementById('t_top3ModalTitle').innerText = d.top3ModalTitle;
    if(document.getElementById('t_top3ModalAll')) document.getElementById('t_top3ModalAll').innerText = d.top3All;
    if(document.getElementById('t_top3ModalMonth')) document.getElementById('t_top3ModalMonth').innerText = d.top3Month;
    if(document.getElementById('btnTop3PlayOche57')) document.getElementById('btnTop3PlayOche57').innerText = d.btnTop3Play;
    if(document.getElementById('btnTop3Share')) document.getElementById('btnTop3Share').innerText = d.btnSharePodium;
    if(document.getElementById('btnProfShareO57')) document.getElementById('btnProfShareO57').innerText = d.btnShareRecord;
    if(document.getElementById('btnJdcShare')) document.getElementById('btnJdcShare').innerText = d.btnShareResult;
    if(document.getElementById('t_o57LockTitle')) document.getElementById('t_o57LockTitle').innerText = d.o57LockTitle;
    if(document.getElementById('t_o57LockSub')) document.getElementById('t_o57LockSub').innerText = d.o57LockSub;
    if(document.getElementById('t_o57LockFreeTag')) document.getElementById('t_o57LockFreeTag').innerText = d.o57LockFreeTag;
    if(document.getElementById('t_o57LockFreeText')) document.getElementById('t_o57LockFreeText').innerText = d.o57LockFreeText;
    if(document.getElementById('btnO57GoAcademy')) document.getElementById('btnO57GoAcademy').innerText = d.o57LockGoAcad;
    if(document.getElementById('t_o57LockOr')) document.getElementById('t_o57LockOr').innerText = d.o57LockOr;
    if(document.getElementById('t_o57LockPremText')) document.getElementById('t_o57LockPremText').innerText = d.o57LockPremText;
    if(document.getElementById('btnO57GoPremium')) document.getElementById('btnO57GoPremium').innerText = d.btnBuy;

    // Meranie blokov, odporúčanie a oznam noviniek
    if(document.getElementById('t_recoTag')) document.getElementById('t_recoTag').innerText = d.recoTag;
    if(document.getElementById('btnDrillCoMiss')) document.getElementById('btnDrillCoMiss').innerText = d.drillCoMiss;
    if(document.getElementById('btnDrillCoHit')) document.getElementById('btnDrillCoHit').innerText = d.drillCoHit;
    if(document.getElementById('btnDrillCountAdd')) document.getElementById('btnDrillCountAdd').innerText = d.drillCountAdd;
    if(document.getElementById('t_blockResLabel')) document.getElementById('t_blockResLabel').innerText = d.blockResLabel;
    if(document.getElementById('blockResPbBadge')) document.getElementById('blockResPbBadge').innerText = d.blockResPb;
    if(document.getElementById('t_wnTitle')) document.getElementById('t_wnTitle').innerText = d.wnTitle;
    if(document.getElementById('t_wnSub')) document.getElementById('t_wnSub').innerText = d.wnSub;
    if(document.getElementById('t_wnP1')) document.getElementById('t_wnP1').innerHTML = d.wnP1;
    if(document.getElementById('t_wnP2')) document.getElementById('t_wnP2').innerHTML = d.wnP2;
    if(document.getElementById('t_wnP3')) document.getElementById('t_wnP3').innerHTML = d.wnP3;
    if(document.getElementById('btnWhatsNewOk')) document.getElementById('btnWhatsNewOk').innerText = d.wnBtn;
    renderCoachRecommendationText();

    let isUlt = selectedTime === 180;
    if(document.getElementById('t_summaryTitle')) document.getElementById('t_summaryTitle').innerText = isUlt ? d.ultimateTitle : d.summaryTitle;

    if(selectedFocus && selectedTime) {
        let dynText = currentLang === 'EN' ? `Great ${selectedTime}-minute session focused on ${selectedFocus.toUpperCase()}!` : `Skvelá ${selectedTime}-minútovka zameraná na ${selectedFocus.toUpperCase()}!`;
        if (isUlt) dynText = currentLang === 'EN' ? "Brutal! You survived the ULTIMATE training!" : "Brutálne! Zvládol si ULTIMATE tréning!";
        if (selectedFocus === 'Tournament') dynText = currentLang === 'EN' ? "Great Warm-Up! You are match-ready." : "Skvelé rozohriatie! Si pripravený na zápas.";
        if(document.getElementById('summaryDynamicText')) document.getElementById('summaryDynamicText').innerText = dynText;
    }

    if(document.getElementById('t_installTitle')) document.getElementById('t_installTitle').innerText = d.installTitle;
    if(document.getElementById('t_installText')) document.getElementById('t_installText').innerText = d.installText;
    if(document.getElementById('btnInstallConfirm')) document.getElementById('btnInstallConfirm').innerText = d.btnInstall;

    if(document.getElementById('tabLogin')) document.getElementById('tabLogin').innerText = d.tabLogin;
    if(document.getElementById('tabRegister')) document.getElementById('tabRegister').innerText = d.tabReg;
    if(document.getElementById('btnLoginSubmit')) document.getElementById('btnLoginSubmit').innerText = d.btnLogin;
    if(document.getElementById('btnRegSubmit')) document.getElementById('btnRegSubmit').innerText = d.btnReg;
    
    if(document.getElementById('loginEmail')) document.getElementById('loginEmail').placeholder = d.phEmail;
    if(document.getElementById('loginPassword')) document.getElementById('loginPassword').placeholder = d.phPass;
    if(document.getElementById('regFirstName')) document.getElementById('regFirstName').placeholder = d.phFName;
    if(document.getElementById('regLastName')) document.getElementById('regLastName').placeholder = d.phLName;
    if(document.getElementById('regEmail')) document.getElementById('regEmail').placeholder = d.phEmail;
    if(document.getElementById('regPassword')) document.getElementById('regPassword').placeholder = d.phPass;

    if(document.getElementById('t_salesSubtitle')) document.getElementById('t_salesSubtitle').innerText = d.salesSubtitle;
    if(document.getElementById('t_salesPoint1')) document.getElementById('t_salesPoint1').innerText = d.salesP1;
    if(document.getElementById('t_salesPoint2')) document.getElementById('t_salesPoint2').innerText = d.salesP2;
    if(document.getElementById('t_salesPoint3')) document.getElementById('t_salesPoint3').innerText = d.salesP3;
    if(document.getElementById('t_salesPriceSub')) document.getElementById('t_salesPriceSub').innerText = d.salesPriceSub;
    if(document.getElementById('btnBuyPremium')) document.getElementById('btnBuyPremium').innerText = d.btnBuy;

    if (document.getElementById('btnSalesToProfile')) {
        document.getElementById('btnSalesToProfile').innerText = currentUserProfile ? d.salesToProfile : (currentLang === 'EN' ? "Already have an account? Log in" : "Už máš účet? Prihlás sa");
    }

    updateAcademyUI();
    updateMainBtnText();
    if (currentBlockMetricType !== 'NONE') renderDrillTrackerUI();
    if (sessionDrillResults.length > 0 && !document.getElementById('summaryView').classList.contains('hidden')) {
        renderSummaryDrills(cachedSummaryCareer);
    }
}

function updateMainBtnText() {
    const btn = document.getElementById('mainBtn'); 
    if(!btn) return;
    if (currentState === 'PAUSED') btn.innerText = dict[currentLang].btnResume; 
    else if (currentState === 'RUNNING') btn.innerText = dict[currentLang].btnPause;
    else if (currentState === 'FINISHED') btn.innerText = dict[currentLang].btnNextBlock; 
    else btn.innerText = dict[currentLang].btnPause;
}

function checkOnboarding() {
    const infoBtn = document.getElementById('infoToggle');
    const skipOnboarding = currentUserProfile && (currentUserProfile.is_premium || currentUserProfile.is_dc_junior || currentUserProfile.is_admin);

    const anySpecialOpen = !document.getElementById('academyView').classList.contains('hidden') ||
                           !document.getElementById('academyChoiceView').classList.contains('hidden') ||
                           !document.getElementById('jdcView').classList.contains('hidden') ||
                           !document.getElementById('jdcResultView').classList.contains('hidden') ||
                           !document.getElementById('timerView').classList.contains('hidden') ||
                           !document.getElementById('hintView').classList.contains('hidden') ||
                           !document.getElementById('summaryView').classList.contains('hidden');

    if (!anySpecialOpen) {
        if (skipOnboarding) {
            if (!bootSplashShown) showBootSplash();
            document.getElementById('onboardingView').classList.add('hidden');
            document.getElementById('lobbyView').classList.remove('hidden');
        } else {
            document.getElementById('onboardingView').classList.remove('hidden');
            document.getElementById('lobbyView').classList.add('hidden');
        }
    }

    if (infoBtn) {
        if (currentUserProfile && currentUserProfile.is_premium) {
            infoBtn.innerText = "★ PROFIL ★";
            infoBtn.classList.add('premium-active');
            infoBtn.style.backgroundColor = "";
            infoBtn.style.color = "";
            infoBtn.style.borderColor = "";
            infoBtn.style.fontWeight = "";
        } else if (!currentUserProfile) {
            infoBtn.innerText = currentLang === 'EN' ? "LOGIN" : "PRIHLÁSENIE";
            infoBtn.classList.remove('premium-active');
            infoBtn.style.backgroundColor = "";
            infoBtn.style.color = "";
            infoBtn.style.borderColor = "";
            infoBtn.style.fontWeight = "";
        } else {
            infoBtn.innerText = "GO PREMIUM";
            infoBtn.classList.remove('premium-active');
            infoBtn.style.backgroundColor = "#22c55e";
            infoBtn.style.color = "var(--bg-dark)";
            infoBtn.style.borderColor = "#22c55e";
            infoBtn.style.fontWeight = "700";
        }
    }
}

function maybeShowWhatsNew() {
    try {
        if (whatsNewShownThisLoad) return;
        const seenCount = parseInt(localStorage.getItem(WHATS_NEW_KEY) || '0', 10);
        if (seenCount >= WHATS_NEW_MAX_VIEWS) return;
        const lobbyVisible = !document.getElementById('lobbyView').classList.contains('hidden');
        if (!lobbyVisible) return;
        const modal = document.getElementById('whatsNewModal');
        if (modal) {
            whatsNewShownThisLoad = true;
            modal.classList.remove('hidden');
        }
    } catch (e) {}
}

function playSystemBeep(freq = 800, duration = 0.15) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const playOscillator = (startTime, f, dur) => {
        const osc = audioCtx.createOscillator(), gainNode = audioCtx.createGain();
        osc.type = 'sine'; osc.frequency.setValueAtTime(f, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(1.0, audioCtx.currentTime); gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
        osc.connect(gainNode); gainNode.connect(audioCtx.destination); osc.start(startTime); osc.stop(startTime + dur);
    };
    playOscillator(audioCtx.currentTime, freq, duration);
}

function playTapClick(isHit) {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isHit ? 780 : 320, now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
    } catch (e) {}
}

function showDevToast(message) {
    let toast = document.getElementById('devToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'devToast';
        toast.style.cssText = "position:fixed; top:50%; left:50%; transform:translate(-50%, -50%); background:rgba(0,0,0,0.92); border:2px solid var(--gold); color:var(--gold); padding:15px 25px; border-radius:10px; font-family:'Oswald',sans-serif; font-size:1.2rem; z-index:9999; text-transform:uppercase; letter-spacing:1px; box-shadow:0 0 20px rgba(223,177,91,0.5); pointer-events:none; transition:opacity 0.3s ease;";
        document.body.appendChild(toast);
    }
    toast.innerText = message;
    toast.style.opacity = '1';
    setTimeout(() => { toast.style.opacity = '0'; }, 1800);
}

// ==========================================
// --- MERANIE BLOKOV & REKORDY ---
// ==========================================
function formatMetricScore(metricType, scoreValue) {
    const val = Number(scoreValue || 0);
    if (metricType === 'COUNT') return `${Math.round(val)}×`;
    return `${val.toFixed(1)}%`;
}

function formatMetricDelta(metricType, delta) {
    const sign = delta > 0 ? '+' : '';
    if (metricType === 'COUNT') return `${sign}${Math.round(delta)}`;
    return `${sign}${delta.toFixed(1)}%`;
}

function computeCurrentBlockStats() {
    const type = currentBlockMetricType;
    if (type === 'HITS') {
        const visits = currentBlockEntries.length;
        const hits = currentBlockEntries.reduce((a, b) => a + b, 0);
        const attempts = visits * 3;
        const scoreValue = attempts > 0 ? Number(((hits / attempts) * 100).toFixed(2)) : 0;
        return { visits, hits, attempts, scoreValue };
    } else if (type === 'CHECKOUT') {
        const attempts = currentBlockEntries.length;
        const hits = currentBlockEntries.reduce((a, b) => a + b, 0);
        const scoreValue = attempts > 0 ? Number(((hits / attempts) * 100).toFixed(2)) : 0;
        return { visits: attempts, hits, attempts, scoreValue };
    } else if (type === 'COUNT') {
        const hits = currentBlockEntries.length;
        return { visits: hits, hits, attempts: 0, scoreValue: hits };
    }
    return { visits: 0, hits: 0, attempts: 0, scoreValue: 0 };
}

function setupBlockTracking(game, blockMins) {
    const isClubCentral = isAcademyMode && academyTrainingType === 'Club';
    const rawMetric = (game && game.metricType) ? game.metricType : 'NONE';
    currentBlockMetricType = isClubCentral ? 'NONE' : rawMetric;
    currentBlockEntries = [];
    currentBlockResult = null;
    currentBlockHistory = { prevScore: null, bestScore: null, loaded: false };
    currentBlockHistoryPromise = null;

    if (drillFeedbackTimeout) { clearTimeout(drillFeedbackTimeout); drillFeedbackTimeout = null; }
    const fbTag = document.getElementById('drillFeedbackTag');
    if (fbTag) { fbTag.innerText = ''; fbTag.className = 'drill-feedback-tag'; }

    const timerView = document.getElementById('timerView');
    const trackerBox = document.getElementById('drillTrackerBox');
    const resCard = document.getElementById('blockResultCard');
    const timerWrapper = document.getElementById('timerWrapper');
    const hitsBtns = document.getElementById('drillHitsBtns');
    const coBtns = document.getElementById('drillCheckoutBtns');
    const cntBtns = document.getElementById('drillCountBtns');

    if (resCard) resCard.classList.add('hidden');
    if (timerWrapper) timerWrapper.classList.remove('hidden');

    if (currentBlockMetricType === 'NONE') {
        if (timerView) timerView.classList.remove('tracking-active');
        if (trackerBox) trackerBox.classList.add('hidden');
        return;
    }

    if (timerView) timerView.classList.add('tracking-active');
    if (trackerBox) trackerBox.classList.remove('hidden');
    if (hitsBtns) hitsBtns.classList.toggle('hidden', currentBlockMetricType !== 'HITS');
    if (coBtns) coBtns.classList.toggle('hidden', currentBlockMetricType !== 'CHECKOUT');
    if (cntBtns) cntBtns.classList.toggle('hidden', currentBlockMetricType !== 'COUNT');

    renderDrillTrackerUI();

    if (currentUserProfile && game && game.en_title) {
        currentBlockHistoryPromise = (async () => {
            try {
                let query = supabase
                    .from('drill_results')
                    .select('score_value, created_at')
                    .eq('player_id', currentUserProfile.id)
                    .eq('drill_name', game.en_title)
                    .order('created_at', { ascending: false })
                    .limit(100);

                if (currentBlockMetricType === 'COUNT') {
                    query = query.eq('duration_minutes', blockMins);
                }

                const { data, error } = await query;
                if (!error && data && data.length > 0) {
                    const prevScore = Number(data[0].score_value);
                    let bestScore = prevScore;
                    data.forEach(row => {
                        const v = Number(row.score_value);
                        if (v > bestScore) bestScore = v;
                    });
                    currentBlockHistory = { prevScore, bestScore, loaded: true };
                } else {
                    currentBlockHistory = { prevScore: null, bestScore: null, loaded: true };
                }
            } catch (e) {
                console.error("Chyba načítania histórie drilu:", e);
                currentBlockHistory = { prevScore: null, bestScore: null, loaded: true };
            }
            renderDrillTrackerUI();
        })();
    }
}

function recordDrillEntry(val, btnEl) {
    if (currentBlockMetricType === 'NONE') return;
    if (currentState !== 'RUNNING' && currentState !== 'PAUSED') return;
    currentBlockEntries.push(val);

    const isHit = val > 0;

    // 1. Vibrácia do prsta (Android)
    try { if (navigator.vibrate) navigator.vibrate(isHit ? 28 : 18); } catch (e) {}

    // 2. Jemné zvukové kliknutie
    playTapClick(isHit);

    // 3. Jasná vizuálna odozva (tlačidlo + percento + potvrdenie)
    if (btnEl) {
        const cls = isHit ? 'flash-hit' : 'flash-miss';
        btnEl.classList.remove('flash-hit', 'flash-miss');
        void btnEl.offsetWidth;
        btnEl.classList.add(cls);
        setTimeout(() => btnEl.classList.remove(cls), 260);
    }

    renderDrillTrackerUI();

    const mainEl = document.getElementById('drillLiveMain');
    if (mainEl) {
        mainEl.classList.remove('pop');
        void mainEl.offsetWidth;
        mainEl.classList.add('pop');
        setTimeout(() => mainEl.classList.remove('pop'), 180);
    }

    const fbTag = document.getElementById('drillFeedbackTag');
    if (fbTag) {
        let fbText = '';
        if (currentBlockMetricType === 'HITS') fbText = isHit ? `+${val} ✓` : '0 ✕';
        else if (currentBlockMetricType === 'CHECKOUT') fbText = isHit ? '✓' : '✕';
        else fbText = '+1 ✓';

        fbTag.innerText = fbText;
        fbTag.className = 'drill-feedback-tag';
        void fbTag.offsetWidth;
        fbTag.classList.add(isHit ? 'show-hit' : 'show-miss');

        if (drillFeedbackTimeout) clearTimeout(drillFeedbackTimeout);
        drillFeedbackTimeout = setTimeout(() => {
            fbTag.className = 'drill-feedback-tag';
        }, 650);
    }
}

function undoDrillEntry() {
    if (currentBlockEntries.length === 0) return;
    if (currentState !== 'RUNNING' && currentState !== 'PAUSED') return;
    currentBlockEntries.pop();
    try { if (navigator.vibrate) navigator.vibrate(14); } catch (e) {}
    playTapClick(false);
    renderDrillTrackerUI();
}

function renderDrillTrackerUI() {
    if (currentBlockMetricType === 'NONE') return;
    const d = dict[currentLang];
    const st = computeCurrentBlockStats();
    const mainEl = document.getElementById('drillLiveMain');
    const subEl = document.getElementById('drillLiveSub');
    const pbEl = document.getElementById('drillLivePb');
    const undoBtn = document.getElementById('btnDrillUndo');

    if (mainEl && subEl) {
        if (currentBlockMetricType === 'HITS' || currentBlockMetricType === 'CHECKOUT') {
            mainEl.innerText = `${st.scoreValue.toFixed(1)}%`;
            subEl.innerText = `${st.hits} / ${st.attempts}`;
        } else {
            mainEl.innerText = `${st.hits}×`;
            subEl.innerText = d.drillCompletedLbl;
        }
    }

    if (pbEl) {
        if (currentBlockHistory.bestScore !== null) {
            pbEl.innerText = `${d.drillBest}: ${formatMetricScore(currentBlockMetricType, currentBlockHistory.bestScore)} • ${d.drillPrev}: ${formatMetricScore(currentBlockMetricType, currentBlockHistory.prevScore)}`;
        } else {
            pbEl.innerText = "";
        }
    }

    if (undoBtn) {
        undoBtn.disabled = currentBlockEntries.length === 0;
    }
}

async function finalizeCurrentBlockTracking() {
    currentBlockResult = null;
    if (currentBlockMetricType === 'NONE' || currentBlockEntries.length === 0) return;

    const game = currentActiveGames[currentGameIndex];
    const blockMins = currentBlockPlan[currentBlockIndex] || 10;
    if (!game) return;

    if (currentBlockHistoryPromise) {
        try { await currentBlockHistoryPromise; } catch (e) {}
    }

    const st = computeCurrentBlockStats();
    const prevScore = currentBlockHistory.prevScore;
    const bestScore = currentBlockHistory.bestScore;
    const isFirst = bestScore === null;
    const isPb = !isFirst && st.scoreValue > bestScore;

    const resultObj = {
        en_title: game.en_title,
        sk_title: game.sk_title,
        category: game.category,
        metricType: currentBlockMetricType,
        duration: blockMins,
        hits: st.hits,
        attempts: st.attempts,
        scoreValue: st.scoreValue,
        prevScore,
        bestScore,
        isFirst,
        isPb,
        isLoggedIn: !!currentUserProfile
    };

    currentBlockResult = resultObj;
    sessionDrillResults.push(resultObj);
    renderBlockResultCard(resultObj);

    if (currentUserProfile) {
        try {
            const { error } = await supabase.from('drill_results').insert([{
                player_id: currentUserProfile.id,
                category: game.category || 'Singles',
                drill_name: game.en_title,
                metric_type: currentBlockMetricType,
                duration_minutes: blockMins,
                hits: st.hits,
                attempts: st.attempts,
                score_value: st.scoreValue
            }]);
            if (error) console.error("Chyba zápisu drill_results:", error.message);
        } catch (e) {
            console.error("Chyba zápisu drill_results:", e);
        }
    }
}

function renderBlockResultCard(res) {
    if (!res) return;
    const d = dict[currentLang];
    const pbBadge = document.getElementById('blockResPbBadge');
    const mainEl = document.getElementById('blockResMain');
    const subEl = document.getElementById('blockResSub');
    const cmpEl = document.getElementById('blockResCompare');

    if (pbBadge) pbBadge.classList.toggle('hidden', !res.isPb);
    if (mainEl) mainEl.innerText = formatMetricScore(res.metricType, res.scoreValue);

    if (subEl) {
        if (res.metricType === 'HITS') {
            subEl.innerText = `${res.hits} / ${res.attempts} ${d.drillHitsLbl} (${res.attempts / 3} ${d.drillVisits})`;
        } else if (res.metricType === 'CHECKOUT') {
            subEl.innerText = `${res.hits} / ${res.attempts} ${d.drillCheckoutsLbl}`;
        } else {
            subEl.innerText = `${res.hits}× ${d.drillCompletedLbl} (${res.duration} min)`;
        }
    }

    if (cmpEl) {
        if (!res.isLoggedIn) {
            cmpEl.innerHTML = `<span class="delta-flat">${d.drillGuestNote}</span>`;
        } else if (res.isFirst || res.prevScore === null) {
            cmpEl.innerHTML = `<span class="delta-flat">${d.drillFirstSaved}</span>`;
        } else {
            const delta = Number((res.scoreValue - res.prevScore).toFixed(1));
            const cls = delta > 0 ? 'delta-up' : (delta < 0 ? 'delta-down' : 'delta-flat');
            const prevTxt = formatMetricScore(res.metricType, res.prevScore);
            const todayTxt = formatMetricScore(res.metricType, res.scoreValue);
            const deltaTxt = formatMetricDelta(res.metricType, delta);
            cmpEl.innerHTML = `${d.drillPrev} ${prevTxt} → ${d.drillToday} ${todayTxt} <span class="${cls}">(${deltaTxt})</span>`;
        }
    }
}

async function loadCareerSummaryStats() {
    if (!currentUserProfile) return null;
    try {
        let query = supabase
            .from('drill_results')
            .select('category, metric_type, hits, attempts')
            .eq('player_id', currentUserProfile.id);

        if (sessionStartIso) {
            query = query.lt('created_at', sessionStartIso);
        }

        const { data, error } = await query;
        if (error || !data || data.length === 0) return null;

        const byCat = {};
        let ovHits = 0, ovAtt = 0, ovCnt = 0;

        data.forEach(row => {
            if (row.metric_type !== 'HITS' && row.metric_type !== 'CHECKOUT') return;
            const att = Number(row.attempts) || 0;
            const h = Number(row.hits) || 0;
            if (att <= 0) return;

            const cat = row.category || 'Singles';
            if (!byCat[cat]) byCat[cat] = { hits: 0, attempts: 0, count: 0 };
            byCat[cat].hits += h;
            byCat[cat].attempts += att;
            byCat[cat].count += 1;

            ovHits += h;
            ovAtt += att;
            ovCnt += 1;
        });

        const result = {
            overall: (ovCnt >= 2 && ovAtt > 0) ? (ovHits / ovAtt) * 100 : null,
            byCat: {}
        };
        Object.keys(byCat).forEach(cat => {
            const c = byCat[cat];
            if (c.count >= 2 && c.attempts > 0) {
                result.byCat[cat] = (c.hits / c.attempts) * 100;
            }
        });
        return result;
    } catch (e) {
        console.error("Chyba načítania kariérnych štatistík:", e);
        return null;
    }
}

function formatCareerCompareHtml(todayPct, careerAvg) {
    if (careerAvg === null || careerAvg === undefined) return '';
    const d = dict[currentLang];
    const delta = Number((todayPct - careerAvg).toFixed(1));
    const cls = delta > 0 ? 'delta-up' : (delta < 0 ? 'delta-down' : 'delta-flat');
    const sign = delta > 0 ? '+' : '';
    return `<span class="${cls}">${sign}${delta.toFixed(1)}%</span> <span>(${d.sumAvgLbl} ${careerAvg.toFixed(1)}%)</span>`;
}

function renderSummaryDrills(careerStats = cachedSummaryCareer) {
    const box = document.getElementById('summaryDrillsBox');
    if (!box) return;
    if (sessionDrillResults.length === 0) {
        box.classList.add('hidden');
        box.innerHTML = "";
        return;
    }

    const d = dict[currentLang];
    const catOrder = ['Singles', 'Scoring', 'Doubles', 'Checkouts'];
    const byCat = {};

    let ovHits = 0, ovAtt = 0, ovCount = 0, ovPb = 0;

    sessionDrillResults.forEach(res => {
        const cat = res.category || 'Singles';
        if (!byCat[cat]) {
            byCat[cat] = { category: cat, hits: 0, attempts: 0, countVal: 0, blocks: 0, pbCount: 0 };
        }
        const bucket = byCat[cat];
        bucket.blocks += 1;
        if (res.isPb) {
            bucket.pbCount += 1;
            ovPb += 1;
        }
        if (res.metricType === 'COUNT') {
            bucket.countVal += Number(res.hits || 0);
            ovCount += Number(res.hits || 0);
        } else {
            bucket.hits += Number(res.hits || 0);
            bucket.attempts += Number(res.attempts || 0);
            ovHits += Number(res.hits || 0);
            ovAtt += Number(res.attempts || 0);
        }
    });

    const catKeys = Object.keys(byCat).sort((a, b) => {
        const ia = catOrder.indexOf(a);
        const ib = catOrder.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const totalBlocks = sessionDrillResults.length;
    const blocksLbl = totalBlocks === 1 ? d.sumBlockSing : d.sumBlockPlur;
    const ovPbHtml = ovPb > 0 ? `<span class="sd-pb">★ ${ovPb > 1 ? `${ovPb}× PB` : 'PB'}</span>` : '';

    let ovMainTxt = '';
    let ovSubParts = [];
    let ovCareerHtml = '';

    if (ovAtt > 0) {
        const ovPct = (ovHits / ovAtt) * 100;
        ovMainTxt = `${ovPct.toFixed(1)}%`;
        ovSubParts.push(`${ovHits}/${ovAtt}`);
        if (ovCount > 0) ovSubParts.push(`${ovCount}×`);
        ovSubParts.push(`${totalBlocks} ${blocksLbl}`);

        if (careerStats) {
            const refAvg = (catKeys.length === 1 && careerStats.byCat[catKeys[0]] !== undefined)
                ? careerStats.byCat[catKeys[0]]
                : careerStats.overall;
            ovCareerHtml = formatCareerCompareHtml(ovPct, refAvg);
        }
    } else {
        ovMainTxt = `${ovCount}×`;
        ovSubParts.push(`${d.drillCompletedLbl}`, `${totalBlocks} ${blocksLbl}`);
    }

    const overallLabel = catKeys.length === 1 ? `${d.sumOverallLbl} • ${catKeys[0].toUpperCase()}` : d.sumOverallLbl;

    let html = `
        <div class="summary-overall">
            <div class="so-left">
                <div class="so-label">${overallLabel}${ovPbHtml}</div>
                <div class="so-sub">${ovSubParts.join(' • ')}</div>
            </div>
            <div class="so-right">
                <div class="so-score">${ovMainTxt}</div>
                ${ovCareerHtml ? `<div class="so-career">${ovCareerHtml}</div>` : ''}
            </div>
        </div>
    `;

    if (catKeys.length > 1) {
        html += `<div class="summary-cat-list">`;
        catKeys.forEach(cat => {
            const c = byCat[cat];
            const cBlocksLbl = c.blocks === 1 ? d.sumBlockSing : d.sumBlockPlur;
            const cPbHtml = c.pbCount > 0 ? `<span class="sd-pb">PB</span>` : '';

            let scoreTxt = '';
            let subParts = [];
            let metaHtml = '';

            if (c.attempts > 0) {
                const pct = (c.hits / c.attempts) * 100;
                scoreTxt = c.countVal > 0 ? `${pct.toFixed(1)}% • ${c.countVal}×` : `${pct.toFixed(1)}%`;
                subParts.push(`${c.hits}/${c.attempts}`, `${c.blocks} ${cBlocksLbl}`);
                if (careerStats && careerStats.byCat[cat] !== undefined) {
                    metaHtml = formatCareerCompareHtml(pct, careerStats.byCat[cat]);
                }
            } else {
                scoreTxt = `${c.countVal}×`;
                subParts.push(d.drillCompletedLbl, `${c.blocks} ${cBlocksLbl}`);
            }

            html += `
                <div class="summary-cat-row">
                    <div>
                        <div class="sd-name">${cat}${cPbHtml}</div>
                        <div class="sd-sub">${subParts.join(' • ')}</div>
                    </div>
                    <div class="sd-right">
                        <div class="sd-score">${scoreTxt}</div>
                        ${metaHtml ? `<div class="sd-meta">${metaHtml}</div>` : ''}
                    </div>
                </div>
            `;
        });
        html += `</div>`;
    }

    box.innerHTML = html;
    box.classList.remove('hidden');
}

// ==========================================
// --- INTELIGENTNÉ ODPORÚČANIE V LOBBY ---
// ==========================================
function hideCoachRecommendation() {
    recommendedFocus = null;
    recommendedReasonKey = null;
    const banner = document.getElementById('coachRecoBanner');
    if (banner) banner.classList.add('hidden');
}

function renderCoachRecommendationText() {
    const banner = document.getElementById('coachRecoBanner');
    const txtEl = document.getElementById('coachRecoText');
    if (!banner || !txtEl) return;
    if (!recommendedFocus || !recommendedReasonKey) {
        banner.classList.add('hidden');
        return;
    }
    const d = dict[currentLang];
    txtEl.innerText = `${recommendedFocus.toUpperCase()} • ${d[recommendedReasonKey] || ''}`;
    banner.classList.remove('hidden');
}

async function loadCoachRecommendation() {
    if (!currentUserProfile) { hideCoachRecommendation(); return; }
    try {
        const { data, error } = await supabase
            .from('drill_results')
            .select('category, drill_name, metric_type, score_value, created_at')
            .eq('player_id', currentUserProfile.id)
            .order('created_at', { ascending: false })
            .limit(60);

        if (error || !data || data.length < 3) {
            hideCoachRecommendation();
            return;
        }

        const MAIN_CATS = ['Singles', 'Scoring', 'Doubles', 'Checkouts'];
        const byDrill = {};
        data.forEach(row => {
            if (!MAIN_CATS.includes(row.category)) return;
            const key = `${row.category}||${row.drill_name}`;
            if (!byDrill[key]) byDrill[key] = [];
            byDrill[key].push(Number(row.score_value));
        });

        let worstCat = null;
        let worstDelta = -2.5;
        let stagnantCat = null;

        MAIN_CATS.forEach(cat => {
            const deltas = [];
            Object.keys(byDrill).forEach(k => {
                if (!k.startsWith(cat + '||')) return;
                const arr = byDrill[k];
                if (arr.length >= 2) {
                    const latest = arr[0];
                    const older = arr.slice(1);
                    const avgOlder = older.reduce((a, b) => a + b, 0) / older.length;
                    deltas.push(latest - avgOlder);
                }
            });
            if (deltas.length > 0) {
                const avgDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
                if (avgDelta < worstDelta) {
                    worstDelta = avgDelta;
                    worstCat = cat;
                } else if (avgDelta <= 1.5 && !stagnantCat) {
                    stagnantCat = cat;
                }
            }
        });

        if (worstCat) {
            recommendedFocus = worstCat;
            recommendedReasonKey = 'recoDrop';
            renderCoachRecommendationText();
            return;
        }

        const recent8 = data.slice(0, 8).map(r => r.category);
        const missingCat = MAIN_CATS.find(c => !recent8.includes(c));
        if (missingCat) {
            recommendedFocus = missingCat;
            recommendedReasonKey = 'recoMissing';
            renderCoachRecommendationText();
            return;
        }

        if (stagnantCat) {
            recommendedFocus = stagnantCat;
            recommendedReasonKey = 'recoStagnant';
            renderCoachRecommendationText();
            return;
        }

        let oldestCat = MAIN_CATS[0];
        let oldestIdx = -1;
        MAIN_CATS.forEach(c => {
            const idx = data.findIndex(r => r.category === c);
            if (idx > oldestIdx) { oldestIdx = idx; oldestCat = c; }
        });
        recommendedFocus = oldestCat;
        recommendedReasonKey = 'recoNext';
        renderCoachRecommendationText();
    } catch (e) {
        console.error("Chyba odporúčania:", e);
        hideCoachRecommendation();
    }
}

function getDrillDisplayTitle(enTitle) {
    if (currentLang === 'EN') return enTitle;
    const found = (gamesDB['Mix'] || []).find(g => g.en_title === enTitle);
    return found ? found.sk_title : enTitle;
}

function renderProfileDrills() {
    const listEl = document.getElementById('profDrillsList');
    if (!listEl) return;
    const d = dict[currentLang];

    const filtered = profSelectedCat === 'ALL'
        ? cachedProfileDrills
        : cachedProfileDrills.filter(r => r.category === profSelectedCat);

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="prof-drill-empty">${d.profDrillsEmpty}</div>`;
        return;
    }

    const grouped = {};
    filtered.forEach(row => {
        const key = `${row.category}||${row.drill_name}`;
        if (!grouped[key]) {
            grouped[key] = {
                category: row.category,
                drill_name: row.drill_name,
                metric_type: row.metric_type,
                scores: []
            };
        }
        grouped[key].scores.push(Number(row.score_value));
    });

    const items = Object.values(grouped);
    listEl.innerHTML = items.map(item => {
        const latest = item.scores[0];
        const prev = item.scores.length > 1 ? item.scores[1] : null;
        const best = Math.max(...item.scores);
        const title = getDrillDisplayTitle(item.drill_name);

        let deltaHtml = '';
        if (prev !== null) {
            const delta = Number((latest - prev).toFixed(1));
            const cls = delta > 0 ? 'delta-up' : (delta < 0 ? 'delta-down' : 'delta-flat');
            deltaHtml = ` <span class="${cls}" style="font-size:0.78rem;">(${formatMetricDelta(item.metric_type, delta)})</span>`;
        }

        return `
            <div class="prof-drill-row">
                <div>
                    <div class="pd-title">${title}</div>
                    <div class="pd-meta">${item.category} • ${item.scores.length}×</div>
                </div>
                <div class="pd-right">
                    <div class="pd-last">${formatMetricScore(item.metric_type, latest)}${deltaHtml}</div>
                    <div class="pd-pb">PB: ${formatMetricScore(item.metric_type, best)}</div>
                </div>
            </div>
        `;
    }).join('');
}

async function loadProfileStatsData() {
    if (!currentUserProfile) return;
    const d = dict[currentLang];
    const badgeEl = document.getElementById('profOche57Badge');
    const metaEl = document.getElementById('profOche57Meta');
    const shareBtn = document.getElementById('btnProfShareO57');
    const listEl = document.getElementById('profDrillsList');

    cachedProfileBestO57 = null;
    if (badgeEl) badgeEl.classList.add('hidden');
    if (shareBtn) shareBtn.classList.add('hidden');
    if (metaEl) metaEl.innerText = "...";
    if (listEl) listEl.innerHTML = `<div class="prof-drill-empty">...</div>`;

    const [jdcRes, acadRes, drillsRes] = await Promise.all([
        supabase.from('jdc_logs').select('jdc_total, jdc_10_15, jdc_doubles, doubles_hits, jdc_15_20, created_at').eq('player_id', currentUserProfile.id),
        supabase.from('academy_logs').select('jdc_total, jdc_10_15, jdc_doubles, doubles_hits, jdc_15_20, created_at').eq('player_id', currentUserProfile.id),
        supabase.from('drill_results').select('category, drill_name, metric_type, score_value, created_at').eq('player_id', currentUserProfile.id).order('created_at', { ascending: false }).limit(200)
    ]);

    const allO57 = []
        .concat((jdcRes && jdcRes.data) ? jdcRes.data : [])
        .concat((acadRes && acadRes.data) ? acadRes.data : [])
        .filter(r => r.jdc_total !== null && Number(r.jdc_total) > 0)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (allO57.length > 0) {
        const lastScore = Number(allO57[0].jdc_total);
        let bestRow = allO57[0];
        allO57.forEach(r => {
            if (Number(r.jdc_total) > Number(bestRow.jdc_total)) bestRow = r;
        });
        const bestScore = Number(bestRow.jdc_total);
        const { current } = getOche57Rank(bestScore);
        const dblHits = Number(bestRow.doubles_hits || 0);
        const dt = bestRow.created_at ? new Date(bestRow.created_at) : new Date();
        const dtStr = `${dt.getDate()}.${dt.getMonth() + 1}.${dt.getFullYear()}`;

        cachedProfileBestO57 = {
            stats: {
                total: bestScore,
                sec1: Number(bestRow.jdc_10_15 || 0),
                sec2: Number(bestRow.jdc_doubles || 0),
                sec3: Number(bestRow.jdc_15_20 || 0),
                doublesHits: dblHits,
                shanghaiCount: null
            },
            rank: current,
            pct: Math.round((dblHits / 21) * 100),
            dateStr: dtStr,
            isPersonalBest: true
        };

        if (badgeEl) {
            badgeEl.innerText = current.name;
            badgeEl.style.color = current.color;
            badgeEl.style.backgroundColor = current.bg;
            badgeEl.classList.toggle('master-glow', !!current.glow);
            badgeEl.classList.remove('hidden');
        }
        if (metaEl) {
            metaEl.innerText = `${d.profO57Best}: ${bestScore} • ${d.profO57Last}: ${lastScore}`;
        }
        if (shareBtn) {
            shareBtn.innerText = d.btnShareRecord;
            shareBtn.classList.remove('hidden');
        }
    } else {
        if (badgeEl) badgeEl.classList.add('hidden');
        if (shareBtn) shareBtn.classList.add('hidden');
        if (metaEl) metaEl.innerText = d.profO57None;
    }

    cachedProfileDrills = (drillsRes && drillsRes.data) ? drillsRes.data : [];
    renderProfileDrills();
}

function saveAndGetStats(mins) {
    const isPremium = currentUserProfile && currentUserProfile.is_premium;
    if (!isPremium) return { w: "★ PREMIUM ★", m: "★ PREMIUM ★" };

    let history = JSON.parse(localStorage.getItem('ocheCoach_history')) || [];
    let now = new Date().getTime();
    if(mins > 0) { 
        history.push({ts: now, m: mins}); 
        localStorage.setItem('ocheCoach_history', JSON.stringify(history)); 
        if (currentUserProfile) {
            supabase.from('training_logs').insert([
                { player_id: currentUserProfile.id, duration: mins, focus: selectedFocus || 'General' }
            ]).then(({ error }) => {
                if (error) console.error("Chyba pri zápise tréningu do Supabase:", error.message);
            });
        }
    }
    let weekMins = 0, monthMins = 0;
    let oneWeekAgo = now - (7 * 24 * 60 * 60 * 1000);
    let currMonth = new Date().getMonth(), currYear = new Date().getFullYear();
    history.forEach(item => {
        if(item.ts >= oneWeekAgo) weekMins += item.m;
        let d = new Date(item.ts);
        if(d.getMonth() === currMonth && d.getFullYear() === currYear) monthMins += item.m;
    });
    const formatTime = (total) => { let h = Math.floor(total / 60); let m = total % 60; return h > 0 ? `${h}h ${m}m` : `${m}m`; };
    return { w: formatTime(weekMins), m: formatTime(monthMins) };
}

function showSummary() {
    releaseWakeLock();
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (zeroWaitTimeout) { clearTimeout(zeroWaitTimeout); zeroWaitTimeout = null; }
    document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
    
    let stats = saveAndGetStats(selectedTime);
    let isUlt = selectedTime === 180;
    const isPremium = currentUserProfile && currentUserProfile.is_premium;
    
    document.getElementById('t_summaryTitle').style.color = isUlt ? 'var(--gold)' : 'var(--copper)';
    const weekEl = document.getElementById('statWeekVal');
    const monthEl = document.getElementById('statMonthVal');
    const infoBtn = document.getElementById('infoToggle');
    
    weekEl.innerText = stats.w;
    monthEl.innerText = stats.m;
    
    if (!isPremium) {
        weekEl.style.color = "#22c55e";
        monthEl.style.color = "#22c55e";
        if (infoBtn) {
            infoBtn.style.backgroundColor = "#22c55e";
            infoBtn.style.color = "var(--bg-dark)";
            infoBtn.style.borderColor = "#22c55e";
            infoBtn.style.fontWeight = "700";
        }
    } else {
        weekEl.style.color = "var(--copper)";
        monthEl.style.color = "var(--copper)";
    }
    
    cachedSummaryCareer = null;
    renderSummaryDrills(null);
    applyLanguage();
    document.getElementById('summaryView').classList.remove('hidden');
    document.getElementById('langToggle').classList.remove('hidden'); 
    document.getElementById('infoToggle').classList.remove('hidden');

    if (currentUserProfile && sessionDrillResults.length > 0) {
        loadCareerSummaryStats().then(career => {
            cachedSummaryCareer = career;
            if (!document.getElementById('summaryView').classList.contains('hidden')) {
                renderSummaryDrills(career);
            }
        });
    }
}

function handleTrainingCompleted() {
    releaseWakeLock();
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (zeroWaitTimeout) { clearTimeout(zeroWaitTimeout); zeroWaitTimeout = null; }

    if (isAcademyMode) {
        document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
        if (academyTrainingType === 'Home') {
            startOche57('academy');
        } else {
            document.getElementById('acadChoiceMeta').innerText = `${dict[currentLang].acadClub} • ${academyDuration} MIN`;
            document.getElementById('acadChoiceMsg').innerText = "";
            document.getElementById('academyChoiceView').classList.remove('hidden');
        }
    } else {
        showSummary();
    }
}

function resetToLobby() {
    releaseWakeLock();
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (zeroWaitTimeout) { clearTimeout(zeroWaitTimeout); zeroWaitTimeout = null; }
    isAcademyMode = false;
    currentBlockMetricType = 'NONE';
    currentBlockEntries = [];
    currentBlockResult = null;
    sessionDrillResults = [];
    sessionStartIso = null;
    cachedSummaryCareer = null;
    clearActiveState();
    document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden')); 
    document.getElementById('lobbyView').classList.remove('hidden');
    document.getElementById('langToggle').classList.remove('hidden'); 
    document.getElementById('infoToggle').classList.remove('hidden');
    document.getElementById('timerDisplay').classList.remove('hidden');
    if (document.getElementById('timerView')) document.getElementById('timerView').classList.remove('tracking-active');
    if (document.getElementById('timerWrapper')) document.getElementById('timerWrapper').classList.remove('hidden');
    if (document.getElementById('drillTrackerBox')) document.getElementById('drillTrackerBox').classList.add('hidden');
    if (document.getElementById('blockResultCard')) document.getElementById('blockResultCard').classList.add('hidden');
    if(document.getElementById('coachTipBox')) { document.getElementById('coachTipBox').classList.add('invisible'); document.getElementById('coachTipBox').classList.remove('hidden'); }
    if(document.getElementById('completionRing')) { document.getElementById('completionRing').classList.add('hidden'); document.getElementById('completionRing').classList.remove('ring-animate'); }
    selectedTime = null; selectedFocus = null; currentState = 'READY';
    document.querySelectorAll('#lobbyView .tile').forEach(t => t.classList.remove('active'));
    document.getElementById('enterBtn').setAttribute('disabled', 'true');
    updateTimerUI();
    
    const infoBtn = document.getElementById('infoToggle');
    if (infoBtn && (!currentUserProfile || !currentUserProfile.is_premium)) {
        infoBtn.style.backgroundColor = "";
        infoBtn.style.color = "";
        infoBtn.style.borderColor = "";
        infoBtn.style.fontWeight = "";
    }
    applyFreemiumLocks();
    if (currentUserProfile) loadCoachRecommendation();
}

// ==========================================
// --- MODUL AKADÉMIA DC POPRAD ---
// ==========================================
function parseEventDate(raw) {
    if (!raw) return null;
    const s = raw.trim();
    let y, m, d;
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
        [y, m, d] = s.split('-').map(Number);
    } else if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(s)) {
        [d, m, y] = s.split('.').map(Number);
    } else {
        return null;
    }
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
}

async function loadNextAcademyEvent() {
    try {
        const res = await fetch(MASTER_EVENTS_URL);
        if (!res.ok) return;
        const rows = parseCSV(await res.text());
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const upcoming = [];

        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            if (!r || r.length < 8) continue;
            const fmtNorm = (r[6] || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            if (fmtNorm !== 'akademia') continue;
            const statusNorm = (r[7] || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            if (statusNorm.includes('zrusen') || statusNorm.includes('odohran')) continue;

            const dt = parseEventDate(r[3]);
            if (!dt || dt < today) continue;
            upcoming.push({ date: dt, time: (r[5] || '').trim() });
        }

        upcoming.sort((a, b) => a.date - b.date);
        nextAcademyEvent = upcoming.length > 0 ? upcoming[0] : null;
    } catch (e) {
        console.error("Chyba načítania Master_Events:", e);
    }
}

function formatNextAcademyHint() {
    if (!nextAcademyEvent) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dt = nextAcademyEvent.date;
    const time = nextAcademyEvent.time;
    const days = currentLang === 'SK'
        ? ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So']
        : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    if (dt.getTime() === today.getTime()) {
        return currentLang === 'SK'
            ? (time ? `Dnes o ${time}` : 'Dnes')
            : (time ? `Today ${time}` : 'Today');
    }
    const dStr = `${days[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}.`;
    const prefix = currentLang === 'SK' ? 'Najbližší:' : 'Next:';
    return time ? `${prefix} ${dStr} ${time}` : `${prefix} ${dStr}`;
}

async function openAcademyView() {
    document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
    document.getElementById('academyView').classList.remove('hidden');
    document.getElementById('langToggle').classList.add('hidden');
    document.getElementById('infoToggle').classList.add('hidden');

    const adminPanel = document.getElementById('adminSessionPanel');
    if (currentUserProfile && currentUserProfile.is_admin) {
        adminPanel.classList.remove('hidden');
    } else {
        adminPanel.classList.add('hidden');
    }

    await Promise.all([refreshClubSession(), loadNextAcademyEvent()]);
    updateAcademyUI();
}

async function refreshClubSession() {
    try {
        const { data, error } = await supabase
            .from('club_sessions')
            .select('id, is_active, started_at')
            .eq('is_active', true)
            .order('started_at', { ascending: false })
            .limit(1);

        if (!error && data && data.length > 0) {
            activeClubSessionId = data[0].id;
        } else {
            activeClubSessionId = null;
        }
    } catch (e) {
        console.error("Chyba načítania club_sessions:", e);
        activeClubSessionId = null;
    }

    if (!activeClubSessionId && academyTrainingType === 'Club') {
        academyTrainingType = 'Home';
    }
    updateAcademyUI();
}

function updateAcademyUI() {
    const d = dict[currentLang];
    const dot = document.getElementById('adminStatusDot');
    const stText = document.getElementById('adminStatusText');
    const toggleBtn = document.getElementById('btnToggleClubSession');
    const clubTile = document.getElementById('acadTypeClub');
    const homeTile = document.getElementById('acadTypeHome');
    const clubHint = document.getElementById('acadClubStatusHint');
    const infoBox = document.getElementById('acadInfoText');

    if (!clubTile) return;

    if (activeClubSessionId) {
        if (dot) dot.classList.add('active');
        if (stText) stText.innerText = d.adminActive;
        if (toggleBtn) { toggleBtn.innerText = d.btnStopSession; toggleBtn.classList.add('stop-mode'); }
        clubTile.classList.remove('disabled');
        if (clubHint) clubHint.innerText = d.acadClubLive;
    } else {
        if (dot) dot.classList.remove('active');
        if (stText) stText.innerText = d.adminInactive;
        if (toggleBtn) { toggleBtn.innerText = d.btnStartSession; toggleBtn.classList.remove('stop-mode'); }
        clubTile.classList.add('disabled');
        if (clubHint) clubHint.innerText = formatNextAcademyHint() || d.acadClubWait;
    }

    clubTile.classList.toggle('active', academyTrainingType === 'Club' && !!activeClubSessionId);
    homeTile.classList.toggle('active', academyTrainingType === 'Home' || !activeClubSessionId);

    if (infoBox) {
        infoBox.innerText = (academyTrainingType === 'Club' && activeClubSessionId) ? d.acadInfoClub : d.acadInfoHome;
    }
}

async function toggleClubSession() {
    if (!currentUserProfile || !currentUserProfile.is_admin) return;
    const btn = document.getElementById('btnToggleClubSession');
    btn.disabled = true;

    try {
        if (activeClubSessionId) {
            await supabase
                .from('club_sessions')
                .update({ is_active: false, ended_at: new Date().toISOString() })
                .eq('is_active', true);
            activeClubSessionId = null;
            showDevToast(currentLang === 'SK' ? "KLUBOVÝ TRÉNING UKONČENÝ" : "CLUB SESSION ENDED");
        } else {
            await supabase
                .from('club_sessions')
                .update({ is_active: false, ended_at: new Date().toISOString() })
                .eq('is_active', true);

            const { data, error } = await supabase
                .from('club_sessions')
                .insert([{ started_by: currentUserProfile.id, is_active: true }])
                .select('id')
                .limit(1);

            if (!error && data && data.length > 0) {
                activeClubSessionId = data[0].id;
                showDevToast(currentLang === 'SK' ? "KLUBOVÝ TRÉNING SPUSTENÝ" : "CLUB SESSION STARTED");
            } else if (error) {
                alert("Supabase chyba (club_sessions): " + error.message);
            }
        }
    } catch (e) {
        console.error(e);
    }

    btn.disabled = false;
    updateAcademyUI();
}

async function saveAcademyLog(jdcStats) {
    if (!currentUserProfile) return { error: { message: 'Not logged in' } };

    const payload = {
        player_id: currentUserProfile.id,
        session_id: (academyTrainingType === 'Club' && activeClubSessionId) ? activeClubSessionId : null,
        training_type: academyTrainingType,
        duration_minutes: academyDuration,
        jdc_total: jdcStats ? jdcStats.total : null,
        jdc_10_15: jdcStats ? jdcStats.sec1 : null,
        jdc_doubles: jdcStats ? jdcStats.sec2 : null,
        doubles_hits: jdcStats ? jdcStats.doublesHits : null,
        jdc_15_20: jdcStats ? jdcStats.sec3 : null
    };

    let res = await supabase.from('academy_logs').insert([payload]);

    if (res.error && !jdcStats && res.error.code === '23502') {
        payload.jdc_total = 0;
        payload.jdc_10_15 = 0;
        payload.jdc_doubles = 0;
        payload.doubles_hits = 0;
        payload.jdc_15_20 = 0;
        res = await supabase.from('academy_logs').insert([payload]);
    }
    return res;
}

let stateRestored = false;
function saveActiveState(obj) {
    try { localStorage.setItem('ocheCoach_activeState', JSON.stringify({ ...obj, ts: Date.now() })); } catch (e) {}
}
function clearActiveState() {
    try { localStorage.removeItem('ocheCoach_activeState'); } catch (e) {}
}
function showClubWaitingView() {
    document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
    document.getElementById('langToggle').classList.add('hidden');
    document.getElementById('infoToggle').classList.add('hidden');
    document.getElementById('t_acadDoneTitle').innerText = currentLang === 'SK' ? "PRIPOJENÝ NA TRÉNING" : "JOINED CLUB SESSION";
    document.getElementById('t_acadDoneSub').innerText = currentLang === 'SK'
        ? "Sleduj centrálnu obrazovku / trénera. Keď dá pokyn, spusti OCHE 57 SKILL TEST."
        : "Follow the central screen / coach. Start OCHE 57 SKILL TEST when instructed.";
    document.getElementById('acadChoiceMeta').innerText = `${dict[currentLang].acadClub} • ${academyDuration} MIN`;
    document.getElementById('acadChoiceMsg').innerText = "";
    document.getElementById('academyChoiceView').classList.remove('hidden');
}
function restoreActiveState() {
    if (stateRestored) return;
    stateRestored = true;
    try {
        const raw = localStorage.getItem('ocheCoach_activeState');
        if (!raw) return;
        const s = JSON.parse(raw);
        if (!s || (Date.now() - s.ts) > 4 * 60 * 60 * 1000) { clearActiveState(); return; }
        if (s.mode === 'club_waiting') {
            isAcademyMode = true; academyTrainingType = 'Club';
            academyDuration = s.duration || 30; activeClubSessionId = s.sessionId || null;
            showClubWaitingView();
        } else if (s.mode === 'jdc') {
            isAcademyMode = !!s.isAcademyMode; academyTrainingType = s.trainingType || 'Home';
            academyDuration = s.duration || 30; activeClubSessionId = s.sessionId || null;
            jdcContext = s.context || 'standalone'; jdcHistory = Array.isArray(s.history) ? s.history : [];
            document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
            document.getElementById('langToggle').classList.add('hidden');
            document.getElementById('infoToggle').classList.add('hidden');
            document.getElementById('jdcView').classList.remove('hidden');
            renderJdcUI();
        }
    } catch (e) { clearActiveState(); }
}

// ==========================================
// --- MODUL OCHE 57 SKILL TEST ---
// ==========================================
function startOche57(context) {
    requestWakeLock();
    jdcContext = context;
    jdcHistory = [];
    saveActiveState({ mode: 'jdc', context: jdcContext, history: jdcHistory, isAcademyMode, trainingType: academyTrainingType, duration: academyDuration, sessionId: activeClubSessionId });
    document.querySelectorAll('.app-container').forEach(el => el.classList.add('hidden'));
    document.getElementById('langToggle').classList.add('hidden');
    document.getElementById('infoToggle').classList.add('hidden');
    document.getElementById('jdcView').classList.remove('hidden');
    renderJdcUI();
}

function computeJdcStats() {
    let sec1 = 0, sec2 = 0, sec3 = 0, doublesHits = 0, shanghaiCount = 0;
    const rounds = {};

    jdcHistory.forEach((hit, idx) => {
        const step = JDC_STEPS[idx];
        if (!step) return;

        if (step.section === 2) {
            if (hit === 'HIT') {
                sec2 += step.hitPoints;
                doublesHits++;
            }
        } else {
            let pts = 0;
            if (hit === 'S') pts = step.num;
            else if (hit === 'D') pts = step.num * 2;
            else if (hit === 'T') pts = step.num * 3;

            if (step.section === 1) sec1 += pts;
            else sec3 += pts;

            if (!rounds[step.roundKey]) rounds[step.roundKey] = { section: step.section, hits: [] };
            rounds[step.roundKey].hits.push(hit);
        }
    });

    Object.values(rounds).forEach(r => {
        if (r.hits.length === 3 && r.hits.includes('S') && r.hits.includes('D') && r.hits.includes('T')) {
            shanghaiCount++;
            if (r.section === 1) sec1 += 100;
            else sec3 += 100;
        }
    });

    return { sec1, sec2, sec3, doublesHits, shanghaiCount, total: sec1 + sec2 + sec3 };
}

function getOche57Rank(score) {
    for (let i = 0; i < OCHE57_RANKS.length; i++) {
        if (score >= OCHE57_RANKS[i].min && score <= OCHE57_RANKS[i].max) {
            return { current: OCHE57_RANKS[i], next: OCHE57_RANKS[i + 1] || null };
        }
    }
    return { current: OCHE57_RANKS[0], next: OCHE57_RANKS[1] };
}

function recordJdcDart(hitType, btnEl) {
    if (jdcHistory.length >= JDC_STEPS.length) return;
    const step = JDC_STEPS[jdcHistory.length];
    jdcHistory.push(hitType);

    const isHit = hitType !== 'MISS';
    try { if (navigator.vibrate) navigator.vibrate(isHit ? 24 : 16); } catch (e) {}
    playTapClick(isHit);

    if (btnEl) {
        const cls = isHit ? 'flash-hit' : 'flash-miss';
        btnEl.classList.remove('flash-hit', 'flash-miss');
        void btnEl.offsetWidth;
        btnEl.classList.add(cls);
        setTimeout(() => btnEl.classList.remove(cls), 200);
    }

    if (step.section !== 2 && step.dartInRound === 2) {
        const last3 = jdcHistory.slice(-3);
        if (last3.includes('S') && last3.includes('D') && last3.includes('T')) {
            playSystemBeep(1100, 0.12);
            setTimeout(() => playSystemBeep(1500, 0.18), 140);
            showDevToast("SHANGHAI! +100");
        }
    }

    if (jdcHistory.length >= JDC_STEPS.length) {
        finishOche57();
    } else {
        saveActiveState({ mode: 'jdc', context: jdcContext, history: jdcHistory, isAcademyMode, trainingType: academyTrainingType, duration: academyDuration, sessionId: activeClubSessionId });
        renderJdcUI();
    }
}

function renderJdcUI() {
    const idx = jdcHistory.length;
    const step = JDC_STEPS[idx];
    if (!step) return;

    const d = dict[currentLang];
    const stats = computeJdcStats();

    document.getElementById('jdcDartCounter').innerText = `${idx + 1} / 57`;
    document.getElementById('jdcProgressFill').style.width = `${(idx / 57) * 100}%`;
    document.getElementById('jdcCurrentTarget').innerText = step.label;

    const secBadge = document.getElementById('jdcSectionBadge');
    const hintEl = document.getElementById('jdcTargetHint');
    const slotsWrap = document.getElementById('jdcRoundSlots');
    const numBtns = document.getElementById('jdcNumButtons');
    const dblBtns = document.getElementById('jdcDblButtons');

    if (step.section === 1) {
        secBadge.innerText = d.jdcSec1;
        hintEl.innerText = d.jdcHint3;
    } else if (step.section === 2) {
        secBadge.innerText = d.jdcSec2;
        hintEl.innerText = step.isBull ? d.jdcHintBull : d.jdcHint1;
    } else {
        secBadge.innerText = d.jdcSec3;
        hintEl.innerText = d.jdcHint3;
    }

    if (step.section === 2) {
        slotsWrap.classList.add('invisible');
        numBtns.classList.add('hidden');
        dblBtns.classList.remove('hidden');
        document.getElementById('btnJdcDblHit').innerHTML = step.isBull
            ? `HIT BULL<span>+100</span>`
            : `HIT ${step.label}<span>+50</span>`;
    } else {
        slotsWrap.classList.remove('invisible');
        numBtns.classList.remove('hidden');
        dblBtns.classList.add('hidden');
        document.getElementById('lblSinglePts').innerText = `+${step.num}`;
        document.getElementById('lblDoublePts').innerText = `+${step.num * 2}`;
        document.getElementById('lblTriplePts').innerText = `+${step.num * 3}`;

        const roundStart = idx - step.dartInRound;
        for (let s = 0; s < 3; s++) {
            const slotEl = document.getElementById(`slot${s}`);
            slotEl.className = 'dart-slot';
            if (s < step.dartInRound) {
                const prevHit = jdcHistory[roundStart + s];
                slotEl.innerText = prevHit === 'MISS' ? '✕' : `${prevHit}${step.num}`;
                slotEl.classList.add(prevHit === 'MISS' ? 'filled-miss' : 'filled-hit');
            } else if (s === step.dartInRound) {
                slotEl.innerText = '•';
                slotEl.classList.add('active-slot');
            } else {
                slotEl.innerText = '•';
            }
        }
    }

    document.getElementById('jdcLiveTotal').innerText = stats.total;
    document.getElementById('jdcLiveS1').innerText = stats.sec1;
    document.getElementById('jdcLiveDbl').innerText = `${stats.doublesHits}/21`;
    document.getElementById('jdcLiveS3').innerText = stats.sec3;
    document.getElementById('btnJdcUndo').disabled = jdcHistory.length === 0;
}

// --- TOP 3 PÓDIUM OCHE 57 (VÝSLEDOK AJ LOBBY MODAL) ---
async function loadOche57Top3(period = top3Period, targetListId = 'jdcTop3List', pillSelector = '#jdcTop3Box .jdc-top3-pill') {
    if (targetListId === 'top3ModalList') top3ModalPeriod = period;
    else top3Period = period;

    const listEl = document.getElementById(targetListId);
    if (!listEl) return;
    const d = dict[currentLang];

    document.querySelectorAll(pillSelector).forEach(p => {
        p.classList.toggle('active', p.getAttribute('data-period') === period);
    });

    listEl.innerHTML = `<div class="jdc-top3-row empty-slot"><span class="top3-name">...</span></div>`;

    try {
        const { data, error } = await supabase.rpc('get_oche57_top3', { p_period: period });
        const rows = (!error && Array.isArray(data)) ? data : [];
        cachedTop3Rows[period] = rows;
        const medals = ['1.', '2.', '3.'];
        let html = '';

        for (let i = 0; i < 3; i++) {
            const item = rows[i];
            if (item) {
                const sc = Number(item.best_score || 0);
                const rank = getOche57Rank(sc).current;
                const safeName = String(item.player_name || 'Hráč').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
                html += `
                    <div class="jdc-top3-row">
                        <div class="top3-left">
                            <span class="top3-rank">${medals[i]}</span>
                            <span class="top3-name">${safeName}</span>
                        </div>
                        <div class="top3-right">
                            <span class="top3-badge" style="color:${rank.color}; background:${rank.bg};">${rank.name}</span>
                            <span class="top3-score">${sc}</span>
                        </div>
                    </div>
                `;
            } else {
                html += `
                    <div class="jdc-top3-row empty-slot">
                        <div class="top3-left">
                            <span class="top3-rank">${medals[i]}</span>
                            <span class="top3-name">${d.top3Empty}</span>
                        </div>
                        <div class="top3-right">
                            <span class="top3-score">—</span>
                        </div>
                    </div>
                `;
            }
        }
        listEl.innerHTML = html;
    } catch (e) {
        console.error("Chyba načítania TOP 3:", e);
        listEl.innerHTML = '';
    }
}

// --- ZDIEĽACIE KARTY (CANVAS PNG: VÝSLEDOK, REKORD, PÓDIUM) ---
function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

async function sharePngBlob(blob, filename, title, text) {
    const d = dict[currentLang];
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
    } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showDevToast(d.shareDownloaded);
    }
}

async function generateOche57ShareBlob(resultData = lastJdcResult) {
    if (!resultData) return null;
    const { stats, rank, pct } = resultData;
    const d = dict[currentLang];
    const playerName = currentUserProfile
        ? `${currentUserProfile.first_name || ''} ${currentUserProfile.last_name || ''}`.trim()
        : '';

    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e2d3a');
    grad.addColorStop(0.55, '#2a3f50');
    grad.addColorStop(1, '#182430');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(223, 177, 91, 0.55)';
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 34);
    ctx.stroke();

    ctx.textAlign = 'center';

    ctx.fillStyle = '#d5b39a';
    ctx.font = '700 40px Oswald, sans-serif';
    ctx.fillText('OCHE COACH', W / 2, 130);

    ctx.fillStyle = '#dfb15b';
    ctx.font = '900 58px Oswald, sans-serif';
    ctx.fillText(resultData.isPersonalBest ? `OCHE 57 • ${d.pbCardSubtitle}` : 'OCHE 57 SKILL TEST', W / 2, 200);

    if (playerName) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 44px Oswald, sans-serif';
        ctx.fillText(playerName.toUpperCase(), W / 2, 280);
    }

    const now = new Date();
    const dateStr = resultData.dateStr || `${now.getDate()}.${now.getMonth() + 1}.${now.getFullYear()}`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '400 28px Roboto, sans-serif';
    ctx.fillText(dateStr, W / 2, playerName ? 326 : 270);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 240px Oswald, sans-serif';
    ctx.fillText(String(stats.total), W / 2, 595);

    const badgeText = rank.name;
    ctx.font = '900 54px Oswald, sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const pillW = Math.max(300, textW + 110);
    const pillH = 92;
    const pillX = (W - pillW) / 2;
    const pillY = 640;

    if (rank.glow) {
        ctx.save();
        ctx.shadowColor = 'rgba(223, 177, 91, 0.85)';
        ctx.shadowBlur = 35;
        ctx.fillStyle = rank.bg;
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 46);
        ctx.fill();
        ctx.restore();
    } else {
        ctx.fillStyle = rank.bg;
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 46);
        ctx.fill();
    }

    ctx.strokeStyle = rank.color;
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 46);
    ctx.stroke();

    ctx.fillStyle = rank.color;
    ctx.fillText(badgeText, W / 2, pillY + 65);

    const hasShanghai = stats.shanghaiCount !== null && stats.shanghaiCount !== undefined;
    const cards = [
        { lbl: '10 – 15', val: String(stats.sec1), sub: '' },
        { lbl: 'DOUBLES', val: String(stats.sec2), sub: `${stats.doublesHits}/21 (${pct}%)` },
        { lbl: '15 – 20', val: String(stats.sec3), sub: '' },
        hasShanghai
            ? { lbl: 'SHANGHAI', val: String(stats.shanghaiCount), sub: '' }
            : { lbl: d.cardDateLbl, val: dateStr, sub: '', smallVal: true }
    ];
    const cardW = 420, cardH = 160, gap = 36;
    const startX = (W - (cardW * 2 + gap)) / 2;
    const startY = 800;

    cards.forEach((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = startX + col * (cardW + gap);
        const cy = startY + row * (cardH + gap);

        ctx.fillStyle = '#1e2d3a';
        drawRoundedRect(ctx, cx, cy, cardW, cardH, 22);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '700 28px Oswald, sans-serif';
        ctx.fillText(c.lbl, cx + cardW / 2, cy + 44);

        ctx.fillStyle = '#d5b39a';
        ctx.font = c.smallVal ? '700 46px Oswald, sans-serif' : '700 66px Oswald, sans-serif';
        ctx.fillText(c.val, cx + cardW / 2, cy + (c.sub ? 112 : 120));

        if (c.sub) {
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.font = '400 26px Roboto, sans-serif';
            ctx.fillText(c.sub, cx + cardW / 2, cy + 145);
        }
    });

    ctx.fillStyle = '#dfb15b';
    ctx.font = '700 36px Oswald, sans-serif';
    ctx.fillText('ochecoach.eu', W / 2, 1255);

    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

async function generateTop3ShareBlob(period, rows) {
    const d = dict[currentLang];
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e2d3a');
    grad.addColorStop(0.55, '#2a3f50');
    grad.addColorStop(1, '#182430');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(223, 177, 91, 0.55)';
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 34);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#d5b39a';
    ctx.font = '700 40px Oswald, sans-serif';
    ctx.fillText('OCHE COACH', W / 2, 130);

    ctx.fillStyle = '#dfb15b';
    ctx.font = '900 66px Oswald, sans-serif';
    ctx.fillText('OCHE 57 • TOP 3', W / 2, 215);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px Oswald, sans-serif';
    ctx.fillText(period === 'month' ? d.podiumMonthCard : d.podiumAllCard, W / 2, 275);

    const now = new Date();
    const dateStr = `${now.getDate()}.${now.getMonth() + 1}.${now.getFullYear()}`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '400 28px Roboto, sans-serif';
    ctx.fillText(dateStr, W / 2, 322);

    const cardX = 95, cardW = W - 190, cardH = 215, gap = 36, startY = 395;
    const rankColors = ['#dfb15b', '#e2e8f0', '#d5b39a'];

    for (let i = 0; i < 3; i++) {
        const cy = startY + i * (cardH + gap);
        const item = rows[i];

        ctx.fillStyle = item ? '#1e2d3a' : 'rgba(30, 45, 58, 0.45)';
        drawRoundedRect(ctx, cardX, cy, cardW, cardH, 26);
        ctx.fill();

        ctx.strokeStyle = i === 0 ? 'rgba(223, 177, 91, 0.7)' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = i === 0 ? 4 : 3;
        ctx.stroke();

        // Poradie
        ctx.textAlign = 'left';
        ctx.fillStyle = rankColors[i];
        ctx.font = '900 84px Oswald, sans-serif';
        ctx.fillText(`${i + 1}.`, cardX + 42, cy + 136);

        if (item) {
            const sc = Number(item.best_score || 0);
            const rank = getOche57Rank(sc).current;
            let name = String(item.player_name || 'Hráč');
            if (name.length > 20) name = name.slice(0, 19) + '…';

            // Meno
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 48px Oswald, sans-serif';
            ctx.fillText(name.toUpperCase(), cardX + 150, cy + 96);

            // Odznak (pill)
            ctx.font = '700 28px Oswald, sans-serif';
            const bText = rank.name;
            const bw = Math.max(130, ctx.measureText(bText).width + 44);
            const bh = 46;
            const bx = cardX + 150;
            const by = cy + 122;

            ctx.fillStyle = rank.bg;
            drawRoundedRect(ctx, bx, by, bw, bh, 23);
            ctx.fill();
            ctx.strokeStyle = rank.color;
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.textAlign = 'center';
            ctx.fillStyle = rank.color;
            ctx.fillText(bText, bx + bw / 2, by + 33);

            // Skóre vpravo
            ctx.textAlign = 'right';
            ctx.fillStyle = i === 0 ? '#dfb15b' : '#ffffff';
            ctx.font = '900 92px Oswald, sans-serif';
            ctx.fillText(String(sc), cardX + cardW - 42, cy + 140);
        } else {
            ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.font = '400 38px Roboto, sans-serif';
            ctx.fillText(d.top3Empty, cardX + 150, cy + 122);

            ctx.textAlign = 'right';
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.font = '900 72px Oswald, sans-serif';
            ctx.fillText('—', cardX + cardW - 48, cy + 132);
        }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#dfb15b';
    ctx.font = '700 38px Oswald, sans-serif';
    ctx.fillText('ochecoach.eu', W / 2, 1255);

    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

async function shareOche57Result(resultData = lastJdcResult, btnId = 'btnJdcShare', defaultLabelKey = 'btnShareResult') {
    if (!resultData) return;
    const d = dict[currentLang];
    const btn = document.getElementById(btnId);
    if (btn) { btn.disabled = true; btn.innerText = d.shareGenerating; }

    try {
        const blob = await generateOche57ShareBlob(resultData);
        if (!blob) throw new Error('Canvas error');
        const shareText = `OCHE 57 SKILL TEST: ${resultData.stats.total} pts (${resultData.rank.name}) • ochecoach.eu`;
        await sharePngBlob(blob, `oche57-${resultData.stats.total}.png`, 'OCHE 57 SKILL TEST', shareText);
    } catch (e) {
        if (e && e.name !== 'AbortError') {
            console.error('Chyba zdieľania:', e);
        }
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = d[defaultLabelKey]; }
    }
}

async function shareTop3Podium() {
    const d = dict[currentLang];
    const btn = document.getElementById('btnTop3Share');
    const period = top3ModalPeriod || 'all';
    if (btn) { btn.disabled = true; btn.innerText = d.shareGenerating; }

    try {
        let rows = cachedTop3Rows[period];
        if (!Array.isArray(rows)) {
            const { data } = await supabase.rpc('get_oche57_top3', { p_period: period });
            rows = Array.isArray(data) ? data : [];
        }
        const blob = await generateTop3ShareBlob(period, rows);
        if (!blob) throw new Error('Canvas error');
        const shareText = `OCHE 57 TOP 3 (${period === 'month' ? d.top3Month : d.top3All}) • ochecoach.eu`;
        await sharePngBlob(blob, `oche57-top3-${period}.png`, 'OCHE 57 TOP 3', shareText);
    } catch (e) {
        if (e && e.name !== 'AbortError') {
            console.error('Chyba zdieľania pódia:', e);
        }
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = d.btnSharePodium; }
    }
}

async function finishOche57() {
    releaseWakeLock();
    clearActiveState();
    bellSound.volume = 0.8;
    bellSound.play().catch(() => {});

    const stats = computeJdcStats();
    const { current, next } = getOche57Rank(stats.total);
    const pct = Math.round((stats.doublesHits / 21) * 100);
    const d = dict[currentLang];

    lastJdcResult = { stats, rank: current, pct };

    document.getElementById('jdcView').classList.add('hidden');
    document.getElementById('jdcResultView').classList.remove('hidden');

    document.getElementById('jdcResTotal').innerText = stats.total;
    const badgeEl = document.getElementById('jdcResBadge');
    badgeEl.innerText = current.name;
    badgeEl.style.color = current.color;
    badgeEl.style.backgroundColor = current.bg;
    badgeEl.classList.toggle('master-glow', !!current.glow);

    const nextEl = document.getElementById('jdcResNextRank');
    if (next) {
        nextEl.innerText = `+${next.min - stats.total} ${d.jdcNextRank} ${next.name}`;
    } else {
        nextEl.innerText = d.jdcMaxRank;
    }

    document.getElementById('resSec1').innerText = stats.sec1;
    document.getElementById('resSec2').innerText = stats.sec2;
    document.getElementById('resDblPct').innerText = `${stats.doublesHits}/21 (${pct}%)`;
    document.getElementById('resSec3').innerText = stats.sec3;
    document.getElementById('resShanghai').innerText = stats.shanghaiCount;

    const statusEl = document.getElementById('jdcSaveStatus');
    if (currentUserProfile) {
        statusEl.style.color = "var(--text-dim)";
        statusEl.innerText = d.savingDb;
        let res;
        if (jdcContext === 'academy') {
            res = await saveAcademyLog(stats);
        } else {
            res = await supabase.from('jdc_logs').insert([{
                player_id: currentUserProfile.id,
                jdc_total: stats.total,
                jdc_10_15: stats.sec1,
                jdc_doubles: stats.sec2,
                doubles_hits: stats.doublesHits,
                jdc_15_20: stats.sec3
            }]);
        }

        if (res && res.error) {
            statusEl.style.color = "var(--color-red)";
            statusEl.innerText = d.saveErrDb + res.error.message;
        } else {
            statusEl.style.color = "var(--color-green)";
            statusEl.innerText = d.savedDb;
        }
    } else {
        statusEl.innerText = "";
    }

    loadOche57Top3('all', 'jdcTop3List', '#jdcTop3Box .jdc-top3-pill');
}

// ==========================================
// --- EVENT LISTENERS ---
// ==========================================
function setupEventListeners() {
    document.getElementById('langToggle').addEventListener('click', () => { currentLang = currentLang === 'EN' ? 'SK' : 'EN'; applyLanguage(); if(selectedFocus) updateHintTexts(); });

    // 1-kliková aktualizácia z Lobby
    const btnApplyUpdate = document.getElementById('btnApplyUpdate');
    if (btnApplyUpdate) {
        btnApplyUpdate.addEventListener('click', () => {
            swUpdateTriggered = true;
            if (swWaitingWorker) {
                swWaitingWorker.postMessage({ type: 'SKIP_WAITING' });
                setTimeout(() => window.location.reload(), 1200);
            } else {
                window.location.reload();
            }
        });
    }

    // Oznam noviniek (zobrazí sa 3×)
    const closeWhatsNew = () => {
        try {
            const seenCount = parseInt(localStorage.getItem(WHATS_NEW_KEY) || '0', 10);
            localStorage.setItem(WHATS_NEW_KEY, String(seenCount + 1));
        } catch (e) {}
        const m = document.getElementById('whatsNewModal');
        if (m) m.classList.add('hidden');
    };
    if (document.getElementById('closeWhatsNewBtn')) document.getElementById('closeWhatsNewBtn').addEventListener('click', closeWhatsNew);
    if (document.getElementById('btnWhatsNewOk')) document.getElementById('btnWhatsNewOk').addEventListener('click', closeWhatsNew);

    // TOP 3 modal z Lobby (otvorený pre všetkých)
    const top3Modal = document.getElementById('top3Modal');
    if (document.getElementById('top3LobbyBtn')) {
        document.getElementById('top3LobbyBtn').addEventListener('click', () => {
            if (top3Modal) top3Modal.classList.remove('hidden');
            loadOche57Top3('all', 'top3ModalList', '.top3-modal-pill');
        });
    }
    if (document.getElementById('closeTop3Btn')) {
        document.getElementById('closeTop3Btn').addEventListener('click', () => {
            if (top3Modal) top3Modal.classList.add('hidden');
        });
    }
    document.querySelectorAll('.top3-modal-pill').forEach(pill => {
        pill.addEventListener('click', function() {
            loadOche57Top3(this.getAttribute('data-period'), 'top3ModalList', '.top3-modal-pill');
        });
    });
    if (document.getElementById('btnTop3Share')) {
        document.getElementById('btnTop3Share').addEventListener('click', shareTop3Podium);
    }
    if (document.getElementById('btnTop3PlayOche57')) {
        document.getElementById('btnTop3PlayOche57').addEventListener('click', () => {
            if (top3Modal) top3Modal.classList.add('hidden');
            document.getElementById('oche57LobbyBtn').click();
        });
    }

    // Zdieľanie osobného rekordu OCHE 57 z Profilu
    if (document.getElementById('btnProfShareO57')) {
        document.getElementById('btnProfShareO57').addEventListener('click', () => {
            if (cachedProfileBestO57) {
                shareOche57Result(cachedProfileBestO57, 'btnProfShareO57', 'btnShareRecord');
            }
        });
    }

    // OCHE 57 odomknutie cez Akadémiu / Premium
    const o57UnlockModal = document.getElementById('oche57UnlockModal');
    if (document.getElementById('closeOche57UnlockBtn')) {
        document.getElementById('closeOche57UnlockBtn').addEventListener('click', () => {
            if (o57UnlockModal) o57UnlockModal.classList.add('hidden');
        });
    }
    if (document.getElementById('btnO57GoAcademy')) {
        document.getElementById('btnO57GoAcademy').addEventListener('click', () => {
            if (o57UnlockModal) o57UnlockModal.classList.add('hidden');
            document.getElementById('academyLobbyBtn').click();
        });
    }
    if (document.getElementById('btnO57GoPremium')) {
        document.getElementById('btnO57GoPremium').addEventListener('click', () => {
            if (o57UnlockModal) o57UnlockModal.classList.add('hidden');
            openSalesModal();
        });
    }

    // TOP 3 prepínač na výsledkovej obrazovke & Zdieľanie výsledku OCHE 57
    document.querySelectorAll('#jdcTop3Box .jdc-top3-pill').forEach(pill => {
        pill.addEventListener('click', function() {
            loadOche57Top3(this.getAttribute('data-period'), 'jdcTop3List', '#jdcTop3Box .jdc-top3-pill');
        });
    });
    if (document.getElementById('btnJdcShare')) {
        document.getElementById('btnJdcShare').addEventListener('click', () => {
            shareOche57Result(lastJdcResult, 'btnJdcShare', 'btnShareResult');
        });
    }

    // Kliknutie na odporúčanie v Lobby
    const recoBanner = document.getElementById('coachRecoBanner');
    if (recoBanner) {
        recoBanner.addEventListener('click', () => {
            if (!recommendedFocus) return;
            document.querySelectorAll('.tourney-tile').forEach(t => t.classList.remove('active'));
            window.isTourneySeq = false;
            if (!selectedTime || selectedTime >= 60) {
                const t30 = document.querySelector('.time-tile[data-val="30"]');
                if (t30) t30.click();
            }
            const fTile = document.querySelector(`.focus-tile[data-val="${recommendedFocus}"]`);
            if (fTile && !fTile.classList.contains('disabled')) {
                fTile.click();
            }
        });
    }

    // Tlačidlá merania zásahov v bloku
    document.querySelectorAll('.drill-tap-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            recordDrillEntry(parseInt(this.getAttribute('data-val'), 10), this);
        });
    });
    if (document.getElementById('btnDrillUndo')) {
        document.getElementById('btnDrillUndo').addEventListener('click', undoDrillEntry);
    }
    
    document.getElementById('btnSalesToProfile').addEventListener('click', async (e) => {
        e.preventDefault();
        document.getElementById('salesModal').classList.add('hidden');
        if (currentUserProfile) {
            await supabase.auth.signOut();
            window.location.reload(); 
        } else {
            document.getElementById('authModal').classList.remove('hidden');
            document.getElementById('authMessage').innerText = "";
            document.getElementById('tabLogin').click();
        }
    });

    document.getElementById('closeSalesBtn').addEventListener('click', () => {
        document.getElementById('salesModal').classList.add('hidden');
    });

    document.getElementById('btnBuyPremium').addEventListener('click', () => {
        if (!currentUserProfile) {
            document.getElementById('salesModal').classList.add('hidden');
            document.getElementById('authModal').classList.remove('hidden');
            document.getElementById('authMessage').innerText = "";
            document.getElementById('tabRegister').click();
        } else {
            const stripeLink = "https://buy.stripe.com/bJeeVf0isgqX7fS1dceQM00";
            window.location.href = `${stripeLink}?client_reference_id=${currentUserProfile.id}`;
        }
    });

    document.getElementById('infoToggle').addEventListener('click', async (e) => { 
        e.preventDefault(); 
        if (!currentUserProfile) {
            document.getElementById('authModal').classList.remove('hidden');
            document.getElementById('authMessage').innerText = "";
        } else if (currentUserProfile && !currentUserProfile.is_premium) {
            document.getElementById('salesModal').classList.remove('hidden');
        } else {
            document.getElementById('t_profWeek').innerText = dict[currentLang].profWeek;
            document.getElementById('t_profMonth').innerText = dict[currentLang].profMonth;
            document.getElementById('t_profTotal').innerText = dict[currentLang].profTotal;
            document.getElementById('btnLogout').innerText = dict[currentLang].profLogOut;
            
            document.getElementById('profName').innerText = `${currentUserProfile.first_name || ''} ${currentUserProfile.last_name || ''}`;
            document.getElementById('profEmail').innerText = currentUserProfile.email || '';
            
            const statusBox = document.getElementById('profStatusBox');
            const statusText = document.getElementById('profStatus');
            const daysText = document.getElementById('profDays');
            statusBox.style.borderColor = "var(--gold)";
            statusText.style.color = "var(--gold)";
            statusText.innerText = "★ PREMIUM ★";
            
            if (currentUserProfile.premium_until) {
                const pUntil = new Date(currentUserProfile.premium_until);
                const diffDays = Math.ceil((pUntil - new Date()) / (1000 * 60 * 60 * 24));
                daysText.innerText = diffDays > 0 ? `${dict[currentLang].profRemains}${diffDays}${dict[currentLang].profDaysTxt}` : dict[currentLang].profExpired;
            } else {
                daysText.innerText = "LIFETIME";
            }
            
            if (document.getElementById('tabProfOverview')) document.getElementById('tabProfOverview').innerText = dict[currentLang].profTabOverview;
            if (document.getElementById('tabProfStats')) document.getElementById('tabProfStats').innerText = dict[currentLang].profTabStats;
            if (document.getElementById('t_profCatAll')) document.getElementById('t_profCatAll').innerText = dict[currentLang].profCatAll;
            if (document.getElementById('tabProfOverview')) document.getElementById('tabProfOverview').click();

            document.getElementById('profWeekVal').innerText = "...";
            document.getElementById('profMonthVal').innerText = "...";
            document.getElementById('profTotalVal').innerText = "...";
            document.getElementById('profileModal').classList.remove('hidden');
            loadProfileStatsData();
            
            const [trRes, acRes] = await Promise.all([
                supabase.from('training_logs').select('duration, created_at').eq('player_id', currentUserProfile.id),
                supabase.from('academy_logs').select('duration_minutes, created_at').eq('player_id', currentUserProfile.id)
            ]);
            const allTimeRows = []
                .concat((trRes && trRes.data) ? trRes.data.map(r => ({ mins: r.duration || 0, created_at: r.created_at })) : [])
                .concat((acRes && acRes.data) ? acRes.data.map(r => ({ mins: r.duration_minutes || 0, created_at: r.created_at })) : []);

            if (allTimeRows.length > 0) {
                let w=0, m=0, t=0;
                const now = new Date();
                const oneWeekAgo = now.getTime() - (7*24*60*60*1000);
                allTimeRows.forEach(row => {
                    let dur = Number(row.mins) || 0;
                    let d = new Date(row.created_at);
                    t += dur;
                    if (d.getTime() >= oneWeekAgo) w += dur;
                    if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) m += dur;
                });
                const fmt = (mins) => { let hr = Math.floor(mins/60); return hr>0 ? `${hr}h ${mins%60}m` : `${mins}m`; };
                document.getElementById('profWeekVal').innerText = fmt(w);
                document.getElementById('profMonthVal').innerText = fmt(m);
                document.getElementById('profTotalVal').innerText = fmt(t);
            } else {
                document.getElementById('profWeekVal').innerText = "0m";
                document.getElementById('profMonthVal').innerText = "0m";
                document.getElementById('profTotalVal').innerText = "0m";
            }
        }
    });

    document.getElementById('closeProfileBtn').addEventListener('click', () => {
        document.getElementById('profileModal').classList.add('hidden');
    });

    const tabProfOverview = document.getElementById('tabProfOverview');
    const tabProfStats = document.getElementById('tabProfStats');
    if (tabProfOverview && tabProfStats) {
        tabProfOverview.addEventListener('click', () => {
            tabProfOverview.classList.add('active');
            tabProfStats.classList.remove('active');
            document.getElementById('profOverviewPane').classList.remove('hidden');
            document.getElementById('profStatsPane').classList.add('hidden');
        });
        tabProfStats.addEventListener('click', () => {
            tabProfStats.classList.add('active');
            tabProfOverview.classList.remove('active');
            document.getElementById('profStatsPane').classList.remove('hidden');
            document.getElementById('profOverviewPane').classList.add('hidden');
            renderProfileDrills();
        });
    }

    document.querySelectorAll('.prof-cat-pill').forEach(pill => {
        pill.addEventListener('click', function() {
            document.querySelectorAll('.prof-cat-pill').forEach(p => p.classList.remove('active'));
            this.classList.add('active');
            profSelectedCat = this.getAttribute('data-cat');
            renderProfileDrills();
        });
    });

    document.getElementById('btnLogout').addEventListener('click', async (e) => {
        e.preventDefault();
        await supabase.auth.signOut();
        window.location.reload(); 
    });
    
    document.getElementById('btnUnderstand').addEventListener('click', () => { 
        document.getElementById('onboardingView').classList.add('hidden'); 
        document.getElementById('lobbyView').classList.remove('hidden'); 
        applyFreemiumLocks();
        maybeShowWhatsNew();
    });

    const btnPremium = document.getElementById('btnPremiumLogin');
    const authModal = document.getElementById('authModal');
    const closeAuthBtn = document.getElementById('closeAuthBtn');
    const tabLogin = document.getElementById('tabLogin');
    const tabRegister = document.getElementById('tabRegister');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const resetForm = document.getElementById('resetForm');
    const authMessage = document.getElementById('authMessage');
    const btnShowReset = document.getElementById('btnShowReset');

    if (btnPremium) btnPremium.addEventListener('click', () => openSalesModal());
    closeAuthBtn.addEventListener('click', () => authModal.classList.add('hidden'));

    tabLogin.addEventListener('click', () => {
        tabLogin.classList.add('active'); tabRegister.classList.remove('active');
        loginForm.classList.remove('hidden'); registerForm.classList.add('hidden'); resetForm.classList.add('hidden');
        authMessage.innerText = "";
    });
    tabRegister.addEventListener('click', () => {
        tabRegister.classList.add('active'); tabLogin.classList.remove('active');
        registerForm.classList.remove('hidden'); loginForm.classList.add('hidden'); resetForm.classList.add('hidden');
        authMessage.innerText = "";
    });
    btnShowReset.addEventListener('click', (e) => {
        e.preventDefault();
        loginForm.classList.add('hidden'); resetForm.classList.remove('hidden');
        authMessage.innerText = "";
    });

    resetForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('resetEmail').value;
        authMessage.innerText = dict[currentLang].msgProcessing;
        authMessage.style.color = "var(--text-dim)";
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) {
            authMessage.innerText = dict[currentLang].msgErrReset;
            authMessage.style.color = "var(--color-red)";
        } else {
            authMessage.innerText = dict[currentLang].msgResetSent;
            authMessage.style.color = "#22c55e";
            setTimeout(() => { tabLogin.click(); }, 3000);
        }
    });

    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fName = document.getElementById('regFirstName').value;
        const lName = document.getElementById('regLastName').value;
        const email = document.getElementById('regEmail').value;
        const password = document.getElementById('regPassword').value;
        const passConfirm = document.getElementById('regPasswordConfirm').value;
        if (password !== passConfirm) {
            authMessage.innerText = dict[currentLang].msgPassMismatch;
            authMessage.style.color = "var(--color-red)";
            return;
        }
        authMessage.innerText = dict[currentLang].msgProcessing;
        authMessage.style.color = "var(--text-dim)";
        const { data, error } = await supabase.auth.signUp({
            email, password, options: { data: { first_name: fName, last_name: lName } }
        });
        if (error) {
            authMessage.innerText = error.message; 
            authMessage.style.color = "var(--color-red)";
        } else {
            if (data && data.user) sparujDCID(data.user.id, fName, lName, email);
            authMessage.innerText = dict[currentLang].msgCreated;
            authMessage.style.color = "#22c55e"; 
            setTimeout(() => {
                authModal.classList.add('hidden');
                document.getElementById('onboardingView').classList.add('hidden');
                document.getElementById('lobbyView').classList.remove('hidden');
            }, 1500);
        }
    });

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        authMessage.innerText = dict[currentLang].msgCheck;
        authMessage.style.color = "var(--text-dim)";
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
            authMessage.innerText = dict[currentLang].msgErrLogin;
            authMessage.style.color = "var(--color-red)";
        } else {
            authMessage.innerText = dict[currentLang].msgSuccess;
            authMessage.style.color = "#22c55e";
            setTimeout(() => {
                authModal.classList.add('hidden');
                document.getElementById('onboardingView').classList.add('hidden');
                document.getElementById('lobbyView').classList.remove('hidden');
                applyFreemiumLocks();
            }, 1000);
        }
    });

    // DEV MODE 60x
    const durationTitle = document.getElementById('t_duration');
    if (durationTitle) {
        durationTitle.style.cursor = "pointer";
        durationTitle.addEventListener('dblclick', () => {
            if (TIME_MULTIPLIER === 1) {
                TIME_MULTIPLIER = 60;
                playSystemBeep(1200, 0.1); setTimeout(() => playSystemBeep(1600, 0.1), 120);
                showDevToast("DEV MODE: 60x SPEED");
            } else {
                TIME_MULTIPLIER = 1;
                playSystemBeep(600, 0.2);
                showDevToast("REAL TIME MODE: 1x");
            }
        });
    }

    // Lobby tiles
    document.querySelectorAll('.time-tile').forEach(tile => {
        tile.addEventListener('click', function() {
            if (this.classList.contains('disabled')) { openSalesModal(); return; }
            document.querySelectorAll('.tourney-tile').forEach(t => t.classList.remove('active')); 
            document.querySelectorAll('.time-tile').forEach(t => t.classList.remove('active')); 
            this.classList.add('active');
            selectedTime = parseInt(this.getAttribute('data-val')); 
            const mixTile = document.getElementById('mixTile');
            window.isTourneySeq = false;
            const isPremium = currentUserProfile && currentUserProfile.is_premium;
            if (selectedTime >= 60) { 
                document.querySelectorAll('.focus-tile').forEach(f => { f.classList.remove('active'); if (f.id !== 'mixTile') f.classList.add('disabled'); }); 
                mixTile.classList.remove('disabled'); mixTile.classList.add('active'); selectedFocus = 'Mix'; 
            } else { 
                document.querySelectorAll('.focus-tile').forEach(f => { 
                    if (f.id === 'mixTile' && !isPremium) f.classList.add('disabled');
                    else f.classList.remove('disabled');
                }); 
            } 
            checkRequirements();
        });
    });

    document.querySelectorAll('.focus-tile').forEach(tile => { 
        tile.addEventListener('click', function() { 
            if (this.classList.contains('disabled')) { openSalesModal(); return; }
            document.querySelectorAll('.tourney-tile').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.focus-tile').forEach(f => f.classList.remove('active')); 
            this.classList.add('active'); selectedFocus = this.getAttribute('data-val'); checkRequirements(); 
        }); 
    });

    document.getElementById('warmUpSeqBtn').addEventListener('click', function() { 
        document.querySelectorAll('#lobbyView .tile').forEach(t => t.classList.remove('active')); 
        this.classList.add('active'); 
        selectedTime = 15; selectedFocus = 'Tournament'; window.isTourneySeq = true; 
        checkRequirements(); 
    });

    // OCHE 57 z Lobby (Premium rovno, Free -> návod odomknutia cez Akadémiu)
    document.getElementById('oche57LobbyBtn').addEventListener('click', function() {
        if (this.classList.contains('disabled')) {
            if (o57UnlockModal) o57UnlockModal.classList.remove('hidden');
            else openSalesModal();
            return;
        }
        isAcademyMode = false;
        startOche57('standalone');
    });

    // Akadémia z Lobby (všetci prihlásení s menom a e-mailom, aj Free)
    document.getElementById('academyLobbyBtn').addEventListener('click', () => {
        if (!currentUserProfile) {
            authModal.classList.remove('hidden');
            tabLogin.click();
            authMessage.style.color = "var(--gold)";
            authMessage.innerText = dict[currentLang].acadNeedAuth;
            return;
        }
        const hasName = ((currentUserProfile.first_name || '').trim().length > 0) || ((currentUserProfile.last_name || '').trim().length > 0);
        const hasEmail = (currentUserProfile.email || '').trim().length > 0;
        if (!hasName || !hasEmail) {
            showDevToast(dict[currentLang].acadNeedProfile);
            return;
        }
        openAcademyView();
    });

    // Akadémia ovládanie
    document.getElementById('academyBackBtn').addEventListener('click', resetToLobby);
    document.getElementById('btnToggleClubSession').addEventListener('click', toggleClubSession);

    document.getElementById('acadTypeClub').addEventListener('click', async function() {
        if (!activeClubSessionId) {
            await refreshClubSession();
            if (!activeClubSessionId) {
                showDevToast(currentLang === 'SK' ? "TRÉNER EŠTE NESPUSTIL TRÉNING" : "NO ACTIVE CLUB SESSION");
                return;
            }
        }
        academyTrainingType = 'Club';
        updateAcademyUI();
    });

    document.getElementById('acadTypeHome').addEventListener('click', function() {
        academyTrainingType = 'Home';
        updateAcademyUI();
    });

    document.querySelectorAll('.acad-dur-tile').forEach(tile => {
        tile.addEventListener('click', function() {
            document.querySelectorAll('.acad-dur-tile').forEach(t => t.classList.remove('active'));
            this.classList.add('active');
            academyDuration = parseInt(this.getAttribute('data-dur'));
        });
    });

    document.getElementById('btnStartAcademy').addEventListener('click', () => {
        isAcademyMode = true;
        sessionDrillResults = [];
        sessionStartIso = new Date().toISOString();
        if (academyTrainingType === 'Club' && !(currentUserProfile && currentUserProfile.is_admin)) {
            saveActiveState({ mode: 'club_waiting', duration: academyDuration, sessionId: activeClubSessionId });
            showClubWaitingView();
            return;
        }
        if (!isDbLoaded || gamesDB['Academy'].length === 0) {
            showDevToast("Loading games...");
            return;
        }
        requestWakeLock();
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        window.isTourneySeq = false;
        selectedTime = academyDuration;
        selectedFocus = 'Academy';
        currentActiveGames = gamesDB['Academy'];
        currentBlockPlan = academyDuration === 45 ? [10, 5, 5, 10, 15] : [10, 5, 5, 10];
        currentBlockIndex = 0;
        currentGameIndex = getSmartGameIndex(currentActiveGames, currentBlockPlan[currentBlockIndex], -1);
        updateHintTexts();

        document.getElementById('btnChangeGame').classList.remove('hidden');
        document.getElementById('academyView').classList.add('hidden');
        document.getElementById('hintView').classList.remove('hidden');
    });

    // Voľba po klubovom tréningu Akadémie
    document.getElementById('btnAcadGoJdc').addEventListener('click', () => {
        startOche57('academy');
    });

    document.getElementById('btnAcadSaveNoJdc').addEventListener('click', async () => {
        const msgEl = document.getElementById('acadChoiceMsg');
        const btn = document.getElementById('btnAcadSaveNoJdc');
        btn.disabled = true;
        msgEl.style.color = "var(--text-dim)";
        msgEl.innerText = dict[currentLang].savingDb;

        const res = await saveAcademyLog(null);
        if (res && res.error) {
            msgEl.style.color = "var(--color-red)";
            msgEl.innerText = dict[currentLang].saveErrDb + res.error.message;
            btn.disabled = false;
        } else {
            msgEl.style.color = "var(--color-green)";
            msgEl.innerText = dict[currentLang].savedDb;
            setTimeout(() => {
                btn.disabled = false;
                resetToLobby();
            }, 1100);
        }
    });

    // OCHE 57 tlačidlá (s haptikou, klikom a zábleskom)
    document.querySelectorAll('.jdc-hit-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            recordJdcDart(this.getAttribute('data-hit'), this);
        });
    });

    document.getElementById('btnJdcUndo').addEventListener('click', () => {
        if (jdcHistory.length > 0) {
            jdcHistory.pop();
            try { if (navigator.vibrate) navigator.vibrate(14); } catch (e) {}
            playTapClick(false);
            saveActiveState({ mode: 'jdc', context: jdcContext, history: jdcHistory, isAcademyMode, trainingType: academyTrainingType, duration: academyDuration, sessionId: activeClubSessionId });
            renderJdcUI();
        }
    });

    document.getElementById('jdcExitBtn').addEventListener('click', () => {
        if (jdcHistory.length === 0 || confirm(dict[currentLang].confirmExitJdc)) {
            resetToLobby();
        }
    });

    document.getElementById('btnJdcDone').addEventListener('click', resetToLobby);

    // Spustenie bežného tréningu
    document.getElementById('enterBtn').addEventListener('click', () => {
        requestWakeLock();
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        isAcademyMode = false;
        sessionDrillResults = [];
        sessionStartIso = new Date().toISOString();
        currentActiveGames = gamesDB[selectedFocus]; 
        
        if (selectedTime === 30) currentBlockPlan = [10, 5, 5, 10]; 
        else if (selectedTime === 45) currentBlockPlan = [10, 5, 5, 10, 15]; 
        else if (selectedTime === 60) currentBlockPlan = [10, 5, 5, 10, 5, 10, 15]; 
        else if (selectedTime === 90) currentBlockPlan = [10, 5, 5, 10, 5, 10, 5, 10, 15, 15]; 
        else if (selectedTime === 180) currentBlockPlan = [
            10, 5, 5, 10, 5, 10, 15,
            10, 5, 5, 10, 5, 10, 15,
            10, 5, 5, 10, 5, 10, 15
        ]; 
        else if (selectedFocus === 'Tournament') currentBlockPlan = [10, 5]; 
        else currentBlockPlan = [10];
        
        currentBlockIndex = 0;
        currentGameIndex = getSmartGameIndex(currentActiveGames, currentBlockPlan[currentBlockIndex], -1);
        updateHintTexts();
        
        if (window.isTourneySeq) document.getElementById('btnChangeGame').classList.add('hidden');
        else document.getElementById('btnChangeGame').classList.remove('hidden');

        document.getElementById('lobbyView').classList.add('hidden'); 
        document.getElementById('hintView').classList.remove('hidden'); 
        document.getElementById('langToggle').classList.add('hidden'); 
        document.getElementById('infoToggle').classList.add('hidden');
    });

    document.querySelector('.back-trigger').addEventListener('click', () => { 
        document.getElementById('hintView').classList.add('hidden'); 
        if (isAcademyMode) {
            document.getElementById('academyView').classList.remove('hidden');
        } else {
            document.getElementById('lobbyView').classList.remove('hidden'); 
            document.getElementById('langToggle').classList.remove('hidden'); 
            document.getElementById('infoToggle').classList.remove('hidden'); 
        }
    });

    document.getElementById('btnChangeGame').addEventListener('click', () => { 
        let bm = currentBlockPlan[currentBlockIndex];
        let attempts = 0;
        do { 
            currentGameIndex = (currentGameIndex + 1) % currentActiveGames.length;
            attempts++; 
            const g = currentActiveGames[currentGameIndex];
            const tooLong = g.minDuration > bm;
            const tourneyBlocked = ((selectedFocus === 'Mix' || selectedFocus === 'Academy') && currentBlockIndex > 0 && g.category === 'Tournament');
            if (!tooLong && !tourneyBlocked) break;
        } while (attempts < currentActiveGames.length);
        updateHintTexts(); 
    });

    document.getElementById('hintReadyBtn').addEventListener('click', () => {
        const game = currentActiveGames[currentGameIndex];
        if (!window.playedSessionGames) window.playedSessionGames = [];
        if (game && game.uid && !window.playedSessionGames.includes(game.uid)) {
            window.playedSessionGames.push(game.uid);
        }

        document.getElementById('blockCategory').innerText = selectedFocus.toUpperCase(); 
        document.getElementById('blockTitle').innerText = currentLang === 'EN' ? game.en_title : game.sk_title; 
        document.getElementById('blockShortInstructions').innerText = currentLang === 'EN' ? game.en_short : game.sk_short;
        
        document.getElementById('hintView').classList.add('hidden'); 
        document.getElementById('timerView').classList.remove('hidden'); 
        document.getElementById('timerDisplay').classList.remove('hidden');
        
        if(document.getElementById('coachTipBox')) { document.getElementById('coachTipBox').classList.add('invisible'); document.getElementById('coachTipBox').classList.remove('hidden'); }
        if(document.getElementById('completionRing')) { document.getElementById('completionRing').classList.add('hidden'); document.getElementById('completionRing').classList.remove('ring-animate'); }
        
        let blockMins = currentBlockPlan[currentBlockIndex]; 
        timeLeft = (blockMins * 60) / TIME_MULTIPLIER; 
        timePassedInBlock = 0;
        
        currentTargets = game.targets || [];
        currentTargetIndex = 0;
        
        const targetDisp = document.getElementById('activeTargetDisplay');
        if (currentTargets.length > 0) {
            targetDisp.innerText = currentTargets[0];
            targetDisp.classList.remove('hidden');
            targetInterval = currentTargets.length > 1 ? ((blockMins * 60) / TIME_MULTIPLIER) / currentTargets.length : 0;
        } else {
            targetDisp.classList.add('hidden');
            targetInterval = 0;
        }
        
        setupBlockTracking(game, blockMins);
        currentState = 'RUNNING'; 
        startTimer();
    });

    document.getElementById('mainBtn').addEventListener('click', () => {
        if (currentState === 'RUNNING') { clearInterval(timerId); currentState = 'PAUSED'; updateTimerUI(); } 
        else if (currentState === 'PAUSED') { currentState = 'RUNNING'; startTimer(); } 
        else if (currentState === 'FINISHED') {
            currentBlockIndex++;
            if (currentBlockIndex >= currentBlockPlan.length) handleTrainingCompleted();
            else {
                currentGameIndex = getSmartGameIndex(currentActiveGames, currentBlockPlan[currentBlockIndex], currentGameIndex); 
                updateHintTexts();
                document.getElementById('timerView').classList.add('hidden'); 
                document.getElementById('hintView').classList.remove('hidden'); 
                document.getElementById('timerDisplay').classList.remove('hidden');
                if (document.getElementById('timerWrapper')) document.getElementById('timerWrapper').classList.remove('hidden');
                if (document.getElementById('blockResultCard')) document.getElementById('blockResultCard').classList.add('hidden');
                if(document.getElementById('coachTipBox')) { document.getElementById('coachTipBox').classList.add('invisible'); document.getElementById('coachTipBox').classList.remove('hidden'); }
                if(document.getElementById('completionRing')) { document.getElementById('completionRing').classList.add('hidden'); document.getElementById('completionRing').classList.remove('ring-animate'); }
            }
        }
    });

    document.querySelectorAll('.exit-trigger').forEach(trigger => trigger.addEventListener('click', resetToLobby));
    document.getElementById('btnDone').addEventListener('click', resetToLobby);
}

function getSmartGameIndex(list, blockMins, prevIndex) {
    if (window.isTourneySeq) return currentBlockIndex;
    if (!list || list.length === 0) return 0;
    if (!window.playedSessionGames) window.playedSessionGames = [];

    let progress = currentBlockPlan.length > 1 ? currentBlockIndex / (currentBlockPlan.length - 1) : 0;
    let targetPhase = 1;
    if (progress > 0.75) targetPhase = 4;
    else if (progress > 0.50) targetPhase = 3;
    else if (progress > 0.20) targetPhase = 2;

    const isEligible = (g) => {
        if (g.minDuration > blockMins) return false;
        if ((selectedFocus === 'Mix' || selectedFocus === 'Academy') && currentBlockIndex > 0 && g.category === 'Tournament') return false;
        return true;
    };

    let valid = [];
    for (let i = 0; i < list.length; i++) {
        if (list[i].phases.includes(targetPhase) && isEligible(list[i])) valid.push(i);
    }
    if (valid.length === 0) {
        for (let i = 0; i < list.length; i++) {
            if (isEligible(list[i])) valid.push(i);
        }
    }
    if (valid.length === 0) {
        for (let i = 0; i < list.length; i++) valid.push(i);
    }

    let preferred = valid.filter(i => list[i].minDuration === blockMins);
    let pool = preferred.length > 0 ? preferred : valid;
    let unplayed = pool.filter(i => !window.playedSessionGames.includes(list[i].uid));

    if (unplayed.length === 0 && pool !== valid) {
        unplayed = valid.filter(i => !window.playedSessionGames.includes(list[i].uid));
    }
    if (unplayed.length === 0) {
        const poolUids = pool.map(i => list[i].uid);
        window.playedSessionGames = window.playedSessionGames.filter(uid => !poolUids.includes(uid));
        unplayed = pool.filter(i => i !== prevIndex);
        if (unplayed.length === 0) unplayed = pool;
    }

    let chosen = unplayed[Math.floor(Math.random() * unplayed.length)];
    window.playedSessionGames.push(list[chosen].uid);
    return chosen;
}

function checkRequirements() { 
    if (selectedTime && selectedFocus && isDbLoaded) document.getElementById('enterBtn').removeAttribute('disabled'); 
    else document.getElementById('enterBtn').setAttribute('disabled', 'true'); 
}

function openSalesModal() {
    if (currentUserProfile) {
        if(document.getElementById('btnSalesToProfile')) document.getElementById('btnSalesToProfile').innerText = dict[currentLang].salesToProfile;
    } else {
        if(document.getElementById('btnSalesToProfile')) document.getElementById('btnSalesToProfile').innerText = currentLang === 'EN' ? "Already have an account? Log in" : "Už máš účet? Prihlás sa";
    }
    document.getElementById('salesModal').classList.remove('hidden');
}

function applyFreemiumLocks() {
    const isPremium = currentUserProfile && currentUserProfile.is_premium;
    
    document.querySelectorAll('.time-tile').forEach(tile => {
        const val = parseInt(tile.getAttribute('data-val'));
        if (val > 30 && !isPremium) {
            tile.classList.add('disabled');
            if (tile.classList.contains('active')) { tile.classList.remove('active'); selectedTime = null; }
        } else {
            tile.classList.remove('disabled');
        }
    });

    const mixTile = document.getElementById('mixTile');
    if (mixTile) {
        if (!isPremium) {
            mixTile.classList.add('disabled');
            if (mixTile.classList.contains('active')) { mixTile.classList.remove('active'); if (selectedFocus === 'Mix') selectedFocus = null; }
        } else {
            mixTile.classList.remove('disabled');
        }
    }

    const oche57Btn = document.getElementById('oche57LobbyBtn');
    if (oche57Btn) {
        if (!isPremium) oche57Btn.classList.add('disabled');
        else oche57Btn.classList.remove('disabled');
    }

    const acadBtn = document.getElementById('academyLobbyBtn');
    if (acadBtn) {
        acadBtn.classList.remove('hidden');
    }
    
    checkRequirements();
}

function updateHintTexts() { 
    if(currentActiveGames.length === 0 || !currentActiveGames[currentGameIndex]) return; 
    const g = currentActiveGames[currentGameIndex]; 
    const bm = currentBlockPlan[currentBlockIndex];
    const catLabel = isAcademyMode ? (currentLang === 'SK' ? 'AKADÉMIA' : 'ACADEMY') : selectedFocus.toUpperCase();
    document.getElementById('hintCategory').innerText = bm ? `${catLabel} • ${bm} MIN` : catLabel; 
    document.getElementById('hintTitle').innerText = currentLang === 'EN' ? g.en_title : g.sk_title; 
    document.getElementById('hintLongText').innerText = currentLang === 'EN' ? g.en_long : g.sk_long; 
}

function startTimer() {
    if (timerId) clearInterval(timerId);
    if (zeroWaitTimeout) { clearTimeout(zeroWaitTimeout); zeroWaitTimeout = null; }
    timerId = setInterval(() => {
        timeLeft--; timePassedInBlock++;
        if (timeLeft > 0 && targetInterval > 0) {
            let expectedIndex = Math.floor(timePassedInBlock / targetInterval);
            if (expectedIndex > currentTargetIndex && expectedIndex < currentTargets.length) {
                currentTargetIndex = expectedIndex;
                document.getElementById('activeTargetDisplay').innerText = currentTargets[currentTargetIndex];
                playSystemBeep(800, 0.15); setTimeout(() => playSystemBeep(800, 0.15), 200);
            }
        }
        if (timeLeft <= 0) {
            clearInterval(timerId); timerId = null; timeLeft = 0; currentState = 'ZERO_WAIT';
            const savePromise = finalizeCurrentBlockTracking();
            updateTimerUI();
            bellSound.volume = 1.0; bellSound.play().catch(e => console.log(e));
            zeroWaitTimeout = setTimeout(async () => {
                zeroWaitTimeout = null;
                await savePromise;
                if (currentBlockIndex >= currentBlockPlan.length - 1) {
                    handleTrainingCompleted(); 
                } else { 
                    currentState = 'FINISHED'; updateTimerUI(); 
                }
            }, 3000);
        } else updateTimerUI();
    }, 1000);
    updateTimerUI();
}

function updateTimerUI() {
    const disp = document.getElementById('timerDisplay');
    const tip = document.getElementById('coachTipBox');
    const ring = document.getElementById('completionRing');
    const btn = document.getElementById('mainBtn');
    const targetDisp = document.getElementById('activeTargetDisplay');
    const trackerBox = document.getElementById('drillTrackerBox');
    const resCard = document.getElementById('blockResultCard');
    const timerWrapper = document.getElementById('timerWrapper');
    if (!disp) return; 

    let t = TIME_MULTIPLIER !== 1 && currentState !== 'FINISHED' ? timeLeft * TIME_MULTIPLIER : timeLeft;
    disp.innerText = `${Math.floor(t / 60).toString().padStart(2, '0')}:${(t % 60).toString().padStart(2, '0')}`;
  
    if (currentState === 'FINISHED') { 
        document.getElementById('blockShortInstructions').classList.add('invisible'); 
        disp.classList.add('hidden'); 
        if (ring) ring.classList.add('hidden'); 
        if (targetDisp) targetDisp.classList.add('hidden'); 
        if (trackerBox) trackerBox.classList.add('hidden');

        if (currentBlockResult && resCard) {
            if (timerWrapper) timerWrapper.classList.add('hidden');
            if (tip) { tip.classList.remove('hidden'); tip.classList.add('invisible'); }
            resCard.classList.remove('hidden');
        } else {
            if (timerWrapper) timerWrapper.classList.remove('hidden');
            if (resCard) resCard.classList.add('hidden');
            if (tip) { 
                tip.classList.remove('hidden');
                if (selectedFocus === 'Tournament') tip.classList.add('invisible'); 
                else tip.classList.remove('invisible'); 
            } 
        }
        btn.style.visibility = 'visible'; 
    }
    else if (currentState === 'ZERO_WAIT') { 
        document.getElementById('blockShortInstructions').classList.remove('invisible'); 
        if (timerWrapper) timerWrapper.classList.remove('hidden');
        disp.classList.remove('hidden'); 
        if (tip) { tip.classList.remove('hidden'); tip.classList.add('invisible'); } 
        if (targetDisp) targetDisp.classList.add('hidden'); 
        if (trackerBox) trackerBox.classList.add('hidden');
        if (resCard) resCard.classList.add('hidden');
        if (ring) { ring.classList.remove('hidden'); void ring.offsetWidth; ring.classList.add('ring-animate'); } 
        btn.style.visibility = 'hidden'; 
    } 
    else { 
        document.getElementById('blockShortInstructions').classList.remove('invisible'); 
        if (timerWrapper) timerWrapper.classList.remove('hidden');
        disp.classList.remove('hidden'); 
        if (tip) { tip.classList.remove('hidden'); tip.classList.add('invisible'); } 
        if (targetDisp && currentTargets.length > 0) targetDisp.classList.remove('hidden'); 
        if (trackerBox) trackerBox.classList.toggle('hidden', currentBlockMetricType === 'NONE');
        if (resCard) resCard.classList.add('hidden');
        if (ring) { ring.classList.add('hidden'); ring.classList.remove('ring-animate'); } 
        btn.style.visibility = 'visible'; 
    }
  
    if (timeLeft <= (10 / TIME_MULTIPLIER) && timeLeft > 0) disp.className = timeLeft > (5 / TIME_MULTIPLIER) ? 'timer alert-pulse' : 'timer red-zone'; else disp.className = 'timer';
    if (currentState === 'PAUSED') disp.classList.add('paused'); else disp.classList.remove('paused');
    updateMainBtnText();
}

function loadDatabase() {
    fetch(CSV_URL)
    .then(response => response.text())
    .then(csvText => {
        let rows = parseCSV(csvText);
        for(let i = 1; i < rows.length; i++) {
            let r = rows[i];
            if(r.length < 7 || !r[0]) continue; 
            
            let rawCat = r[0].trim().toUpperCase();
            let cat = "";
            if (rawCat === "TOURNAMENT WARM-UP") cat = "Tournament";
            else if (rawCat === "SINGLES") cat = "Singles";
            else if (rawCat === "SCORING") cat = "Scoring";
            else if (rawCat === "DOUBLES") cat = "Doubles";
            else if (rawCat === "CHECKOUTS") cat = "Checkouts";
            else continue; 
            
            let targetsRaw = r.length > 7 && r[7] ? r[7].trim() : "";
            let targetsArr = targetsRaw ? targetsRaw.split(',').map(s => s.trim()).filter(s => s.length > 0) : [];
            let phasesRaw = r.length > 8 && r[8] ? r[8].trim() : "";
            let phasesArr = phasesRaw ? phasesRaw.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n)) : [1, 2, 3, 4];
            let minDurRaw = r.length > 9 && r[9] ? parseInt(r[9].trim()) : 10;
            let minDuration = isNaN(minDurRaw) ? 10 : minDurRaw;
            let academyRaw = r.length > 10 && r[10] ? r[10].trim().toUpperCase().replace('Á', 'A') : "NIE";
            let isAcademy = (academyRaw === "ANO" || academyRaw === "YES" || academyRaw === "TRUE");
            let metricRaw = r.length > 11 && r[11] ? r[11].trim().toUpperCase() : "NONE";
            let metricType = ['HITS', 'CHECKOUT', 'COUNT', 'NONE'].includes(metricRaw) ? metricRaw : "NONE";

            const gameObj = {
                uid: `${cat}|${r[1].trim()}|${targetsRaw}`,
                category: cat,
                en_title: r[1].trim(), sk_title: r[2].trim(),
                en_short: r[3].trim(), sk_short: r[4].trim(),
                en_long: r[5].trim(), sk_long: r[6].trim(),
                targets: targetsArr,
                phases: phasesArr,
                minDuration: minDuration,
                isAcademy: isAcademy,
                metricType: metricType
            };

            gamesDB[cat].push(gameObj);
            if (isAcademy) gamesDB['Academy'].push(gameObj);
        }
        
        gamesDB['Mix'] = [].concat(gamesDB['Tournament'], gamesDB['Singles'], gamesDB['Scoring'], gamesDB['Doubles'], gamesDB['Checkouts']);
        isDbLoaded = true;
        checkRequirements(); 
        console.log(`OCHE COACH DB loaded! Mix: ${gamesDB['Mix'].length}, Academy: ${gamesDB['Academy'].length}`);
    })
    .catch(err => console.error("Database Load Error:", err));
}

function parseCSV(str) {
    const arr = []; let quote = false;
    for (let row = 0, col = 0, c = 0; c < str.length; c++) {
        let cc = str[c], nc = str[c+1];
        arr[row] = arr[row] || []; arr[row][col] = arr[row][col] || '';
        if (cc == '"' && quote && nc == '"') { arr[row][col] += cc; ++c; continue; }
        if (cc == '"') { quote = !quote; continue; }
        if (cc == ',' && !quote) { ++col; continue; }
        if (cc == '\r' && nc == '\n' && !quote) { ++row; col = 0; ++c; continue; }
        if (cc == '\n' && !quote) { ++row; col = 0; continue; }
        if (cc == '\r' && !quote) { ++row; col = 0; continue; }
        arr[row][col] += cc;
    }
    return arr;
}

async function sparujDCID(userId, firstName, lastName, email) {
    try {
        const MASTER_USERS_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSWWdHKHJ8Te8u3ddgaXLlqAEmFHkgBQj3I8YByX5nkYp2LTIt6twgsCRtVel7sp3ueWpOaeTEmP34s/pub?gid=0&single=true&output=csv";
        const normalize = (str) => !str ? "" : str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const normalizeEmail = (mail) => {
            if (!mail) return "";
            let cleaned = mail.toLowerCase().trim();
            if (cleaned.includes('@gmail.com')) {
                let parts = cleaned.split('@');
                parts[0] = parts[0].replace(/\./g, '');
                cleaned = parts.join('@');
            }
            return cleaned;
        };
        const getEditDistance = (a, b) => {
            if (a.length === 0) return b.length;
            if (b.length === 0) return a.length;
            const matrix = [];
            for (let i = 0; i <= b.length; i++) matrix[i] = [i];
            for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
            for (let i = 1; i <= b.length; i++) {
                for (let j = 1; j <= a.length; j++) {
                    matrix[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
                        ? matrix[i - 1][j - 1]
                        : Math.min(matrix[i - 1][j - 1] + 1, Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1));
                }
            }
            return matrix[b.length][a.length];
        };

        const userEmail = normalizeEmail(email);
        const userFullName = normalize(firstName) + normalize(lastName);
        const userFullNameRev = normalize(lastName) + normalize(firstName); 
        const response = await fetch(MASTER_USERS_URL);
        if (!response.ok) return; 
        const rows = parseCSV(await response.text());
        let matchedDcId = null;

        for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            if (row.length < 4 || !row[2]) continue; 
            const rowDcId = row[2].trim();
            const rowEmail = normalizeEmail(row[3]);
            const rowFullName = normalize(row[1]) + normalize(row[0]);
            if ((userEmail && rowEmail && userEmail === rowEmail) || userFullName === rowFullName || userFullNameRev === rowFullName) {
                matchedDcId = rowDcId; break;
            }
        }
        if (!matchedDcId && userFullName.length > 5) {
            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                if (row.length < 4 || !row[2]) continue;
                const rowDcId = row[2].trim();
                const rowFullName = normalize(row[1]) + normalize(row[0]);
                if (getEditDistance(userFullName, rowFullName) <= 2 || getEditDistance(userFullNameRev, rowFullName) <= 2) {
                    matchedDcId = rowDcId; break;
                }
            }
        }
        if (matchedDcId) {
            let attempts = 0, errorOccurred = true;
            while (errorOccurred && attempts < 5) {
                attempts++;
                await new Promise(resolve => setTimeout(resolve, 600));
                const { error } = await supabase.from('profiles').update({ dc_id: matchedDcId }).eq('id', userId);
                if (!error) errorOccurred = false;
            }
        }
    } catch (error) { console.error("Chyba párovania:", error); }
}

// --- SERVICE WORKER & 1-KLIKOVÁ AKTUALIZÁCIA ---
function showUpdateBanner() {
    const banner = document.getElementById('updateBanner');
    if (banner) banner.classList.remove('hidden');
}

function initServiceWorkerUpdates() {
    if (!('serviceWorker' in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.register('sw.js').then(reg => {
        if (reg.waiting && hadController) {
            swWaitingWorker = reg.waiting;
            showUpdateBanner();
        }
        reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    swWaitingWorker = newWorker;
                    showUpdateBanner();
                }
            });
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                reg.update().catch(() => {});
            }
        });
    }).catch(err => console.error('SW registrácia chyba:', err));

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swUpdateTriggered) {
            window.location.reload();
        } else if (hadController) {
            showUpdateBanner();
        }
    });
}

let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: minimal-ui)').matches || window.navigator.standalone || localStorage.getItem('ocheCoach_installed') === 'true';
    if (isStandalone) return; 
    deferredPrompt = e;
    const pwaInstallModal = document.getElementById('pwaInstallModal');
    if (pwaInstallModal) {
        pwaInstallModal.classList.remove('hidden');
        setTimeout(() => { pwaInstallModal.style.transform = 'translate(-50%, 0)'; }, 50);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const pwaInstallModal = document.getElementById('pwaInstallModal');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: minimal-ui)').matches || window.navigator.standalone || localStorage.getItem('ocheCoach_installed') === 'true';
    if (pwaInstallModal) {
        if (isStandalone) pwaInstallModal.remove();
        else pwaInstallModal.classList.add('hidden');
    }
    const btnInstallConfirm = document.getElementById('btnInstallConfirm');
    const closeInstallBtn = document.getElementById('closeInstallBtn');

    if (btnInstallConfirm) {
        btnInstallConfirm.addEventListener('click', async () => {
            if (deferredPrompt) {
                deferredPrompt.prompt();
                const { outcome } = await deferredPrompt.userChoice;
                if (outcome === 'accepted') localStorage.setItem('ocheCoach_installed', 'true');
                deferredPrompt = null;
            }
            pwaInstallModal.style.transform = 'translate(-50%, 150%)';
            setTimeout(() => { pwaInstallModal.classList.add('hidden'); }, 400);
        });
    }
    if (closeInstallBtn) {
        closeInstallBtn.addEventListener('click', () => {
            pwaInstallModal.style.transform = 'translate(-50%, 150%)';
            setTimeout(() => { pwaInstallModal.classList.add('hidden'); }, 400);
        });
    }
});

window.addEventListener('appinstalled', () => {
    localStorage.setItem('ocheCoach_installed', 'true');
    const pwaInstallModal = document.getElementById('pwaInstallModal');
    if(pwaInstallModal) pwaInstallModal.classList.add('hidden');
    deferredPrompt = null;
});
loadDatabase();
initServiceWorkerUpdates();
