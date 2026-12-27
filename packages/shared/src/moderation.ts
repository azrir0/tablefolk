export interface ModerationNameResult {
  ok: boolean;
  cleaned: string;
  reason?: string;
}

export interface ModerationTextResult {
  censored: string;
  wasCensored: boolean;
  blocked: boolean;
  reason?: string;
}

type SeverityTier = "severe" | "sexual" | "profanity";

interface CompiledEntry {
  term: string;
  tier: SeverityTier;
  wholeWord: boolean;
  exactPattern: RegExp;
  searchPattern: RegExp;
}

// Zero-width, bidi override, soft hyphen, and invisible filler codepoints
const INVISIBLE_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u034F\u061C\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]/g;

// Combining diacritical marks stripped after NFKD decomposition
const COMBINING_MARKS_RE =
  /[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;

// Case-sensitive Cyrillic / Greek homoglyphs mapped BEFORE lowercasing
const UPPER_CONFUSABLES: Record<string, string> = {
  // Cyrillic uppercase
  "\u0410": "a", // А
  "\u0412": "b", // В
  "\u0421": "c", // С
  "\u0415": "e", // Е
  "\u0401": "e", // Ё
  "\u0404": "e", // Є
  "\u0492": "f", // Ғ
  "\u041D": "h", // Н
  "\u04BA": "h", // Һ
  "\u0406": "i", // І
  "\u0407": "i", // Ї
  "\u04C0": "i", // Ӏ
  "\u0408": "j", // Ј
  "\u041A": "k", // К
  "\u049A": "k", // Қ
  "\u041C": "m", // М
  "\u041E": "o", // О
  "\u04E8": "o", // Ө
  "\u0420": "p", // Р
  "\u0405": "s", // Ѕ
  "\u0422": "t", // Т
  "\u0423": "y", // У
  "\u04AE": "y", // Ү
  "\u0425": "x", // Х
  "\u041F": "n", // П
  "\u0417": "e", // З
  // Greek uppercase
  "\u0391": "a", // Α
  "\u0392": "b", // Β
  "\u0395": "e", // Ε
  "\u0396": "z", // Ζ
  "\u0397": "h", // Η
  "\u0399": "i", // Ι
  "\u039A": "k", // Κ
  "\u039C": "m", // Μ
  "\u039D": "n", // Ν
  "\u039F": "o", // Ο
  "\u03A1": "p", // Ρ
  "\u03F9": "c", // Ϲ
  "\u03A4": "t", // Τ
  "\u03A5": "y", // Υ
  "\u03A7": "x", // Χ
};

// Lowercase Cyrillic / Greek / Latin-extended confusables
const LOWER_CONFUSABLES: Record<string, string> = {
  // Cyrillic lowercase
  "\u0430": "a", // а
  "\u0432": "b", // в
  "\u0441": "c", // с
  "\u0435": "e", // е
  "\u0451": "e", // ё
  "\u0454": "e", // є
  "\u0493": "f", // ғ
  "\u043D": "h", // н
  "\u04BB": "h", // һ
  "\u0456": "i", // і
  "\u0457": "i", // ї
  "\u04CF": "i", // ӏ
  "\u0458": "j", // ј
  "\u043A": "k", // к
  "\u049B": "k", // қ
  "\u043C": "m", // м
  "\u043E": "o", // о
  "\u04E9": "o", // ө
  "\u0440": "p", // р
  "\u0455": "s", // ѕ
  "\u0442": "t", // т
  "\u0443": "y", // у
  "\u04AF": "y", // ү
  "\u0445": "x", // х
  "\u043F": "n", // п
  "\u0433": "r", // г
  "\u0437": "e", // з
  // Greek lowercase
  "\u03B1": "a", // α
  "\u03B2": "b", // β
  "\u03B5": "e", // ε
  "\u03B6": "z", // ζ
  "\u03B7": "n", // η
  "\u03B9": "i", // ι
  "\u03BA": "k", // κ
  "\u03BC": "m", // μ
  "\u03BD": "v", // ν
  "\u03BF": "o", // ο
  "\u03C1": "p", // ρ
  "\u03C2": "s", // ς
  "\u03C3": "s", // σ
  "\u03F2": "c", // ϲ
  "\u03C4": "t", // τ
  "\u03C5": "u", // υ
  "\u03C7": "x", // χ
  "\u03C9": "w", // ω
  // Latin-extended & typographic lookalikes
  "\u0131": "i", // ı (dotless i)
  "\u0142": "l", // ł
  "\u00F8": "o", // ø
  "\u00F0": "d", // ð
  "\u00FE": "th", // þ
  "\u00DF": "ss", // ß
  "\u00E6": "ae", // æ
  "\u0153": "oe", // œ
  "\u0111": "d", // đ
  "\u014B": "n", // ŋ
  "\u0192": "f", // ƒ
};

function foldEnclosedAscii(input: string): string {
  let out = "";
  for (const ch of input) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x24b6 && cp <= 0x24cf) {
      // Ⓐ-Ⓩ
      out += String.fromCharCode(97 + (cp - 0x24b6));
    } else if (cp >= 0x24d0 && cp <= 0x24e9) {
      // ⓐ-ⓩ
      out += String.fromCharCode(97 + (cp - 0x24d0));
    } else if (cp >= 0x1f130 && cp <= 0x1f149) {
      // 🄰-🅉
      out += String.fromCharCode(97 + (cp - 0x1f130));
    } else if (cp >= 0x1f150 && cp <= 0x1f169) {
      // 🅐-🅩
      out += String.fromCharCode(97 + (cp - 0x1f150));
    } else if (cp >= 0x1f170 && cp <= 0x1f189) {
      // 🅰-🆉
      out += String.fromCharCode(97 + (cp - 0x1f170));
    } else if (cp >= 0x1f1e6 && cp <= 0x1f1ff) {
      // Regional indicator 🇦-🇿
      out += String.fromCharCode(97 + (cp - 0x1f1e6));
    } else {
      out += ch;
    }
  }
  return out;
}

