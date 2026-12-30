// One currency for the whole site. Every price, market cap, volume and total is a US dollar figure underneath (that is what
// the markets quote); it is shown in the visitor's currency at the day's real rate (/api/fx: open.er-api.com, else Frankfurter).
// The currency is picked from where the visitor is (the device's time zone, else its language's country), never from an IP
// lookup, and the visitor can change it beside the night-mode button (`pr_cur_v1`, a preference: kept across visits).
// No rate yet = dollars, never a guessed rate. Trading amounts stay in what is really traded (SOL, USDC).

export const CUR_KEY = "pr_cur_v1";
const FX_KEY = "pr_fx_v1";
const FX_FRESH = 60 * 60_000;

// country -> currency
const EURO = "AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK MC AD SM VA ME XK";
const CC = Object.fromEntries(
  (
    "GB:GBP CH:CHF LI:CHF NO:NOK SE:SEK DK:DKK IS:ISK PL:PLN CZ:CZK HU:HUF RO:RON BG:BGN RS:RSD BA:BAM MK:MKD AL:ALL MD:MDL UA:UAH BY:BYN " +
    "RU:RUB TR:TRY GE:GEL AM:AMD AZ:AZN KZ:KZT UZ:UZS KG:KGS TJ:TJS TM:TMT IN:INR PK:PKR BD:BDT NP:NPR LK:LKR BT:BTN MV:MVR AE:AED SA:SAR " +
    "QA:QAR KW:KWD BH:BHD OM:OMR IR:IRR IQ:IQD IL:ILS PS:ILS JO:JOD LB:LBP SY:SYP YE:YER AF:AFN SG:SGD MY:MYR ID:IDR TH:THB VN:VND PH:PHP " +
    "HK:HKD MO:MOP CN:CNY TW:TWD JP:JPY KR:KRW MM:MMK KH:KHR LA:LAK MN:MNT BN:BND MU:MUR SC:SCR US:USD PR:USD GU:USD EC:USD SV:USD PA:USD " +
    "TL:USD ZW:USD CA:CAD MX:MXN GT:GTQ BZ:BZD HN:HNL NI:NIO CR:CRC CO:COP VE:VES PE:PEN BO:BOB CL:CLP AR:ARS UY:UYU PY:PYG BR:BRL GY:GYD " +
    "SR:SRD DO:DOP HT:HTG CU:CUP JM:JMD TT:TTD BS:BSD BB:BBD AW:AWG KY:KYD BM:BMD NG:NGN GH:GHS KE:KES ZA:ZAR LS:ZAR EG:EGP MA:MAD DZ:DZD " +
    "TN:TND LY:LYD SD:SDG ET:ETB UG:UGX TZ:TZS RW:RWF BI:BIF SO:SOS DJ:DJF ER:ERN SS:SSP MW:MWK MZ:MZN ZM:ZMW AO:AOA NA:NAD BW:BWP SZ:SZL " +
    "MG:MGA CD:CDF GN:GNF SL:SLE LR:LRD GM:GMD CV:CVE MR:MRU CI:XOF SN:XOF ML:XOF BF:XOF NE:XOF TG:XOF BJ:XOF GW:XOF CM:XAF GA:XAF CG:XAF " +
    "TD:XAF CF:XAF GQ:XAF AU:AUD NZ:NZD FJ:FJD PG:PGK WS:WST TO:TOP VU:VUV SB:SBD NC:XPF PF:XPF"
  )
    .split(" ")
    .map((x) => x.split(":"))
    .concat(EURO.split(" ").map((c) => [c, "EUR"]))
);
// the device's time zone -> its country (the zones people actually use; others fall back to the language's country)
const TZ = Object.fromEntries(
  (
    "Asia/Kolkata:IN Asia/Calcutta:IN Asia/Karachi:PK Asia/Dhaka:BD Asia/Kathmandu:NP Asia/Katmandu:NP Asia/Colombo:LK Asia/Thimphu:BT Indian/Maldives:MV " +
    "Asia/Dubai:AE Asia/Riyadh:SA Asia/Qatar:QA Asia/Kuwait:KW Asia/Bahrain:BH Asia/Muscat:OM Asia/Tehran:IR Asia/Baghdad:IQ Asia/Jerusalem:IL Asia/Tel_Aviv:IL " +
    "Asia/Amman:JO Asia/Beirut:LB Asia/Kabul:AF Asia/Singapore:SG Asia/Kuala_Lumpur:MY Asia/Jakarta:ID Asia/Makassar:ID Asia/Jayapura:ID Asia/Bangkok:TH " +
    "Asia/Ho_Chi_Minh:VN Asia/Saigon:VN Asia/Manila:PH Asia/Hong_Kong:HK Asia/Shanghai:CN Asia/Chongqing:CN Asia/Urumqi:CN Asia/Taipei:TW Asia/Tokyo:JP " +
    "Asia/Seoul:KR Asia/Yangon:MM Asia/Rangoon:MM Asia/Phnom_Penh:KH Asia/Vientiane:LA Asia/Almaty:KZ Asia/Tashkent:UZ Asia/Baku:AZ Asia/Tbilisi:GE " +
    "Asia/Yerevan:AM Asia/Ulaanbaatar:MN Asia/Brunei:BN Indian/Mauritius:MU Asia/Nicosia:CY Asia/Istanbul:TR Asia/Bishkek:KG Asia/Dushanbe:TJ " +
    "Europe/London:GB Europe/Dublin:IE Europe/Lisbon:PT Europe/Madrid:ES Europe/Paris:FR Europe/Brussels:BE Europe/Amsterdam:NL Europe/Luxembourg:LU " +
    "Europe/Berlin:DE Europe/Zurich:CH Europe/Vienna:AT Europe/Rome:IT Europe/Malta:MT Europe/Prague:CZ Europe/Warsaw:PL Europe/Budapest:HU " +
    "Europe/Bratislava:SK Europe/Ljubljana:SI Europe/Zagreb:HR Europe/Belgrade:RS Europe/Sarajevo:BA Europe/Skopje:MK Europe/Tirane:AL " +
    "Europe/Podgorica:ME Europe/Sofia:BG Europe/Bucharest:RO Europe/Chisinau:MD Europe/Athens:GR Europe/Istanbul:TR Europe/Kiev:UA Europe/Kyiv:UA " +
    "Europe/Minsk:BY Europe/Moscow:RU Europe/Riga:LV Europe/Vilnius:LT Europe/Tallinn:EE Europe/Helsinki:FI Europe/Stockholm:SE Europe/Oslo:NO " +
    "Europe/Copenhagen:DK Atlantic/Reykjavik:IS Europe/Nicosia:CY Europe/Monaco:MC Europe/Andorra:AD Europe/Vaduz:LI " +
    "America/New_York:US America/Chicago:US America/Denver:US America/Phoenix:US America/Los_Angeles:US America/Anchorage:US Pacific/Honolulu:US " +
    "America/Detroit:US America/Indiana/Indianapolis:US America/Boise:US America/Toronto:CA America/Vancouver:CA America/Edmonton:CA America/Winnipeg:CA " +
    "America/Halifax:CA America/St_Johns:CA America/Regina:CA America/Mexico_City:MX America/Monterrey:MX America/Tijuana:MX America/Cancun:MX " +
    "America/Guatemala:GT America/El_Salvador:SV America/Tegucigalpa:HN America/Managua:NI America/Costa_Rica:CR America/Panama:PA America/Bogota:CO " +
    "America/Caracas:VE America/Lima:PE America/Guayaquil:EC America/La_Paz:BO America/Santiago:CL America/Argentina/Buenos_Aires:AR " +
    "America/Buenos_Aires:AR America/Montevideo:UY America/Asuncion:PY America/Sao_Paulo:BR America/Manaus:BR America/Fortaleza:BR America/Recife:BR " +
    "America/Bahia:BR America/Belem:BR America/Santo_Domingo:DO America/Havana:CU America/Jamaica:JM America/Puerto_Rico:PR America/Port_of_Spain:TT " +
    "Africa/Lagos:NG Africa/Accra:GH Africa/Nairobi:KE Africa/Johannesburg:ZA Africa/Cairo:EG Africa/Casablanca:MA Africa/Algiers:DZ Africa/Tunis:TN " +
    "Africa/Addis_Ababa:ET Africa/Kampala:UG Africa/Dar_es_Salaam:TZ Africa/Kigali:RW Africa/Abidjan:CI Africa/Dakar:SN Africa/Douala:CM " +
    "Africa/Kinshasa:CD Africa/Luanda:AO Africa/Lusaka:ZM Africa/Harare:ZW Africa/Maputo:MZ Africa/Windhoek:NA Africa/Gaborone:BW Africa/Khartoum:SD " +
    "Africa/Tripoli:LY Australia/Sydney:AU Australia/Melbourne:AU Australia/Brisbane:AU Australia/Perth:AU Australia/Adelaide:AU Australia/Hobart:AU " +
    "Australia/Darwin:AU Pacific/Auckland:NZ Pacific/Fiji:FJ Pacific/Port_Moresby:PG"
  )
    .split(" ")
    .map((x) => x.split(":"))
);
// shown first in the picker
export const POPULAR = ["USD", "INR", "EUR", "GBP", "AED", "SGD", "JPY", "AUD", "CAD", "CNY", "KRW", "HKD", "CHF", "SAR", "BRL", "TRY", "NGN", "IDR", "PHP", "PKR", "BDT", "THB", "VND", "MYR", "ZAR", "RUB", "MXN"];

