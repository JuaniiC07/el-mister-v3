// Mapa de nacionalidades de EA (nationid) → nombre + código ISO para bandera.
// Fuente: lookup tables de FUT (futapi/fut), los ids coinciden con la columna
// players.nationality de FC (verificado: España=45, Francia=18, Bélgica=7...).
// El campo iso2 se usa con flagcdn.com; códigos regionales (gb-eng, gb-sct...)
// también los soporta el CDN.

export interface NationInfo {
  name: string;
  iso2: string;
}

export const NATIONS: Record<number, NationInfo> = {
  1: { name: "Albania", iso2: "al" },
  2: { name: "Andorra", iso2: "ad" },
  3: { name: "Armenia", iso2: "am" },
  4: { name: "Austria", iso2: "at" },
  5: { name: "Azerbaijan", iso2: "az" },
  6: { name: "Belarus", iso2: "by" },
  7: { name: "Belgium", iso2: "be" },
  8: { name: "Bosnia Herzegovina", iso2: "ba" },
  9: { name: "Bulgaria", iso2: "bg" },
  10: { name: "Croatia", iso2: "hr" },
  11: { name: "Cyprus", iso2: "cy" },
  12: { name: "Czech Republic", iso2: "cz" },
  13: { name: "Denmark", iso2: "dk" },
  14: { name: "England", iso2: "gb-eng" },
  15: { name: "Montenegro", iso2: "me" },
  16: { name: "Faroe Islands", iso2: "fo" },
  17: { name: "Finland", iso2: "fi" },
  18: { name: "France", iso2: "fr" },
  19: { name: "FYR Macedonia", iso2: "mk" },
  20: { name: "Georgia", iso2: "ge" },
  21: { name: "Germany", iso2: "de" },
  22: { name: "Greece", iso2: "gr" },
  23: { name: "Hungary", iso2: "hu" },
  24: { name: "Iceland", iso2: "is" },
  25: { name: "Republic of Ireland", iso2: "ie" },
  26: { name: "Israel", iso2: "il" },
  27: { name: "Italy", iso2: "it" },
  28: { name: "Latvia", iso2: "lv" },
  29: { name: "Liechtenstein", iso2: "li" },
  30: { name: "Lithuania", iso2: "lt" },
  31: { name: "Luxemburg", iso2: "lu" },
  32: { name: "Malta", iso2: "mt" },
  33: { name: "Moldova", iso2: "md" },
  34: { name: "Netherlands", iso2: "nl" },
  35: { name: "Northern Ireland", iso2: "gb-nir" },
  36: { name: "Norway", iso2: "no" },
  37: { name: "Poland", iso2: "pl" },
  38: { name: "Portugal", iso2: "pt" },
  39: { name: "Romania", iso2: "ro" },
  40: { name: "Russia", iso2: "ru" },
  41: { name: "San Marino", iso2: "sm" },
  42: { name: "Scotland", iso2: "gb-sct" },
  43: { name: "Slovakia", iso2: "sk" },
  44: { name: "Slovenia", iso2: "si" },
  45: { name: "Spain", iso2: "es" },
  46: { name: "Sweden", iso2: "se" },
  47: { name: "Switzerland", iso2: "ch" },
  48: { name: "Turkey", iso2: "tr" },
  49: { name: "Ukraine", iso2: "ua" },
  50: { name: "Wales", iso2: "gb-wls" },
  51: { name: "Serbia", iso2: "rs" },
  52: { name: "Argentina", iso2: "ar" },
  53: { name: "Bolivia", iso2: "bo" },
  54: { name: "Brazil", iso2: "br" },
  55: { name: "Chile", iso2: "cl" },
  56: { name: "Colombia", iso2: "co" },
  57: { name: "Ecuador", iso2: "ec" },
  58: { name: "Paraguay", iso2: "py" },
  59: { name: "Peru", iso2: "pe" },
  60: { name: "Uruguay", iso2: "uy" },
  61: { name: "Venezuela", iso2: "ve" },
  62: { name: "Anguilla", iso2: "ai" },
  63: { name: "Antigua & Barbuda", iso2: "ag" },
  64: { name: "Aruba", iso2: "aw" },
  65: { name: "Bahamas", iso2: "bs" },
  66: { name: "Barbados", iso2: "bb" },
  67: { name: "Belize", iso2: "bz" },
  68: { name: "Bermuda", iso2: "bm" },
  69: { name: "British Virgin Isles", iso2: "vg" },
  70: { name: "Canada", iso2: "ca" },
  71: { name: "Cayman Islands", iso2: "ky" },
  72: { name: "Costa Rica", iso2: "cr" },
  73: { name: "Cuba", iso2: "cu" },
  74: { name: "Dominica", iso2: "dm" },
  75: { name: "International", iso2: "" },
  76: { name: "El Salvador", iso2: "sv" },
  77: { name: "Grenada", iso2: "gd" },
  78: { name: "Guatemala", iso2: "gt" },
  79: { name: "Guyana", iso2: "gy" },
  80: { name: "Haiti", iso2: "ht" },
  81: { name: "Honduras", iso2: "hn" },
  82: { name: "Jamaica", iso2: "jm" },
  83: { name: "Mexico", iso2: "mx" },
  84: { name: "Montserrat", iso2: "ms" },
  85: { name: "Netherlands Antilles", iso2: "cw" },
  86: { name: "Nicaragua", iso2: "ni" },
  87: { name: "Panama", iso2: "pa" },
  88: { name: "Puerto Rico", iso2: "pr" },
  89: { name: "St Kitts Nevis", iso2: "kn" },
  90: { name: "St Lucia", iso2: "lc" },
  91: { name: "St Vincent Grenadine", iso2: "vc" },
  92: { name: "Suriname", iso2: "sr" },
  93: { name: "Trinidad & Tobago", iso2: "tt" },
  94: { name: "Turks & Caicos", iso2: "tc" },
  95: { name: "United States", iso2: "us" },
  96: { name: "US Virgin Islands", iso2: "vi" },
  97: { name: "Algeria", iso2: "dz" },
  98: { name: "Angola", iso2: "ao" },
  99: { name: "Benin", iso2: "bj" },
  100: { name: "Botswana", iso2: "bw" },
  101: { name: "Burkina Faso", iso2: "bf" },
  102: { name: "Burundi", iso2: "bi" },
  103: { name: "Cameroon", iso2: "cm" },
  104: { name: "Cape Verde Islands", iso2: "cv" },
  105: { name: "CAR", iso2: "cf" },
  106: { name: "Chad", iso2: "td" },
  107: { name: "Congo", iso2: "cg" },
  108: { name: "Ivory Coast", iso2: "ci" },
  109: { name: "Djibouti", iso2: "dj" },
  110: { name: "DR Congo", iso2: "cd" },
  111: { name: "Egypt", iso2: "eg" },
  112: { name: "Equatorial Guinea", iso2: "gq" },
  113: { name: "Eritrea", iso2: "er" },
  114: { name: "Ethiopia", iso2: "et" },
  115: { name: "Gabon", iso2: "ga" },
  116: { name: "Gambia", iso2: "gm" },
  117: { name: "Ghana", iso2: "gh" },
  118: { name: "Guinea", iso2: "gn" },
  119: { name: "Guinea Bissau", iso2: "gw" },
  120: { name: "Kenya", iso2: "ke" },
  121: { name: "Lesotho", iso2: "ls" },
  122: { name: "Liberia", iso2: "lr" },
  123: { name: "Libya", iso2: "ly" },
  124: { name: "Madagascar", iso2: "mg" },
  125: { name: "Malawi", iso2: "mw" },
  126: { name: "Mali", iso2: "ml" },
  127: { name: "Mauritania", iso2: "mr" },
  128: { name: "Mauritius", iso2: "mu" },
  129: { name: "Morocco", iso2: "ma" },
  130: { name: "Mozambique", iso2: "mz" },
  131: { name: "Namibia", iso2: "na" },
  132: { name: "Niger", iso2: "ne" },
  133: { name: "Nigeria", iso2: "ng" },
  134: { name: "Rwanda", iso2: "rw" },
  135: { name: "São Tomé & Príncipe", iso2: "st" },
  136: { name: "Senegal", iso2: "sn" },
  137: { name: "Seychelles", iso2: "sc" },
  138: { name: "Sierra Leone", iso2: "sl" },
  139: { name: "Somalia", iso2: "so" },
  140: { name: "South Africa", iso2: "za" },
  141: { name: "Sudan", iso2: "sd" },
  142: { name: "Swaziland", iso2: "sz" },
  143: { name: "Tanzania", iso2: "tz" },
  144: { name: "Togo", iso2: "tg" },
  145: { name: "Tunisia", iso2: "tn" },
  146: { name: "Uganda", iso2: "ug" },
  147: { name: "Zambia", iso2: "zm" },
  148: { name: "Zimbabwe", iso2: "zw" },
  149: { name: "Afghanistan", iso2: "af" },
  150: { name: "Bahrain", iso2: "bh" },
  151: { name: "Bangladesh", iso2: "bd" },
  152: { name: "Bhutan", iso2: "bt" },
  153: { name: "Brunei Darussalam", iso2: "bn" },
  154: { name: "Cambodia", iso2: "kh" },
  155: { name: "China PR", iso2: "cn" },
  156: { name: "Chinese Taipei", iso2: "tw" },
  157: { name: "Guam", iso2: "gu" },
  158: { name: "Hong Kong", iso2: "hk" },
  159: { name: "India", iso2: "in" },
  160: { name: "Indonesia", iso2: "id" },
  161: { name: "Iran", iso2: "ir" },
  162: { name: "Iraq", iso2: "iq" },
  163: { name: "Japan", iso2: "jp" },
  164: { name: "Jordan", iso2: "jo" },
  165: { name: "Kazakhstan", iso2: "kz" },
  166: { name: "Korea DPR", iso2: "kp" },
  167: { name: "Korea Republic", iso2: "kr" },
  168: { name: "Kuwait", iso2: "kw" },
  169: { name: "Kyrgyzstan", iso2: "kg" },
  170: { name: "Laos", iso2: "la" },
  171: { name: "Lebanon", iso2: "lb" },
  172: { name: "Macau", iso2: "mo" },
  173: { name: "Malaysia", iso2: "my" },
  174: { name: "Maldives", iso2: "mv" },
  175: { name: "Mongolia", iso2: "mn" },
  176: { name: "Myanmar", iso2: "mm" },
  177: { name: "Nepal", iso2: "np" },
  178: { name: "Oman", iso2: "om" },
  179: { name: "Pakistan", iso2: "pk" },
  180: { name: "Palestinian Authority", iso2: "ps" },
  181: { name: "Philippines", iso2: "ph" },
  182: { name: "Qatar", iso2: "qa" },
  183: { name: "Saudi Arabia", iso2: "sa" },
  184: { name: "Singapore", iso2: "sg" },
  185: { name: "Sri Lanka", iso2: "lk" },
  186: { name: "Syria", iso2: "sy" },
  187: { name: "Tajikistan", iso2: "tj" },
  188: { name: "Thailand", iso2: "th" },
  189: { name: "Turkmenistan", iso2: "tm" },
  190: { name: "United Arab Emirates", iso2: "ae" },
  191: { name: "Uzbekistan", iso2: "uz" },
  192: { name: "Vietnam", iso2: "vn" },
  193: { name: "Yemen", iso2: "ye" },
  194: { name: "American Samoa", iso2: "as" },
  195: { name: "Australia", iso2: "au" },
  196: { name: "Cook Islands", iso2: "ck" },
  197: { name: "Fiji", iso2: "fj" },
  198: { name: "New Zealand", iso2: "nz" },
  199: { name: "Papua New Guinea", iso2: "pg" },
  200: { name: "Samoa", iso2: "ws" },
  201: { name: "Solomon Islands", iso2: "sb" },
  202: { name: "Tahiti", iso2: "pf" },
  203: { name: "Tonga", iso2: "to" },
  204: { name: "Vanuatu", iso2: "vu" },
  205: { name: "Gibraltar", iso2: "gi" },
  206: { name: "Greenland", iso2: "gl" },
  207: { name: "Dominican Republic", iso2: "do" },
  208: { name: "Estonia", iso2: "ee" },
  209: { name: "Created Players", iso2: "" },
  210: { name: "Free Agents", iso2: "" },
  211: { name: "Rest of World", iso2: "" },
  212: { name: "Timor-Leste", iso2: "tl" },
  213: { name: "Chinese Taipei", iso2: "tw" },
  214: { name: "Comoros", iso2: "km" },
  215: { name: "New Caledonia", iso2: "nc" },
  219: { name: "Kosovo", iso2: "xk" },
};