function foldUnicodeConfusables(input: string): string {
  const noInvisible = input.replace(INVISIBLE_RE, "");
  const enclosedFolded = foldEnclosedAscii(noInvisible);
  const decomposed = enclosedFolded.normalize("NFKD").replace(COMBINING_MARKS_RE, "");

  let out = "";
  for (const ch of decomposed) {
    const upperMapped = UPPER_CONFUSABLES[ch];
    if (upperMapped !== undefined) {
      out += upperMapped;
      continue;
    }
    const lower = ch.toLowerCase();
    const lowerMapped = LOWER_CONFUSABLES[lower];
    out += lowerMapped !== undefined ? lowerMapped : lower;
  }
  return out;
}

function applyLeetspeak(input: string, oneAsL: boolean): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    switch (ch) {
      case "0":
        out += "o";
        break;
      case "1":
      case "!":
      case "|":
        out += oneAsL ? "l" : "i";
        break;
      case "3":
      case "\u20AC": // €
        out += "e";
        break;
      case "4":
      case "@":
        out += "a";
        break;
      case "5":
      case "$":
        out += "s";
        break;
      case "7":
      case "+":
        out += "t";
        break;
      case "8":
        out += "b";
        break;
      case "\u00A3": // £
        out += "l";
        break;
      case "\u00A5": // ¥
        out += "y";
        break;
      default:
        out += ch;
    }
  }
  return out.replace(/ph/g, "f");
}

function collapseExcessRepeats(input: string): string {
  return input.replace(/([a-z])\1{2,}/g, "$1$1");
}

/**
 * Normalizes user text for moderation matching:
 * - Strips invisible/zero-width characters and combining diacritics (NFKD)
 * - Folds enclosed Unicode letters, Cyrillic, Greek, and Latin-extended confusables
 * - Applies leetspeak substitutions (0->o, 1/!/|->i, 3->e, 4/@->a, 5/$->s, 7/+->t, 8->b, ph->f)
 * - Collapses 3+ repeated consecutive letters to 2 while preserving legitimate double letters
 */
export function normalizeForModeration(input: string): string {
  if (!input) return "";
  const folded = foldUnicodeConfusables(input);
  const leet = applyLeetspeak(folded, false);
  const collapsed = collapseExcessRepeats(leet);
  return collapsed.replace(/\s+/g, " ").trim();
}

// Innocent words that legitimately contain a root-matchable substring.
// Masked out prior to substring/root checks (while keeping exact whole-word checks intact).
const INNOCENT_ALLOWLIST = [
  "scunthorpe",
  "shiitake",
  "mishit",
  "mishits",
  "ashkenazi",
  "ashkenazim",
  "milford",
  "retardant",
  "retardants",
  "fukushima",
  "fukuoka",
  "fuchsite",
  "swanky",
  "bismuth",
  "sclerotic",
  "cocktail",
  "cocktails",
  "peacock",
  "peacocks",
  "cockpit",
  "cockpits",
  "cockatoo",
  "cockatoos",
  "cockroach",
  "cockroaches",
  "hancock",
  "shuttlecock",
  "weathercock",
  "poppycock",
  "woodcock",
  "cockerel",
  "stopcock",
  "dickens",
  "dickensian",
  "therapist",
  "therapists",
  "basement",
  "basements",
  "saturday",
  "saturdays",
  "assassin",
  "assassins",
  "assassinate",
  "assistant",
  "assistants",
  "classic",
  "classics",
  "classical",
  "compass",
  "compasses",
  "analysis",
  "analyses",
  "analyst",
  "analysts",
  "analytic",
  "analytics",
  "analyze",
  "canal",
  "canals",
  "document",
  "documents",
  "documented",
  "documentary",
  "snicker",
  "snickers",
  "snickerdoodle",
  "hoover",
  "skillet",
  "skillets",
  "harbor",
  "harbors",
  "harborreach",
  "button",
  "buttons",
  "butter",
  "butterfly",
  "butterscotch",
  "title",
  "titles",
  "spice",
  "spices",
  "spicy",
  "shell",
  "shells",
  "seashell",
  "nutshell",
  "eggshell",
  "hello",
  "dish",
  "dishes",
  "skill",
  "skills",
  "skilled",
  "scrap",
  "scraps",
  "scrapbook",
  "crape",
  "scrape",
  "grape",
  "grapes",
  "grapefruit",
  "night",
  "nights",
  "knight",
  "knights",
  "class",
  "classes",
  "classy",
  "pass",
  "passes",
  "passed",
  "passing",
  "grass",
  "grassy",
  "count",
  "counts",
  "counter",
  "country",
  "countries",
  "montenegro",
  "nigeria",
  "nigerian",
  "niger",
  "pakistan",
  "pakistani",
  "japan",
  "japanese",
  "raccoon",
  "raccoons",
  "cocoon",
  "tycoon",
  "lagoon",
  "baboon",
  "balloon",
  "cartoon",
  "saloon",
  "monsoon",
  "bassoon",
  "schooner",
  "afternoon",
  "lollipop",
  "torpedo",
  "pedometer",
  "orthopedic",
  "encyclopedia",
  "essex",
  "sussex",
  "middlesex",
  "wessex",
  "unisex",
  "sextant",
  "sextet",
];

// ============================================================================
// TIER 1: SEVERE SLURS & HATE SPEECH (Zero tolerance: blocked in chat, rejected everywhere)
// ============================================================================