const hasWin = typeof window !== "undefined";
const S = (hasWin && (window.__prCur ||= { code: "USD", auto: true, rates: null, at: 0, subs: new Set(), v: 0, from: "" })) || { code: "USD", auto: true, rates: null, at: 0, subs: new Set(), v: 0, from: "" };

/** Where the device says it is: its time zone's country, else its language's country. */
let HOME = null; // the device's place doesn't change during a visit: worked out once
export function homeCountry() {
  if (!hasWin) return "";
  if (HOME == null) HOME = findHome();
  return HOME;
}
function findHome() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (TZ[tz]) return TZ[tz];
  } catch {}
  for (const l of navigator.languages || [navigator.language || ""]) {
    const m = String(l).match(/[-_]([A-Za-z]{2})\b/);
    if (m && CC[m[1].toUpperCase()]) return m[1].toUpperCase();
  }
  return "";
}
export const homeCurrency = () => CC[homeCountry()] || "USD";
export function countryName(cc) {
  try {
    return cc ? new Intl.DisplayNames(["en"], { type: "region" }).of(cc) : "";
  } catch {
    return cc;
  }
}
export function currencyName(code) {
  try {
    return new Intl.DisplayNames(["en"], { type: "currency" }).of(code) || code;
  } catch {
    return code;
  }
}
const SYM = {};
/** The sign written before an amount: "₹", "€", "£", "CA$"; a code with a space when the currency has no sign of its own ("AED "). */
export function symbolOf(code) {
  if (SYM[code]) return SYM[code];
  let s = code + " ";
  try {
    const part = (o) => new Intl.NumberFormat("en", { style: "currency", currency: code, ...o }).formatToParts(1).find((p) => p.type === "currency")?.value || "";
    const wide = part({ currencyDisplay: "symbol" });
    const narrow = part({ currencyDisplay: "narrowSymbol" });
    if (code === "USD") s = "$";
    else if (wide && wide !== code) s = wide;
    else if (narrow && narrow !== code && narrow !== "$") s = narrow;
  } catch {}
  return (SYM[code] = s);
}
const DIG = {};
/** How many decimals the currency normally shows (yen and rupiah none, most two). */
export function decimalsOf(code) {
  if (DIG[code] != null) return DIG[code];
  let d = 2;
  try {
    d = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {}
  return (DIG[code] = d);
}

function emit() {
  S.v++;
  for (const f of S.subs) f();
}
function readSaved() {
  if (!hasWin) return;
  try {
    const fx = JSON.parse(localStorage.getItem(FX_KEY) || "null");
    if (fx?.r && typeof fx.r === "object") {
      S.rates = fx.r;
      S.at = fx.at || 0;
    }
  } catch {}
  try {
    const c = JSON.parse(localStorage.getItem(CUR_KEY) || "null");
    if (c?.code && !c.auto) {
      S.code = String(c.code).toUpperCase();
      S.auto = false;
      return;
    }
  } catch {}
  S.code = homeCurrency();
  S.auto = true;
}
let loading = null;
/** The day's rates from this site's server (one answer for every page; kept an hour in the browser). */
export function loadRates(force = false) {
  if (!hasWin) return Promise.resolve(null);
  if (!force && S.rates && Date.now() - S.at < FX_FRESH) return Promise.resolve(S.rates);
  if (loading) return loading;
  const early = window.__prFx;
  window.__prFx = null;
  loading = (early || fetch("/api/fx").then((r) => (r.ok ? r.json() : null)))
    .catch(() => null)
    .then((d) => {
      loading = null;
      if (d?.rates && typeof d.rates === "object") {
        S.rates = d.rates;
        S.at = Date.now();
        S.from = d.src || "";
        try {
          localStorage.setItem(FX_KEY, JSON.stringify({ at: S.at, r: d.rates }));
        } catch {}
        emit();
      }
      return S.rates;
    });
  return loading;
}
if (hasWin && !S.init) {
  S.init = true;
  readSaved();
  loadRates();
  // another tab picked a currency
  window.addEventListener("storage", (e) => {
    if (e.key === CUR_KEY) {
      readSaved();
      emit();
    }
  });
}

/** The currency in use: dollars until its rate is known, never a guessed rate. The server builds pages in dollars; the few
 *  amounts it writes into the page itself carry suppressHydrationWarning, so the browser may write them in the visitor's currency. */
export const curCode = () => (rateOf(S.code) ? S.code : "USD");
export function rateOf(code) {
  if (code === "USD") return 1;
  const r = Number(S.rates?.[code]);
  return r > 0 ? r : 0;
}
export const curRate = () => rateOf(curCode()) || 1;
/** The visitor's chosen currency, even while its rate is still loading. */
export const wantedCode = () => S.code;
export const isAuto = () => S.auto;
export const knownCodes = () => Object.keys(S.rates || { USD: 1 }).filter((c) => /^[A-Z]{3}$/.test(c));

/** Dollars -> the visitor's currency (the number). */
export const cv = (usd) => (usd == null || usd === "" || !Number.isFinite(+usd) ? usd : +usd * curRate());
/** Back again: an amount the visitor typed in their currency -> dollars. */
export const toUsd = (v) => (v == null || v === "" || !Number.isFinite(+v) ? v : +v / curRate());
/** The sign of the visitor's currency. */
export const cs = () => symbolOf(curCode());
export const isUsd = () => curCode() === "USD";

export function setCurrency(code, auto = false) {
  const c = String(code || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) return;
  S.code = auto ? homeCurrency() : c;
  S.auto = !!auto;
  try {
    localStorage.setItem(CUR_KEY, JSON.stringify({ code: S.code, auto: S.auto }));
  } catch {}
  emit();
  loadRates();
}

const grouping = (code) => (code === "INR" || code === "PKR" || code === "BDT" || code === "NPR" ? "en-IN" : "en-US");
/** A number with the currency's grouping ("3,74,210" for rupees). */
const NF = new Map(); // number writers made once per (grouping, decimals): building one per call was slow
export function groupNum(v, minD = 0, maxD = 2) {
  const loc = grouping(curCode()), hi = Math.max(minD, maxD), k = `${loc}|${minD}|${hi}`;
  let f = NF.get(k);
  if (!f) NF.set(k, (f = new Intl.NumberFormat(loc, { minimumFractionDigits: minD, maximumFractionDigits: hi })));
  return f.format(Number(v));
}
/** Big amounts short, the way the site always wrote them: "$1.23M", "$986.4K"; rupees the Indian way: "₹1.51 L Cr", "₹45.85 L",
 *  "₹12.30 Cr". `v` is already in the visitor's currency. */
export function shortNum(v, code = curCode()) {
  const a = Math.abs(v);
  if (grouping(code) === "en-IN") {
    if (a >= 1e12) return `${(v / 1e12).toFixed(2)} L Cr`;
    if (a >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
    if (a >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
    if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
    return a >= 10 ? v.toFixed(0) : v.toFixed(2);
  }
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return a >= 10 ? v.toFixed(0) : v.toFixed(2);
}
/** "$1.23M" in the visitor's currency; "—" when there is no figure. */
export function moneyShort(usd, { sign = false } = {}) {
  const n = Number(usd);
  if (usd == null || usd === "" || !Number.isFinite(n)) return "—";
  const v = cv(n);
  return `${v < 0 ? "-" : sign && v > 0 ? "+" : ""}${cs()}${shortNum(Math.abs(v))}`;
}
/** Any dollar amount in the visitor's currency, the way the site's pages always wrote them: $4.20M, $12.30K, $3.41, $0.0000412
 *  (rupees: ₹10.49 L, ₹45,960, ₹3.41). `empty` when there is no positive figure. */
export function moneyAny(usd, empty = "—") {
  const n = Number(usd);
  if (!(n > 0) || !Number.isFinite(n)) return empty;
  const v = cv(n);
  const s = cs();
  if (v >= 1e6 || (curCode() === "INR" && v >= 1e5)) return s + shortNum(v);
  if (v >= 1e3) return curCode() === "INR" ? s + groupNum(v, 0, 0) : `${s}${(v / 1e3).toFixed(2)}K`;
  if (v >= 1) return s + v.toFixed(2);
  return s + priceNum(v);
}
/** A price written by a page's own number writer (`write`: digits only, e.g. TradeDesk's fmtPrice), in the visitor's currency. */
export const priceWith = (write, usd) => (Number(usd) > 0 ? `${cs()}${write(cv(Number(usd)))}` : "—");
/** A dollar amount written in dollars whatever the currency (trading screens quoted in USDC). */
export function dollars(usd, maxD = 2) {
  const n = Number(usd);
  if (usd == null || usd === "" || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  return `${n < 0 ? "-" : ""}$${a.toLocaleString("en-US", { minimumFractionDigits: a >= 1000 ? 0 : Math.min(2, maxD), maximumFractionDigits: maxD })}`;
}
/** The amount in the visitor's currency beside a dollar figure ("₹3,74,210"); "" when they use dollars. */
export function alt(usd, o = {}) {
  if (isUsd() || usd == null || !Number.isFinite(+usd)) return "";
  return money(usd, o);
}
/** A round stake of about ten dollars in the visitor's currency, for "profit on ₹1,000" figures: ₹1,000, $10, €10, ¥2,000. */
export function stakeOf() {
  const want = 8 * curRate();
  for (let k = -2; k < 10; k++) for (const m of [1, 2, 5]) if (m * 10 ** k >= want) return m * 10 ** k;
  return 10;
}
/** A tiny price with its significant digits ("0.00002897"); a normal one with the currency's decimals. `v` in the visitor's currency. */
export function priceNum(v) {
  const a = Math.abs(v);
  if (a === 0) return "0";
  if (a >= 1000) return groupNum(v, 0, a >= 100000 ? 0 : 2);
  if (a >= 1) return groupNum(v, Math.min(2, decimalsOf(curCode()) || 0), Math.max(2, decimalsOf(curCode())));
  const d = Math.min(12, Math.max(2, 3 - Math.floor(Math.log10(a))));
  return v.toFixed(d).replace(/(\.\d*?[1-9])0+$/, "$1");
}

/**
 * Dollars written in the visitor's currency.
 *  money(1234.5) "₹1,02,345" · money(x, { short: true }) "₹45.85 L" · money(x, { price: true }) a coin price with its significant digits
 *  · { sign: true } "+" on gains · { digits } fixed decimals · { empty } what a missing figure shows (default "—").
 */
export function money(usd, o = {}) {
  if (usd == null || usd === "" || !Number.isFinite(+usd)) return o.empty ?? "—";
  const v = cv(+usd);
  const sign = v < 0 ? "-" : o.sign && v > 0 ? "+" : "";
  const a = Math.abs(v);
  let body;
  if (o.short && a >= 1000) body = shortNum(a);
  else if (o.price) body = priceNum(a);
  else if (o.digits != null) body = groupNum(a, a >= 1 ? Math.min(o.digits, decimalsOf(curCode())) : o.digits, a >= 1 ? Math.min(o.digits, decimalsOf(curCode())) : o.digits); // yen, won: no decimals
  else body = groupNum(a, a >= 1000 ? 0 : a >= 1 ? Math.min(2, decimalsOf(curCode())) : 2, a >= 1000 ? 0 : a >= 1 ? 2 : 4);
  return `${sign}${cs()}${body}`;
}
/** For the hook in useCurrency.js (this file stays free of React so the server's routes can use it: dollars there). */
export function subscribeCurrency(f) {
  S.subs.add(f);
  return () => S.subs.delete(f);
}
export const currencyVersion = () => S.v;
/** What the picker and the page need to know now. */
export const currencyState = () => ({ code: curCode(), wanted: S.code, auto: S.auto, sym: cs(), rate: curRate(), v: S.v });
