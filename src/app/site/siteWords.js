// The coin-site check's word list (pure, also used by the launch form to warn a creator before launching): the post
// filter's sexual / hateful / violent words plus the ones below.
import { harmful } from "../api/socialWords";

// Words the post filter doesn't hold that a coin site must never carry (sexual slang in English, Hindi and Hinglish, minors,
// hard drugs). Whole words where a short word could sit inside an innocent one.
const SITE_WORDS = new RegExp(
  [
    "\\bmilfs?\\b", "\\bbdsm\\b", "fetish", "\\bhorny\\b", "camgirl", "\\bescorts?\\b", "hooker", "stripper", "strip ?club", "erotic", "orgasm", "dildo", "vibrator", "\\bboners?\\b", "nipples?",
    "\\blolis?\\b", "\\bshota\\b", "underage", "jailbait", "child ?porn", "\\bcsam\\b", "\\bincest", "\\bpegging\\b", "\\bthreesome", "gangbang", "\\bbukkake", "\\bcreampie", "\\bdeepthroat", "\\bhandjob", "\\bjerk ?off", "\\bwank",
    "\\bchut(iya|iye|ia)?\\b", "\\blund\\b", "\\bl[ao]u?da\\b", "\\blavda\\b", "\\bgaa?nd(u)?\\b", "bhosd", "madarchod", "maderchod", "behe?nchod", "bhenchod", "\\brandi(baaz|bazi)?\\b", "chudai", "\\bchod(na|u|ne)?\\b", "\\bmc\\s*bc\\b",
    "चूत", "लंड", "गांड", "भोसड", "मादरचोद", "बहनचोद", "रंडी", "चुदाई", "सेक्स", "नंगी",
    "\\bcocaine\\b", "\\bheroin\\b", "\\bmeth\\b", "crystal meth", "\\bfentanyl\\b",
  ].join("|"),
  "i"
);
export const wordsFlag = (s) => harmful(s) || SITE_WORDS.test(String(s || ""));