// Root-matchable severe slurs (unambiguous even inside compound names like "NiggerSlayer")
const SEVERE_ROOT_TERMS: readonly string[] = [
  "nigger",
  "niggers",
  "nigga",
  "niggas",
  "niggaz",
  "niggah",
  "nigglet",
  "niglet",
  "sandnigger",
  "porchmonkey",
  "jigaboo",
  "jiggaboo",
  "pickaninny",
  "spearchucker",
  "golliwog",
  "tarbaby",
  "faggot",
  "faggots",
  "fagot",
  "fagots",
  "faggit",
  "fagget",
  "faggy",
  "tranny",
  "trannies",
  "shemale",
  "shemales",
  "retard",
  "retards",
  "retarded",
  "mongoloid",
  "wetback",
  "wetbacks",
  "towelhead",
  "raghead",
  "cameljockey",
  "zipperhead",
  "slanteye",
  "chinaman",
  "pajeet",
  "redskin",
  "redskins",
  "christkiller",
  "jewkiller",
  "mudshark",
  "neonazi",
  "nazism",
  "hitler",
  "heilhitler",
  "siegheil",
  "whitepower",
  "whitesupremacy",
  "kukluxklan",
  "kluxklan",
  "swastika",
  "untermensch",
  "gasjews",
  "killjews",
  "killalljews",
  "killblacks",
  "killallblacks",
  "killgays",
  "killallgays",
  "killmuslims",
  "killtrans",
  "lynchblacks",
  "pedophile",
  "pedophiles",
  "paedophile",
  "paedophiles",
  "pedobear",
  "childporn",
  "kiddieporn",
  "lolicon",
  "shotacon",
  "killyourself",
  "killurself",
  "gohangyourself",
  "neckyourself",
];

// Whole-word severe slurs (short or could appear inside innocent words like night/spice/raccoon/ashkenazi)
const SEVERE_WHOLE_WORD_TERMS: readonly string[] = [
  "nig",
  "nigs",
  "negro",
  "negroes",
  "negros",
  "fag",
  "fags",
  "dyke",
  "dykes",
  "kike",
  "kikes",
  "kyke",
  "kykes",
  "heeb",
  "heebs",
  "hymie",
  "yid",
  "yids",
  "chink",
  "chinks",
  "gook",
  "gooks",
  "spic",
  "spics",
  "spick",
  "spicks",
  "coon",
  "coons",
  "beaner",
  "beaners",
  "wop",
  "wops",
  "jap",
  "japs",
  "paki",
  "pakis",
  "darkie",
  "darkies",
  "darky",
  "sambo",
  "injun",
  "injuns",
  "honky",
  "honkey",
  "honkies",
  "whitey",
  "gypo",
  "gyppo",
  "pikey",
  "kaffir",
  "kafir",
  "coolie",
  "spastic",
  "spaz",
  "nazi",
  "nazis",
  "pedo",
  "pedos",
  "loli",
  "kys",
  "sodomite",
];

// Exact raw tokens (never stretch-matched so "okkk" does not trigger "kkk")
const SEVERE_EXACT_RAW_TOKENS = new Set<string>(["kkk", "1488"]);

// Unambiguous long severe slurs checked even when spaces are injected ("n i g g e r" or "ni gg er")
const SEVERE_SPACED_PHRASES: readonly string[] = [
  "nigger",
  "nigga",
  "faggot",
  "sandnigger",
  "porchmonkey",
  "jigaboo",
  "towelhead",
  "raghead",
  "wetback",
  "shemale",
  "tranny",
  "mongoloid",
  "heilhitler",
  "siegheil",
  "whitepower",
  "kukluxklan",
  "killyourself",
  "killurself",
  "childporn",
  "kiddieporn",
  "pedophile",
  "paedophile",
  "gasjews",
  "killjews",
  "killblacks",
  "killgays",
];

// ============================================================================
// TIER 2: SEXUAL / EXPLICIT / NSFW / ANATOMICAL / HARASSMENT TERMS
// (Strictly rejected in display names, bios, café names; censored with * in chat)
// ============================================================================