/** Resuelve la nación por id EA; devuelve null si no se conoce. */
export function nationInfo(nid: number | null | undefined): NationInfo | null {
  if (nid == null) return null;
  return NATIONS[nid] ?? null;
}

/** Nombre de nación por id EA (texto o id numérico si no se conoce). */
export function nationName(nid: number | null | undefined): string {
  const n = nationInfo(nid);
  if (n) return n.name;
  if (nid == null) return "";
  return String(nid);
}

export type NationRegion =
  | "Europe"
  | "South America"
  | "North/Central America"
  | "Africa"
  | "Asia"
  | "Oceania";

// Región por rango de id EA (los ids de nacionalidad se agrupan por bloque
// geográfico: 1-51 Europa, 52-61 Sudamérica, 62-96 Norte/Centroamérica,
// 97-148 África, 149-193 Asia, 194-204 Oceanía). Excepciones fuera de rango.
const REGION_OVERRIDES: Record<number, NationRegion | null> = {
  75: null, // International
  205: "Europe", // Gibraltar
  206: "North/Central America", // Greenland
  207: "North/Central America", // Dominican Republic
  208: "Europe", // Estonia
  209: null, // Created Players
  210: null, // Free Agents
  211: null, // Rest of World
  212: "Asia", // Timor-Leste
  213: "Asia", // Chinese Taipei (dup)
  214: "Africa", // Comoros
  215: "Oceania", // New Caledonia
  219: "Europe", // Kosovo
};

/** Región de una nacionalidad EA (para filtros por zona de scouting). */
export function nationRegion(nid: number | null | undefined): NationRegion | null {
  if (nid == null) return null;
  const over = REGION_OVERRIDES[nid];
  if (over !== undefined) return over;
  if (nid >= 1 && nid <= 51) return "Europe";
  if (nid >= 52 && nid <= 61) return "South America";
  if (nid >= 62 && nid <= 96) return "North/Central America";
  if (nid >= 97 && nid <= 148) return "Africa";
  if (nid >= 149 && nid <= 193) return "Asia";
  if (nid >= 194 && nid <= 204) return "Oceania";
  return null;
}