const SEXUAL_ROOT_TERMS: readonly string[] = [
  "porn",
  "porno",
  "pornhub",
  "pornstar",
  "brazzers",
  "xvideos",
  "xnxx",
  "redtube",
  "youporn",
  "onlyfans",
  "chaturbate",
  "camgirl",
  "camwhore",
  "hentai",
  "ecchi",
  "ahegao",
  "nsfw",
  "rule34",
  "pussy",
  "pussies",
  "penis",
  "penises",
  "vagina",
  "vaginas",
  "vulva",
  "clitoris",
  "labia",
  "scrotum",
  "testicle",
  "testicles",
  "ballsack",
  "nutsack",
  "foreskin",
  "smegma",
  "dildo",
  "dildos",
  "vibrator",
  "fleshlight",
  "buttplug",
  "butthole",
  "buttsex",
  "buttfuck",
  "buttcheek",
  "analsex",
  "analplug",
  "analbeads",
  "analfuck",
  "analking",
  "analqueen",
  "anallover",
  "anallord",
  "analboy",
  "analgirl",
  "blowjob",
  "handjob",
  "footjob",
  "rimjob",
  "titjob",
  "boobjob",
  "titfuck",
  "titty",
  "titties",
  "tittyfuck",
  "bigtits",
  "hottits",
  "nicetits",
  "showtits",
  "boob",
  "boobs",
  "boobie",
  "boobies",
  "nipple",
  "nipples",
  "areola",
  "cumshot",
  "cumslut",
  "cumdump",
  "cumming",
  "cumlord",
  "cumking",
  "cumqueen",
  "cumboy",
  "cumgirl",
  "eatcum",
  "jizz",
  "jizzing",
  "sperm",
  "semendemon",
  "cocksucker",
  "cockhead",
  "bigcock",
  "smallcock",
  "suckcock",
  "eatcock",
  "mycock",
  "cockboy",
  "cockman",
  "cockking",
  "cocklord",
  "cockmaster",
  "dickhead",
  "dickwad",
  "dickweed",
  "dicksucker",
  "bigdick",
  "smalldick",
  "suckdick",
  "eatdick",
  "mydick",
  "dickboy",
  "dickman",
  "dickking",
  "dicklord",
  "dickmaster",
  "orgasm",
  "orgasms",
  "orgasmic",
  "ejaculate",
  "ejaculation",
  "masturbate",
  "masturbating",
  "masturbation",
  "cunnilingus",
  "fellatio",
  "gangbang",
  "bukkake",
  "creampie",
  "deepthroat",
  "threesome",
  "foursome",
  "doggystyle",
  "teabagging",
  "muffdiver",
  "queef",
  "boner",
  "boners",
  "erection",
  "erections",
  "horny",
  "sexy",
  "sexting",
  "sextoy",
  "sexdoll",
  "sexslave",
  "sexchat",
  "sexcam",
  "sexgod",
  "sexshop",
  "sexpot",
  "sexbot",
  "hotsex",
  "oralsex",
  "cybersex",
  "phonesex",
  "milf",
  "milfs",
  "slut",
  "sluts",
  "slutty",
  "whore",
  "whores",
  "whoring",
  "skank",
  "skanky",
  "nympho",
  "nymphomaniac",
  "prostitute",
  "prostitutes",
  "brothel",
  "stripper",
  "striptease",
  "bdsm",
  "bondage",
  "dominatrix",
  "fetish",
  "upskirt",
  "cameltoe",
  "panties",
  "lingerie",
  "incest",
  "bestiality",
  "zoophilia",
  "necrophilia",
  "molest",
  "molester",
  "molestation",
  "pervert",
  "perverts",
  "voyeur",
  "fapping",
  "jerkoff",
  "jackoff",
  "circlejerk",
  "nudity",
  "sugardaddy",
  "genitalia",
  "genitals",
  "phallus",
  "phallic",
  "sodomy",
  "playboy",
];

const SEXUAL_WHOLE_WORD_TERMS: readonly string[] = [
  "sex",
  "sext",
  "sexual",
  "sexually",
  "sexuality",
  "anal",
  "cum",
  "cums",
  "cock",
  "cocks",
  "dick",
  "dicks",
  "tit",
  "tits",
  "clit",
  "clits",
  "semen",
  "rape",
  "raped",
  "rapes",
  "raper",
  "raping",
  "rapist",
  "rapists",
  "nude",
  "nudes",
  "naked",
  "erotic",
  "erotica",
  "smut",
  "smutty",
  "fap",
  "faps",
  "dilf",
  "gilf",
  "thot",
  "thots",
  "hoe",
  "hoes",
  "pimp",
  "pimps",
  "hooker",
  "hookers",
  "harlot",
  "strumpet",
  "perv",
  "pervs",
  "grope",
  "groping",
  "groper",
  "pubic",
  "pube",
  "pubes",
  "crotch",
  "genital",
  "thong",
  "thongs",
  "shag",
  "shags",
  "shagged",
  "shagging",
  "booby",
  "hardon",
  "r34",
];

const SEXUAL_EXACT_RAW_TOKENS = new Set<string>(["xxx"]);

// ============================================================================
// TIER 3: PROFANITY / VULGAR INSULTS
// (Strictly rejected in display names & safe text; censored with * in chat)
// ============================================================================

const PROFANITY_ROOT_TERMS: readonly string[] = [
  "fuck",
  "fucks",
  "fucked",
  "fucker",
  "fuckers",
  "fucking",
  "fuckin",
  "fuckface",
  "fuckhead",
  "fuckwit",
  "fucktard",
  "fuckboy",
  "fuckboi",
  "fuckoff",
  "fuckyou",
  "motherfucker",
  "motherfucking",
  "motherfuck",
  "clusterfuck",
  "mindfuck",
  "fvck",
  "fuxk",
  "shit",
  "shits",
  "shite",
  "shitty",
  "shitting",
  "shitter",
  "shitted",
  "bullshit",
  "horseshit",
  "dipshit",
  "apeshit",
  "batshit",
  "chickenshit",
  "dogshit",
  "holyshit",
  "shithead",
  "shitface",
  "shitshow",
  "shitpost",
  "shithole",
  "shitbag",
  "shittalk",
  "bitch",
  "bitches",
  "bitching",
  "bitchy",
  "bitched",
  "bitchass",
  "bitchface",
  "sonofabitch",
  "asshole",
  "assholes",
  "asswipe",
  "asshat",
  "assface",
  "asslick",
  "asslicker",
  "assfuck",
  "assclown",
  "arsehole",
  "arseholes",
  "dumbass",
  "jackass",
  "smartass",
  "fatass",
  "badass",
  "kickass",
  "lardass",
  "kissass",
  "punkass",
  "lazyass",
  "bigass",
  "eatass",
  "myass",
  "urass",
  "yourass",
  "assman",
  "assboy",
  "assgirl",
  "assking",
  "assqueen",
  "assmaster",
  "bastard",
  "bastards",
  "cunt",
  "cunts",
  "cunty",
  "cuntface",
  "cuntbag",
  "wanker",
  "wankers",
  "wanking",
  "wankstain",
  "bollocks",
  "bellend",
  "knobhead",
  "nobhead",
  "douchebag",
  "douchecanoe",
  "scumbag",
  "twatwaffle",
  "twatface",
  "pissoff",
  "pisshead",
  "pissflap",
  "bullcrap",
  "goddamn",
  "goddamnit",
  "goddamned",
  "dammit",
];

const PROFANITY_WHOLE_WORD_TERMS: readonly string[] = [
  "ass",
  "asses",
  "arse",
  "arses",
  "fck",
  "fuk",
  "mofo",
  "btch",
  "shiz",
  "twat",
  "twats",
  "wank",
  "wanks",
  "piss",
  "pissed",
  "pissing",
  "pisser",
  "prick",
  "pricks",
  "douche",
  "douches",
  "tosser",
  "pillock",
  "crap",
  "craps",
  "crappy",
  "crapping",
  "crapped",
  "turd",
  "turds",
  "damn",
  "damned",
  "stfu",
  "wtf",
  "gtfo",
  "omfg",
  "lmfao",
  "tard",
  "tards",
];

// Build stretch-aware regex from a canonical lowercase term:
// Single letter c -> c+ ; double letter cc -> c{2,} (so "ass" never matches "as", "boob" never matches "bob")
function buildStretchSource(term: string): string {
  let out = "";
  let i = 0;
  while (i < term.length) {
    const ch = term[i]!;
    let run = 1;
    while (i + run < term.length && term[i + run] === ch) {
      run++;
    }
    const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out += run >= 2 ? `${escaped}{${run},}` : `${escaped}+`;
    i += run;
  }
  return out;
}

function compileEntries(
  terms: readonly string[],
  tier: SeverityTier,
  wholeWord: boolean
): CompiledEntry[] {
  return terms.map((term) => {
    const src = buildStretchSource(term);
    return {
      term,
      tier,
      wholeWord,
      exactPattern: new RegExp(`^${src}$`),
      searchPattern: new RegExp(src),
    };
  });
}

const ALL_ENTRIES: CompiledEntry[] = [
  ...compileEntries(SEVERE_ROOT_TERMS, "severe", false),
  ...compileEntries(SEVERE_WHOLE_WORD_TERMS, "severe", true),
  ...compileEntries(SEXUAL_ROOT_TERMS, "sexual", false),
  ...compileEntries(SEXUAL_WHOLE_WORD_TERMS, "sexual", true),
  ...compileEntries(PROFANITY_ROOT_TERMS, "profanity", false),
  ...compileEntries(PROFANITY_WHOLE_WORD_TERMS, "profanity", true),
];

const SEVERE_ENTRIES = ALL_ENTRIES.filter((e) => e.tier === "severe");

const SEVERE_SPACED_REGEXES = SEVERE_SPACED_PHRASES.map(
  (term) => new RegExp(buildStretchSource(term))
);

// Sort allowlist longest-first so compound innocent words mask cleanly before shorter ones
const ALLOWLIST_PATTERNS = [...INNOCENT_ALLOWLIST]
  .sort((a, b) => b.length - a.length)
  .map((word) => new RegExp(word, "g"));

function maskAllowlistedWords(normalizedAlpha: string): string {
  let masked = normalizedAlpha;
  for (const re of ALLOWLIST_PATTERNS) {
    masked = masked.replace(re, (m) => " ".repeat(m.length));
  }
  return masked;
}

interface TokenSpan {
  raw: string;
  start: number;
  end: number;
  coreStart: number;
  coreEnd: number;
  coreRaw: string;
}

const LEADING_PUNCT_RE = /^[([{"'`.,;:?~_\-*/\\]+/;
const TRAILING_PUNCT_RE = /[)\]}"'`.,;:!?~_\-*/\\]+$/;
const TRAILING_SOFT_PUNCT_RE = /[)\]}"'`.,;:?~_\-*/\\]+$/;

function tokenizeWithSpans(input: string): TokenSpan[] {
  const tokens: TokenSpan[] = [];
  const re = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;

    const leadMatch = raw.match(LEADING_PUNCT_RE);
    const leadLen = leadMatch ? leadMatch[0].length : 0;

    // Strip trailing sentence punctuation (keep trailing '!' ONLY if it might be part of a word like "naz!")
    const afterLead = raw.slice(leadLen);
    const trailSoftMatch = afterLead.match(TRAILING_SOFT_PUNCT_RE);
    const trailSoftLen = trailSoftMatch ? trailSoftMatch[0].length : 0;
    const coreStart = start + leadLen;
    const coreEnd = Math.max(coreStart, end - trailSoftLen);
    const coreRaw = input.slice(coreStart, coreEnd);

    tokens.push({ raw, start, end, coreStart, coreEnd, coreRaw });
  }
  return tokens;
}

// Split CamelCase / PascalCase and separator-delimited segments (e.g. "BigDick69" -> ["Big", "Dick", "69"])
function splitSubParts(coreRaw: string): string[] {
  const parts: string[] = [];
  // First split on explicit punctuation separators
  const sepParts = coreRaw.split(/[._\-*/\\~`'^+,:;!?()[\]{}]+/).filter(Boolean);
  for (const seg of sepParts) {
    parts.push(seg);
    // Split CamelCase boundaries: lowercase/digit/leet->Uppercase or Uppercase->Uppercase+lowercase
    const camelSplit = seg
      .replace(/([a-z\u00DF-\u00FF])([A-Z\u00C0-\u00DE])/g, "$1 $2")
      .replace(/([0-9!$@])([A-Z\u00C0-\u00DE][a-z\u00DF-\u00FF])/g, "$1 $2")
      .replace(/([A-Z\u00C0-\u00DE]+)([A-Z\u00C0-\u00DE][a-z\u00DF-\u00FF])/g, "$1 $2")
      .split(" ")
      .filter(Boolean);
    if (camelSplit.length > 1) {
      parts.push(...camelSplit);
    }
    // Also strip purely leading/trailing digits (e.g., "rapist99" -> "rapist", "69dick" -> "dick")
    const strippedEdges = seg.replace(/^\d+|\d+$/g, "");
    if (strippedEdges && strippedEdges !== seg && /[a-zA-Z]/.test(strippedEdges)) {
      parts.push(strippedEdges);
      const camelEdge = strippedEdges
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
        .split(" ")
        .filter(Boolean);
      if (camelEdge.length > 1) {
        parts.push(...camelEdge);
      }
    }
  }
  return parts;
}

// Generate normalized candidate strings (alpha-only) for a single piece
function buildCandidatesForPiece(piece: string): string[] {
  const set = new Set<string>();

  const folded = foldUnicodeConfusables(piece);
  const hasOneLike = /[1!|]/.test(folded);

  const addCandidate = (s: string) => {
    const cleaned = s.replace(/[^a-z]/g, "");
    if (cleaned) {
      set.add(cleaned);
      if (cleaned.includes("ph")) {
        set.add(cleaned.replace(/ph/g, "f"));
      }
    }
  };

  // 1. Raw folded (no leetspeak, preserves natural letters and strips punctuation like trailing '!')
  addCandidate(collapseExcessRepeats(folded));

  // 2. Strip trailing '!' before leetspeak (so "ass!" -> "ass", "shit!" -> "shit")
  const noTrailBang = folded.replace(/!+$/, "");
  if (noTrailBang !== folded) {
    addCandidate(collapseExcessRepeats(applyLeetspeak(noTrailBang, false)));
    if (/[1!|]/.test(noTrailBang)) {
      addCandidate(collapseExcessRepeats(applyLeetspeak(noTrailBang, true)));
    }
  }

  // 3. Full leetspeak with 1/!/| -> i (catches "b!tch", "sh1t", "naz!", "n1gg3r")
  addCandidate(collapseExcessRepeats(applyLeetspeak(folded, false)));

  // 4. Full leetspeak with 1/!/| -> l (catches "s1ut", "a55ho1e", "c1it", "an41")
  if (hasOneLike) {
    addCandidate(collapseExcessRepeats(applyLeetspeak(folded, true)));
  }

  return Array.from(set);
}

function tierRank(tier: SeverityTier | null): number {
  if (tier === "severe") return 3;
  if (tier === "sexual") return 2;
  if (tier === "profanity") return 1;
  return 0;
}

function matchCandidateList(
  candidates: string[],
  rawLowerAlphaNum: string,
  entries: CompiledEntry[],
  checkExactRaw: boolean
): SeverityTier | null {
  let worst: SeverityTier | null = null;

  if (checkExactRaw) {
    if (SEVERE_EXACT_RAW_TOKENS.has(rawLowerAlphaNum)) {
      return "severe";
    }
    if (SEXUAL_EXACT_RAW_TOKENS.has(rawLowerAlphaNum)) {
      worst = "sexual";
    }
  }

  for (const cand of candidates) {
    if (!cand) continue;
    const maskedForRoots = maskAllowlistedWords(cand);

    for (const entry of entries) {
      if (tierRank(entry.tier) <= tierRank(worst)) continue;

      if (entry.wholeWord) {
        if (entry.exactPattern.test(cand)) {
          worst = entry.tier;
          if (worst === "severe") return "severe";
        }
      } else {
        if (maskedForRoots && entry.searchPattern.test(maskedForRoots)) {
          worst = entry.tier;
          if (worst === "severe") return "severe";
        }
      }
    }
  }

  return worst;
}

function evaluateToken(token: TokenSpan, entries: CompiledEntry[]): SeverityTier | null {
  let worst: SeverityTier | null = null;

  const rawFolded = foldUnicodeConfusables(token.coreRaw);
  const rawAlnum = rawFolded.replace(/[^a-z0-9]/g, "");

  // Check whole token (including collapsed separator evasion like "f.u.c.k" -> "fuck", "s_h_i_t" -> "shit")
  const wholeCandidates = buildCandidatesForPiece(token.coreRaw);
  const wholeHit = matchCandidateList(wholeCandidates, rawAlnum, entries, true);
  if (tierRank(wholeHit) > tierRank(worst)) {
    worst = wholeHit;
    if (worst === "severe") return "severe";
  }

  // Check subparts (CamelCase, digit-boundary, separator-split)
  const subParts = splitSubParts(token.coreRaw);
  for (const part of subParts) {
    if (part === token.coreRaw) continue;
    const partAlnum = foldUnicodeConfusables(part).replace(/[^a-z0-9]/g, "");
    const partCandidates = buildCandidatesForPiece(part);
    const partHit = matchCandidateList(partCandidates, partAlnum, entries, true);
    if (tierRank(partHit) > tierRank(worst)) {
      worst = partHit;
      if (worst === "severe") return "severe";
    }
  }

  return worst;
}

interface SpanHit {
  start: number;
  end: number;
  tier: SeverityTier;
}

// Detect spaced-out evasions:
// 1. Runs of 3+ single-character tokens ("f u c k", "n i g g e r", "s h i t", "n i g")
// 2. 2-to-3 token exact split fragments ("fu ck", "sh it", "ni gger", "as shole", "bi tch")
// 3. Multi-word severe slur phrases ("kill yourself", "heil hitler", "white power", "n i g g e r")
function findCrossTokenHits(tokens: TokenSpan[], entries: CompiledEntry[]): SpanHit[] {
  const hits: SpanHit[] = [];
  if (tokens.length < 2) return hits;

  const active = tokens
    .map((token) => {
      const folded = foldUnicodeConfusables(token.coreRaw);
      const noTrail = folded.replace(/!+$/, "");
      const iForm = collapseExcessRepeats(applyLeetspeak(noTrail || folded, false)).replace(
        /[^a-z]/g,
        ""
      );
      const lForm = collapseExcessRepeats(applyLeetspeak(noTrail || folded, true)).replace(
        /[^a-z]/g,
        ""
      );
      const rawAlnum = folded.replace(/[^a-z0-9]/g, "");
      return { token, iForm, lForm, rawAlnum };
    })
    .filter((entry) => entry.rawAlnum.length > 0);

  if (active.length < 2) return hits;

  // 1. Contiguous runs of single-character tokens (length >= 3), e.g. "n i g g e r", "f - u - c - k", "k k k"
  let i = 0;
  while (i < active.length) {
    if (active[i]!.rawAlnum.length === 1) {
      let j = i;
      while (j < active.length && active[j]!.rawAlnum.length === 1) {
        j++;
      }
      const runLen = j - i;
      if (runLen >= 3) {
        const joinedRaw = active
          .slice(i, j)
          .map((x) => x.rawAlnum)
          .join("");
        const joinedI = collapseExcessRepeats(
          active
            .slice(i, j)
            .map((x) => x.iForm)
            .join("")
        ).replace(/ph/g, "f");
        const joinedL = collapseExcessRepeats(
          active
            .slice(i, j)
            .map((x) => x.lForm)
            .join("")
        ).replace(/ph/g, "f");
        const cands = joinedI === joinedL ? [joinedI] : [joinedI, joinedL];
        const tier = matchCandidateList(cands, joinedRaw, entries, true);
        if (tier) {
          hits.push({
            start: active[i]!.token.coreStart,
            end: active[j - 1]!.token.coreEnd,
            tier,
          });
        }
      }
      i = j;
    } else {
      i++;
    }
  }

  // 2. 2-to-3 token exact split joins (e.g. "fu ck", "sh it", "ni gger", "kill yourself", "heil hitler")
  // Exact full-window match only -> prevents "push it" / "dish it" / "which ink" false positives!
  const TWO_TOKEN_SKIP_EXACT = new Set<string>(["anal", "ass", "tit", "cum", "fag", "nig", "hoe"]);

  for (let startIdx = 0; startIdx < active.length; startIdx++) {
    for (const winLen of [2, 3]) {
      const endIdx = startIdx + winLen - 1;
      if (endIdx >= active.length) break;

      const slice = active.slice(startIdx, endIdx + 1);
      if (slice.some((x) => x.iForm.length === 0)) continue;

      const joinedI = collapseExcessRepeats(slice.map((x) => x.iForm).join("")).replace(/ph/g, "f");
      const joinedL = collapseExcessRepeats(slice.map((x) => x.lForm).join("")).replace(/ph/g, "f");

      if (joinedI.length < 4 && joinedL.length < 4) continue;

      const cands = joinedI === joinedL ? [joinedI] : [joinedI, joinedL];
      let hitTier: SeverityTier | null = null;

      for (const cand of cands) {
        if (TWO_TOKEN_SKIP_EXACT.has(cand)) continue;
        for (const entry of entries) {
          if (tierRank(entry.tier) <= tierRank(hitTier)) continue;
          if (entry.exactPattern.test(cand)) {
            hitTier = entry.tier;
            if (hitTier === "severe") break;
          }
        }
        if (hitTier === "severe") break;
      }

      if (hitTier) {
        hits.push({
          start: active[startIdx]!.token.coreStart,
          end: active[endIdx]!.token.coreEnd,
          tier: hitTier,
        });
      }
    }
  }

  // 3. Space-stripped severe long-slur scan across the whole message (e.g. "ni g ge r")
  if (entries === ALL_ENTRIES || entries === SEVERE_ENTRIES) {
    const joinedAllI = collapseExcessRepeats(active.map((x) => x.iForm).join("")).replace(
      /ph/g,
      "f"
    );
    const joinedAllL = collapseExcessRepeats(active.map((x) => x.lForm).join("")).replace(
      /ph/g,
      "f"
    );
    const allCands = joinedAllI === joinedAllL ? [joinedAllI] : [joinedAllI, joinedAllL];

    for (const cand of allCands) {
      const masked = maskAllowlistedWords(cand);
      for (const re of SEVERE_SPACED_REGEXES) {
        if (re.test(masked)) {
          hits.push({
            start: active[0]!.token.coreStart,
            end: active[active.length - 1]!.token.coreEnd,
            tier: "severe",
          });
          return hits;
        }
      }
    }
  }

  return hits;
}

function analyzeText(input: string, severeOnly: boolean): {
  worstTier: SeverityTier | null;
  hits: SpanHit[];
} {
  if (!input || !input.trim()) {
    return { worstTier: null, hits: [] };
  }

  const entries = severeOnly ? SEVERE_ENTRIES : ALL_ENTRIES;
  const tokens = tokenizeWithSpans(input);
  const hits: SpanHit[] = [];
  let worstTier: SeverityTier | null = null;

  for (const token of tokens) {
    const tier = evaluateToken(token, entries);
    if (tier) {
      // Trim trailing punctuation (including '!') from the replacement span unless it's part of a leet word like "naz!"
      let replaceEnd = token.coreEnd;
      const coreTrimmedBang = token.coreRaw.replace(TRAILING_PUNCT_RE, "");
      if (coreTrimmedBang.length > 0 && coreTrimmedBang.length < token.coreRaw.length) {
        // Check if the trimmed-bang core still triggers the same tier
        const trimmedSpan: TokenSpan = {
          ...token,
          coreEnd: token.coreStart + coreTrimmedBang.length,
          coreRaw: coreTrimmedBang,
        };
        const trimmedTier = evaluateToken(trimmedSpan, entries);
        if (tierRank(trimmedTier) >= tierRank(tier)) {
          replaceEnd = trimmedSpan.coreEnd;
        }
      }

      hits.push({ start: token.coreStart, end: replaceEnd, tier });
      if (tierRank(tier) > tierRank(worstTier)) {
        worstTier = tier;
      }
      if (severeOnly && worstTier === "severe") {
        return { worstTier, hits };
      }
    }
  }

  const crossHits = findCrossTokenHits(tokens, entries);
  for (const ch of crossHits) {
    hits.push(ch);
    if (tierRank(ch.tier) > tierRank(worstTier)) {
      worstTier = ch.tier;
    }
    if (severeOnly && worstTier === "severe") {
      return { worstTier, hits };
    }
  }

  return { worstTier, hits };
}

/**
 * Returns true if the input contains any severe racial, ethnic, religious,
 * homophobic, transphobic, ableist slur, hate speech, CSAM, or self-harm term
 * (including Unicode confusable, leetspeak, separator, or repeat-character evasions).
 */
export function containsSevereSlur(input: string): boolean {
  if (!input) return false;
  return analyzeText(input, true).worstTier === "severe";
}

/**
 * Validates a player display name (2-24 characters) against slurs, sexual/NSFW content, and profanity.
 */
export function validateDisplayName(input: string): ModerationNameResult {
  const cleaned = (input ?? "")
    .replace(INVISIBLE_RE, "")
    .trim()
    .replace(/\s+/g, " ");

  if (cleaned.length < 2) {
    return {
      ok: false,
      cleaned,
      reason: "Display name must be at least 2 characters.",
    };
  }

  if (cleaned.length > 24) {
    return {
      ok: false,
      cleaned: cleaned.slice(0, 24).trim(),
      reason: "Display name must be 24 characters or fewer.",
    };
  }

  // Evaluate both original input and cleaned form so invisible-char tricks cannot slip past
  const { worstTier } = analyzeText(input, false);
  const cleanedAnalysis = cleaned !== input ? analyzeText(cleaned, false) : { worstTier: null };
  const tier =
    tierRank(cleanedAnalysis.worstTier) > tierRank(worstTier)
      ? cleanedAnalysis.worstTier
      : worstTier;

  if (tier === "severe") {
    return {
      ok: false,
      cleaned,
      reason: "Display name contains prohibited hate speech or slurs.",
    };
  }
  if (tier === "sexual") {
    return {
      ok: false,
      cleaned,
      reason: "Display name contains inappropriate or sexual content.",
    };
  }
  if (tier === "profanity") {
    return {
      ok: false,
      cleaned,
      reason: "Display name contains profanity or offensive language.",
    };
  }

  return { ok: true, cleaned };
}

/**
 * Validates free-form safe text (bios, private café names, drawing prompts, etc.).
 * Empty text is allowed (callers handle required/min-length rules separately).
 */
export function validateSafeText(input: string, fieldLabel = "Text"): ModerationNameResult {
  const cleaned = (input ?? "").replace(INVISIBLE_RE, "").trim();
  if (!cleaned) {
    return { ok: true, cleaned: "" };
  }

  const { worstTier } = analyzeText(input, false);
  const cleanedAnalysis = cleaned !== input ? analyzeText(cleaned, false) : { worstTier: null };
  const tier =
    tierRank(cleanedAnalysis.worstTier) > tierRank(worstTier)
      ? cleanedAnalysis.worstTier
      : worstTier;

  if (tier === "severe") {
    return {
      ok: false,
      cleaned,
      reason: `${fieldLabel} contains prohibited hate speech or slurs.`,
    };
  }
  if (tier === "sexual") {
    return {
      ok: false,
      cleaned,
      reason: `${fieldLabel} contains inappropriate or sexual content.`,
    };
  }
  if (tier === "profanity") {
    return {
      ok: false,
      cleaned,
      reason: `${fieldLabel} contains profanity or offensive language.`,
    };
  }

  return { ok: true, cleaned };
}

/**
 * Moderates a live chat message:
 * - Severe slurs / hate speech -> blocked: true, censored: "" (caller must NOT broadcast).
 * - Profanity / sexual terms -> blocked: false, wasCensored: true, offending spans replaced with '*'.
 * - Clean messages -> blocked: false, wasCensored: false, original text preserved.
 */
export function censorChatMessage(input: string): ModerationTextResult {
  const safeInput = input ?? "";
  if (!safeInput.trim()) {
    return { censored: safeInput, wasCensored: false, blocked: false };
  }

  // Zero-tolerance check for severe slurs first
  if (containsSevereSlur(safeInput)) {
    return {
      censored: "",
      wasCensored: true,
      blocked: true,
      reason: "Message blocked because it contains prohibited hate speech or slurs.",
    };
  }

  const { hits } = analyzeText(safeInput, false);
  const nonSevereHits = hits.filter((h) => h.tier !== "severe" && h.end > h.start);
  if (nonSevereHits.length === 0) {
    return {
      censored: safeInput,
      wasCensored: false,
      blocked: false,
    };
  }

  // Merge overlapping/adjacent spans
  const sorted = [...nonSevereHits].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const h of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && h.start <= prev.end) {
      prev.end = Math.max(prev.end, h.end);
    } else {
      merged.push({ start: h.start, end: h.end });
    }
  }

  let out = "";
  let cursor = 0;
  for (const span of merged) {
    out += safeInput.slice(cursor, span.start);
    const segment = safeInput.slice(span.start, span.end);
    out += "*".repeat(segment.length);
    cursor = span.end;
  }
  out += safeInput.slice(cursor);

  return {
    censored: out,
    wasCensored: true,
    blocked: false,
    reason: "Message contained inappropriate language and was censored.",
  };
}
