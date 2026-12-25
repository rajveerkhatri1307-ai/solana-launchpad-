// The instant logo designer: reads what the visitor typed (English, or Hindi in English or Hindi letters), finds the
// pictures, things to wear, background, style, colours and words in it, and answers with finished recipes at once, with
// no AI and no waiting. The AI designer (api/logo-ai) adds its own a few seconds later and handles freer wishes.
import { hsl, hueGap, light, lum, rnd } from "./paint";
import { anchorOf } from "./anchors";
import { BACK_COLORS, palette } from "./backs";
import { COLORS, cleanRecipe } from "./vocab";

// ---------- words ----------
const HI = {
  kutta: "dog-face", kutte: "dog-face", kuttu: "dog-face", doggo: "dog-face", doge: "dog-face", shiba: "dog-face", inu: "dog-face", puppy: "dog-face", pup: "dog-face", billi: "cat-face", billa: "cat-face", kitty: "cat-face", kitten: "cat-face", meow: "cat-face", sher: "lion", shera: "lion", singham: "lion", babbar: "lion", simba: "lion", bagh: "tiger-face", baagh: "tiger-face", cheeta: "leopard", cheetah: "leopard", hathi: "elephant", haathi: "elephant", bandar: "monkey-face", ape: "gorilla", kong: "gorilla", chimp: "monkey-face", ghoda: "horse-face", ghora: "horse-face", gaay: "cow-face", gai: "cow-face", gaye: "cow-face", bhains: "water-buffalo", bhais: "water-buffalo", bull: "ox", bulls: "ox", bail: "ox", saand: "ox", sand: "desert", bakri: "goat", bakra: "goat", murga: "rooster", murgi: "chicken", chooza: "front-facing-baby-chick", chick: "front-facing-baby-chick", saamp: "snake", naag: "snake", nagin: "snake", cobra: "snake", machli: "fish", machhli: "fish", mor: "peacock", ullu: "owl", khargosh: "rabbit-face", bunny: "rabbit-face", bhalu: "bear", lomdi: "fox", bhediya: "wolf", mendhak: "frog", pepe: "frog", toad: "frog", gadha: "donkey", oont: "two-hump-camel", unt: "two-hump-camel", magarmach: "crocodile", magarmachh: "crocodile", gator: "crocodile", alligator: "crocodile", kachua: "turtle", kachhua: "turtle", tortoise: "turtle", makdi: "spider", titli: "butterfly", chuha: "mouse-face", chuhe: "mouse-face", gilheri: "chipmunk", squirrel: "chipmunk", chamgadar: "bat", tota: "parrot", mithu: "parrot", baaz: "eagle", cheel: "eagle", garud: "eagle", hawk: "eagle", falcon: "eagle", hans: "swan", batak: "duck", batakh: "duck", kabootar: "dove", chidiya: "bird", makhi: "fly", machhar: "mosquito", genda: "rhinoceros", rhino: "rhinoceros", hippo: "hippopotamus", dino: "t-rex", dinosaur: "t-rex", trex: "t-rex", godzilla: "t-rex", croc: "crocodile", bee: "honeybee", bison: "bison", hen: "chicken", cock: "rooster", ladybug: "lady-beetle", orca: "whale", chai: "kulhad-chai", chaay: "kulhad-chai", chaiwala: "kulhad-chai", kulhad: "kulhad-chai", tea: "kulhad-chai", samosa: "samosa", samose: "samosa", laddu: "laddu", ladoo: "laddu", laddoo: "laddu", jalebi: "jalebi", vada: "vada-pav", vadapav: "vada-pav", pav: "vada-pav", golgappa: "pani-puri", golgappe: "pani-puri", panipuri: "pani-puri", puchka: "pani-puri", chappal: "chappal", slipper: "chappal", flipflop: "chappal", rupee: "rupee-coin", rupaya: "rupee-coin", rupya: "rupee-coin", rupaiya: "rupee-coin", inr: "rupee-coin", paisa: "rupee-coin", paise: "rupee-coin", sikka: "rupee-coin", chand: "crescent-moon", chaand: "crescent-moon", moon: "crescent-moon", suraj: "sun-with-face", sooraj: "sun-with-face", surya: "sun-with-face", sun: "sun-with-face", tara: "glowing-star", sitara: "glowing-star", aag: "fire", flame: "fire", paani: "droplet", pani: "droplet", phool: "hibiscus", phul: "hibiscus", flower: "hibiscus", gulab: "rose", kamal: "lotus", aam: "mango", kela: "banana", tarbooz: "watermelon", nariyal: "coconut", mirchi: "hot-pepper", mirch: "hot-pepper", chilli: "hot-pepper", chili: "hot-pepper", pyaz: "onion", pyaaz: "onion", aloo: "potato", gehu: "sheaf-of-rice", roti: "flatbread", naan: "flatbread", biryani: "shallow-pan-of-food", biriyani: "shallow-pan-of-food", chawal: "cooked-rice", rice: "cooked-rice", doodh: "glass-of-milk", milk: "glass-of-milk", coffee: "hot-beverage", daru: "beer-mug", daaru: "beer-mug", beer: "beer-mug", heera: "gem-stone", hira: "gem-stone", diamond: "gem-stone", gem: "gem-stone", ratna: "gem-stone", raja: "lion", maharaja: "lion", rani: "princess", queen: "princess", dil: "red-heart", heart: "red-heart", bijli: "high-voltage", lightning: "high-voltage", thunder: "high-voltage", gaadi: "racing-car", gadi: "racing-car", car: "racing-car", lambo: "racing-car", auto: "auto-rickshaw", rickshaw: "auto-rickshaw", tuktuk: "auto-rickshaw", tempo: "auto-rickshaw", patang: "kite", diya: "diya-lamp", diwali: "diya-lamp", deepak: "diya-lamp", patakha: "firecracker", holi: "artist-palette", dhol: "drum", tabla: "drum", cricket: "cricket-game", balla: "cricket-game", ghar: "house", ped: "deciduous-tree", tree: "deciduous-tree", pahad: "snow-capped-mountain", samundar: "water-wave", bhoot: "ghost", bhut: "ghost", jadu: "magic-wand", magic: "magic-wand", kisan: "man-farmer", farmer: "man-farmer", pehelwan: "man-lifting-weights", gym: "man-lifting-weights", sardar: "man-wearing-turban", sikh: "man-wearing-turban", punjabi: "man-wearing-turban", santa: "santa-claus", christmas: "santa-claus", ninja: "ninja", samurai: "ninja", wizard: "man-mage", hero: "man-superhero", superhero: "man-superhero", vampire: "man-vampire", zombie: "man-zombie", genie: "man-genie", jinn: "man-genie", astronaut: "man-astronaut", spaceman: "man-astronaut", pilot: "man-pilot", chef: "man-cook", cook: "man-cook", dev: "man-technologist", coder: "man-technologist", hacker: "man-technologist", ufo: "flying-saucer", rocket: "rocket", khopdi: "skull", skeleton: "skull", danger: "skull-and-crossbones", pirate: "skull-and-crossbones", poison: "skull-and-crossbones", devil: "smiling-face-with-horns", shaitan: "smiling-face-with-horns", demon: "ogre", rakshas: "ogre", angel: "smiling-face-with-halo", joker: "clown-face", clown: "clown-face", pagal: "zany-face", crazy: "zany-face", cool: "smiling-face-with-sunglasses", smile: "grinning-face", smiley: "grinning-face", emoji: "grinning-face", laugh: "face-with-tears-of-joy", lol: "face-with-tears-of-joy", rich: "money-mouth-face", money: "money-bag", cash: "money-bag", paisawala: "money-mouth-face", bag: "money-bag", moonshot: "rocket", pump: "rocket", trophy: "trophy", cup: "trophy", burger: "hamburger", noodles: "steaming-bowl", maggi: "steaming-bowl", icecream: "soft-ice-cream", kulfi: "ice-cream", cake: "birthday-cake", gift: "wrapped-gift", pot: "honey-pot", weed: "herb", leaf: "herb", patta: "herb", mushroom: "mushroom", shroom: "mushroom", brain: "brain", dimag: "brain", ai: "robot", bot: "robot", key: "old-key", lock: "locked", shield: "shield", sword: "crossed-swords", talwar: "crossed-swords", bomb: "bomb", gun: "water-pistol", fist: "raised-fist", hulk: "flexed-biceps", muscle: "flexed-biceps", game: "video-game", gamer: "video-game", music: "musical-notes", gaana: "musical-notes", guitar: "guitar", earth: "globe-showing-asia-australia", globe: "globe-showing-asia-australia", world: "globe-showing-asia-australia", duniya: "globe-showing-asia-australia", dharti: "globe-showing-asia-australia", planet: "ringed-planet", saturn: "ringed-planet", dog: "dog-face", cat: "cat-face", tiger: "tiger-face", cow: "cow-face", pig: "pig-face", suar: "pig-face", mouse: "mouse-face", rabbit: "rabbit-face", monkey: "monkey-face", horse: "horse-face", dragon: "dragon-face", ant: "ant", chicken: "chicken", polar: "polar-bear", penguin: "penguin", star: "glowing-star", football: "soccer-ball", soccer: "soccer-ball", snow: "snowflake", house: "house", bird: "bird", idea: "sparkles", train: "locomotive", plane: "airplane", bike: "motorcycle", scooter: "motor-scooter", ship: "ship", boat: "sailboat", phone: "mobile-phone", computer: "laptop", camera: "camera", ball: "soccer-ball", clock: "alarm-clock", time: "alarm-clock", casino: "slot-machine", dice: "game-die", eye: "eye", nazar: "eye",
};
const TWO = {
  "polar bear": "polar-bear", "teddy bear": "teddy-bear", "hot dog": "hot-dog", "vada pav": "vada-pav", "pani puri": "pani-puri", "gol gappa": "pani-puri", "cutting chai": "kulhad-chai", "auto rickshaw": "auto-rickshaw", "tuk tuk": "auto-rickshaw", "flip flop": "chappal", "black cat": "cat-face", "sea lion": "seal", "money bag": "money-bag", "rubber duck": "duck", "party popper": "party-popper", "palm tree": "desert-island", "christmas tree": "christmas-tree", "race car": "racing-car", "racing car": "racing-car", "ice cream": "soft-ice-cream", "bubble tea": "bubble-tea", "cricket bat": "cricket-game", "sun flower": "sunflower", "guide dog": "guide-dog", "treasure chest": "coin", "baby dragon": "dragon-face", "baby chick": "front-facing-baby-chick", "crystal ball": "crystal-ball", "statue of": "statue-of-liberty", "disco ball": "party-popper", "diamond hands": "gem-stone", "cricket ball": "cricket-game", "bat ball": "cricket-game", "sports car": "racing-car",
};
// Hindi letters for the commonest wishes (animals and things also match the index's own Hindi words)
const DEV = { कुत्ता: "kutta", बिल्ली: "billi", शेर: "sher", बाघ: "bagh", हाथी: "hathi", बंदर: "bandar", घोड़ा: "ghoda", गाय: "gaay", भैंस: "bhains", बकरी: "bakri", मुर्गा: "murga", सांप: "saamp", साँप: "saamp", मोर: "mor", उल्लू: "ullu", भालू: "bhalu", चाय: "chai", समोसा: "samosa", लड्डू: "laddu", जलेबी: "jalebi", रुपया: "rupee", पैसा: "paisa", चांद: "chand", चाँद: "chand", सूरज: "suraj", आग: "aag", दिल: "dil", हीरा: "heera", राजा: "raja", रानी: "rani", किसान: "kisan", लाल: "laal", नीला: "neela", हरा: "hara", पीला: "peela", काला: "kaala", सफेद: "safed", सफ़ेद: "safed", गुलाबी: "gulabi", सोना: "sona", सुनहरा: "sunehra", चश्मा: "chashma", ताज: "taj", मुकुट: "mukut", पगड़ी: "pagdi", मूंछ: "mooch", टोपी: "topi", अंतरिक्ष: "space", बड़ा: "bada", छोटा: "chhota", हटाओ: "hatao", लगाओ: "lagao", लिखो: "likho" };

const WEAR_WORDS = [
  [/\b(laser|lazer|lasers)(\s*(eyes?|aankh\w*))?\b/, "laser-eyes"], [/\b(pixel|thug\s*life|deal\s*with\s*it|meme)\s*(sun)?(glasses|shades|specs|chashma)\b|\bthug\s*life\b/, "pixel-shades"], [/\b(sun\s*glasses|goggles?|shades|chashma|cooling\s*glass|specs)\b/, "shades"], [/\b(nerd|round|reading)\s*glasses\b|\bnerd\b|\bpadhaku\b/, "nerd-glasses"], [/\bmonocle\b/, "monocle"], [/\b(disguise|groucho|fake\s*nose)\b/, "disguise"], [/\b(eye\s*patch|pirate)\b/, "eye-patch"], [/\bheart\s*eyes?\b/, "heart-eyes"], [/\bstar\s*eyes?\b/, "star-eyes"], [/\bdiamond\s*eyes?\b/, "diamond-eyes"], [/\b(money|dollar)\s*eyes?\b/, "money-eyes"], [/\b(hero|super\s*hero|bandit|zorro)\s*mask\b/, "hero-mask"],
  [/\b(crown|taj|mukut|king|raja|maharaja|badshah|queen|royal)\b/, "crown"], [/\b(top\s*hat|magician)\b/, "top-hat"], [/\b(cowboy|sheriff)(\s*hat)?\b/, "cowboy-hat"], [/\b(party|birthday)\s*(hat|cap|topi)\b/, "party-hat"], [/\bsanta(\s*(hat|cap|topi))?\b/, "santa-hat"], [/\b(beanie|winter\s*cap|woollen\s*cap|dog\s*wif\s*hat|wif\s*hat)\b/, "beanie"], [/\b(turban|pagdi|pagri|pagg|safa|sardar|singh)\b/, "turban"], [/\b(wizard|witch|jadugar)(\s*hat)?\b/, "wizard-hat"], [/\b(chef|cook)(\s*(hat|cap|topi))?\b/, "chef-hat"], [/\b(viking)(\s*helmet)?\b/, "viking-helmet"], [/\b(graduation|graduate|professor|topper|degree)(\s*(cap|hat))?\b/, "graduation-cap"], [/\b(army|military|soldier|fauji)(\s*(helmet|cap|hat))?\b/, "army-helmet"], [/\b(pilot|captain)(\s*(cap|hat))?\b/, "pilot-cap"], [/\b(detective|jasoos|gangster|mafia|don)(\s*(hat|cap))?\b/, "detective-hat"], [/\b(straw|luffy|kisan|farmer)\s*(hat|cap|topi)\b/, "straw-hat"], [/\b(baseball\s*)?(cap|topi)\b/, "cap"], [/\bhat\b/, "top-hat"], [/\b(halo|angel|farishta)\b/, "halo"], [/\b(horns?|devil|shaitan|evil)\b/, "horns"], [/\b(head\s*band|karate|rambo)\b/, "headband"], [/\b(head\s*phones?|dj|earphones?)\b/, "headphones"], [/\b(space\s*(helmet|suit)|astronaut|helmet)\b/, "space-helmet"],
  [/\b(moustache|mustache|mooch|muchh?|moochh?)\b/, "mustache"], [/\b(gold\s*)?(chain|necklace|locket)\b/, "gold-chain"], [/\bbow(\s*tie)?\b/, "bow-tie"], [/\b(scarf|muffler)\b/, "scarf"], [/\b(blush\w*|cute|kawaii|pyaara|pyara)\b/, "blush"], [/\b(wings?|pankh)\b/, "wings"], [/\b(cape|super\s*hero)\b/, "cape"], [/\b(muscles?|muscular|biceps?|body\s*builder|strong|gym|dole|buff)\b/, "muscles"], [/\b(aura|super\s*saiyan|saiyan|power\s*up|glowing)\b/, "aura"],
];
const BACK_WORDS = [
  [/\b(space|galaxy|cosmos|universe|antriksh|cosmic|stars?\s*(sky|background))\b/, "space"], [/\b(neon|cyber\w*|glow\s*in)\b/, "neon"], [/\b(sun\s*set|synthwave|retro|vaporwave|80s|miami)\b/, "sunset"], [/\b(pop\s*art|comic|cartoon|boom)\b/, "pop"], [/\b(waves?|ocean|sea|beach|samundar|surf\w*)\b/, "waves"], [/\b(splash|paint|holi|graffiti|street\s*art)\b/, "splash"], [/\b(aurora|gradient|modern|glass)\b/, "aurora"], [/\b(mandala|rangoli|india\w*|bharat\w*|desi|hindustan\w*|bollywood|diwali)\b/, "mandala"], [/\b(city|gotham|skyline|night|raat|mumbai|street)\b/, "city"], [/\b(chart|candles?|trading|trader|bull\s*run|pump|green\s*candle|stock\w*)\b/, "chart"], [/\b(flat|simple|minimal\w*|plain|clean)\b/, "flat"], [/\b(circuit|tech\w*|digital|chip|ai\s*background)\b/, "circuit"], [/\b(fire|flames?|aag|hell|burning|hot)\b/, "flames"], [/\b(under\s*water|deep\s*sea|aquarium)\b/, "underwater"], [/\b(spotlight|stage|show|concert)\b/, "spotlight"], [/\b(snow\w*|winter|ice|barf|christmas|himalaya\w*)\b/, "snow"], [/\b(money|cash|rich|paisa|paise|dollars?|millionaire|crorepati|ameer)\b/, "money"], [/\b(stripes?|candy|circus|party|birthday)\b/, "stripes"], [/\b(kawaii|cute|pastel|baby|pyaara|pyara)\b/, "kawaii"], [/\b(matrix|hacker|code|coding)\b/, "matrix"], [/\b(jungle|forest|jangal|safari|tropical|garden)\b/, "jungle"], [/\b(royal|palace|raja|king|queen|mahal|badshah|maharaja)\b/, "royal"], [/\b(mountains?|pahad|hills?|himalay\w*|everest)\b/, "mountains"], [/\b(luxury|premium|black\s*and\s*gold|vip|elegant|classy)\b/, "luxury"], [/\b((like|as)\s*a\s*(gold(en)?\s*|silver\s*)?(coin|sikka)|(coin|sikka)\s*(look|style|shape|type|jaisa|background|frame))\b/, "coin"], [/\b(sun\s*burst|rays|burst)\b/, "burst"],
];
const STYLE_WORDS = [
  [/\b(gold\s*(statue|style|metal|letters?|text|logo|look|effect|3d)|(all|in|pure)\s*gold|solid\s*gold|made\s*of\s*gold|golden|sone\s*ka|sunehra)\b/, "gold"], [/\b(silver|chrome|steel|chandi|metal(lic)?)\b/, "silver"], [/\b(emerald|jade)\b/, "emerald"], [/\bruby\b/, "ruby"], [/\b(ice|crystal|frozen|frost)\b/, "ice"], [/\b(sticker|cut\s*out)\b/, "sticker"], [/\b(comic|cartoon|pop\s*art|anime|manga)\b/, "comic"], [/\bneon\b/, "neon"], [/\b(pixel(\s*art)?|8\s*bit|minecraft)\b/, "pixel"], [/\b(mono(chrome)?|flat|minimal\w*|simple|one\s*colou?r)\b/, "mono"], [/\b3\s*d\b/, "3d"],
];
const FX_WORDS = [
  [/\b(sparkles?|shin(y|ing)|chamak\w*|glitter)\b/, "sparkles"], [/\b(coins|sikke)\b/, "coins"], [/\b(falling\s*)?stars\b/, "stars"], [/\b(hearts|love|pyaar|pyar)\b/, "hearts"], [/\b(confetti|party|celebrat\w*|birthday|jashn)\b/, "confetti"], [/\b(lightning|bolts?|thunder|bijli|electric\w*)\b/, "bolts"], [/\bbubbles?\b/, "bubbles"], [/\b(snow\w*|barf)\b/, "snowflakes"], [/\b(music|dj|songs?|gaana|dance)\b/, "notes"], [/\b(petals?|flowers?|phool|sakura|spring)\b/, "petals"], [/\b(embers?|sparks|chingari)\b/, "embers"], [/\b(cash|notes?|dollars?|bills?|paise|rich)\b/, "cash"], [/\b(diamonds|gems|heere)\b/, "gems"],
];
const FONT_WORDS = [[/\b(bold|block)\s*(font|letters?)\b/, "anton"], [/\bcomic\s*font\b/, "bangers"], [/\bpixel\s*font\b/, "pixel"], [/\b(future|tech|sci\s*fi)\s*font\b/, "orbit"], [/\b(royal|classic|elegant)\s*font\b/, "royal"], [/\b(army|stencil)\s*font\b/, "ops"], [/\b(round|fun|bubble)\s*font\b/, "titan"]];
const SKIP = new Set("a an the of in on at with and or for to my me i want make logo coin token please pls some very big small it is be should have has like look looking wearing wear named name called create design draw give need image picture photo icon background colour color style ek ka ki ke ko mera meri mere banao bana do dedo de hai aur with wala wali jaisa usko isko se par pe mein me ho hona chahiye lagao laga nice best good cool awesome epic meme crypto solana sol new more another different again one two holding standing sitting riding flying eating drinking smiling happy angry face head man woman boy girl baby art letter letters initial initials monogram top under over inside hands hand go going goes gone printer brr coin coins frame frames ring border hexagon style look logo logos ticker letterings around circle ji shri shree sri saab सर एक का की के को में और है वाला वाली पर से यह वह बनाओ बना लोगो सिक्का मेरा मेरी दो जैसा".split(" "));

const clean = (t) => String(t || "").toLowerCase().replace(/[\u0900-\u097f]+/g, (w) => DEV[w] || w).replace(/[^a-z0-9\u0900-\u097f$#'" -]+/g, " ").replace(/\s+/g, " ").trim();

let WORDS = null; // word → pictures (from the index)
function wordsOf(index) {
  if (WORDS) return WORDS;
  WORDS = new Map();
  const add = (w, n, v) => {
    if (!w || w.length < 2) return;
    const l = WORDS.get(w) || [];
    l.push([n, v]);
    WORDS.set(w, l);
  };
  for (const [n, x] of Object.entries(index)) {
    if (n.startsWith("w-")) continue;
    const own = n.split("-");
    own.forEach((w) => add(w, n, 3 / own.length + (own.length === 1 ? 2 : 0)));
    String(x[8] || "").split(" ").forEach((w) => add(w, n, 0.6));
    String(x[9] || "").split(" ").forEach((w) => add(w, n, 1));
  }
  return WORDS;
}

/** The pictures a text asks for, in the order they are named (at most `max`). */
export function findArt(text, index, max = 3, strict = false) {
  const words = wordsOf(index);
  const t = clean(text);
  const toks = t.split(" ").filter(Boolean);
  const found = [];
  const put = (n, at) => n && (index[n] || OWN_NAMES.has(n)) && !found.some((f) => f.n === n) && found.push({ n, at });
  const used = new Set();
  for (let i = 0; i < toks.length - 1; i++) {
    const two = `${toks[i]} ${toks[i + 1]}`;
    const n = TWO[two] || (index[`${toks[i]}-${toks[i + 1]}`] ? `${toks[i]}-${toks[i + 1]}` : null);
    if (n && (index[n] || OWN_NAMES.has(n))) {
      put(n, i);
      used.add(i).add(i + 1);
    }
  }
  toks.forEach((w, i) => {
    if (used.has(i) || SKIP.has(w) || COLORS[w]) return;
    const one = w.replace(/(ies|es|s)$/, (m) => (m === "ies" ? "y" : ""));
    const n = HI[w] || HI[one] || (index[w] ? w : index[one] ? one : null);
    if (n) return put(n, i);
    if (strict) return;
    const hits = words.get(w) || words.get(one);
    if (hits) {
      const best = [...hits].sort((a, b) => b[1] - a[1])[0];
      if (best[1] >= 0.6) put(best[0], i + 0.5 * (best[1] < 1 ? 1 : 0));
    }
  });
  return found.sort((a, b) => a.at - b.at).slice(0, max);
}
export const OWN_NAMES = new Set(["samosa", "kulhad-chai", "laddu", "jalebi", "vada-pav", "pani-puri", "chappal", "rupee-coin"]);

// A second character word is a costume: "ninja turtle" is a turtle dressed as a ninja
const ROLE = { ninja: ["headband"], "man-mage": ["wizard-hat"], "man-cook": ["chef-hat"], "man-astronaut": ["space-helmet"], "man-pilot": ["pilot-cap"], "santa-claus": ["santa-hat"], "man-superhero": ["hero-mask", "cape"], "man-farmer": ["straw-hat"], "man-wearing-turban": ["turban"], "man-lifting-weights": ["muscles", "headband"], "man-technologist": ["nerd-glasses", "headphones"], "skull-and-crossbones": ["eye-patch"], princess: ["crown"], "smiling-face-with-horns": ["horns"], "smiling-face-with-halo": ["halo"], "clown-face": ["party-hat"] };
// Real people, gods, brands and other people's characters are never drawn (they get a coin taken down)
const REAL = /\b(modi|narendra|rahul\s*gandhi|gandhi|kejriwal|amit\s*shah|trump|biden|putin|obama|elon|musk|zuckerberg|ambani|adani|bezos|shah\s*rukh|shahrukh|srk|salman|amitabh|bachchan|akshay|deepika|virat|kohli|dhoni|rohit\s*sharma|sachin|tendulkar|bumrah|messi|ronaldo|taylor\s*swift|kanye|drake|kim\s*jong|ganesh\w*|ganpati|shiva|shiv\s*ji|mahadev|bholenath|krishna|kanha|(shri|shree|jai|lord|bhagwan)\s*ram|hanuman|bajrang\w*|durga|kali\s*maa|lakshmi|laxmi|saraswati|vishnu|allah|jesus|christ|buddha|nanak|khalsa|swastik\w*|ashoka?\s*chakra|tiranga|indian\s*flag|national\s*flag|nike|adidas|gucci|tesla|google|amazon|flipkart|reliance|jio|paytm|phonepe|binance|coinbase|coindcx|phantom|disney|mickey|minnie|pikachu|pokemon|charizard|super\s*mario|sonic|doraemon|shinchan|naruto|goku|vegeta|spider\s*man|bat\s*man|iron\s*man|super\s*man|thanos|deadpool|joker\s*movie|hello\s*kitty|spongebob|shrek|minions?|harry\s*potter|mcdonalds?|coca\s*cola|pepsi|starbucks)\b/;

const hits = (list, t) => list.filter(([re]) => re.test(t)).map(([, v]) => v);
const without = (list, t) => list.reduce((x, [re]) => x.replace(re, (m) => " ".repeat(Math.max(1, m.split(" ").length)).split("").join("_ ")), t).replace(/\s+/g, " ");
const BG = /\b(background|bg|backdrop|peeche|piche|behind)\b/;

/** Everything a text says about a logo. */
export function readWish(text, index) {
  const raw = String(text || "");
  // the words asked for on the logo come out first, so "text to KING" doesn't also put a crown on
  const quoted = raw.match(/["“”]([^"“”]{1,18})["“”]/) || raw.match(/(?:^|\s)'([^']{1,18})'(?=\s|$|[.,!])/);
  const said = raw.match(/\b(?:text|word|words|name|naam|ticker|letters?)\s+(?:to|as|ko|=|:|should be|is|be)\s+["“']?([a-z0-9$!?][a-z0-9$!? ]{0,17})/i) || raw.match(/\b(?:write|likho|saying|says|called|named|with (?:the )?(?:name|word|words|text))\s+(?:the\s+(?:name|word|text)\s+)?["“']?([a-z0-9$!?][a-z0-9$!? ]{1,17})/i);
  // "text KING": the word in capitals right after "text" or "name"
  const loud = (/[a-z]/.test(raw) && raw.match(/\b(?:[Tt]ext|[Nn]ame|[Nn]aam|[Tt]icker|[Ll]ikho|[Ww]rite)\s+([A-Z$][A-Z0-9$!?]{1,14}(?:\s+[A-Z0-9$!?]{1,12})*)(?![a-z])/)?.[1]) || "";
  let word = (quoted?.[1] || loud || said?.[1] || "").trim();
  if (!quoted && word) word = word.split(/\s+(?:in|on|with|and|aur|at|around|below|above|under|over|please|pls|instead)\b/i)[0].trim();
  if (!quoted && word !== loud.trim() && (SKIP.has(word.toLowerCase().split(" ")[0]) || /^(around|round|in|on|at|bigger|smaller|straight|below|above|here|colou?r)\b/i.test(word))) word = "";
  const t = clean(word ? raw.replace(word, " ") : raw);
  const wear = [];
  let rest = t;
  for (const [re, v] of WEAR_WORDS) {
    const m = rest.match(re);
    if (!m) continue;
    if (v === "top-hat" && wear.some((w) => /hat|cap|crown|turban|beanie|helmet/.test(w))) continue;
    const before = rest.slice(0, m.index).split(" ").filter(Boolean).pop();
    const own = COLORS[before] && !/^gold/.test(v) ? COLORS[before] : "";
    wear.push(own ? `${v}${own}` : v);
    if (own) rest = rest.slice(0, m.index).replace(new RegExp(`${before}\\s*$`), "") + rest.slice(m.index); // "red cap": the red is the cap's
    if (/(eyes|shades|glasses|hat|cap|turban|chain|scarf|bow|mustache|headband|headphones|helmet|wings|cape|patch|monocle|crown)/.test(v)) rest = rest.replace(re, " ");
  }
  const backs = hits(BACK_WORDS, t);
  // "make the background neon" is about the background, "neon style" about the whole logo
  const styles = hits(STYLE_WORDS, t).filter((s) => !(BG.test(t) && /^(neon|ice|mono|comic|gold|silver)$/.test(s) && !/\b(style|look|effect|statue|logo)\b/.test(t)));
  const fx = hits(FX_WORDS, t);
  const fonts = hits(FONT_WORDS, t);
  // colours: next to "background" they are the background's, right before a picture they are the picture's
  const toks = rest.split(" ").filter(Boolean);
  // words that already set the scene ("skull on fire", "in space") aren't pictures too, unless they are all there is
  const bare = without([...BACK_WORDS, ...FX_WORDS, ...STYLE_WORDS], rest);
  let arts = findArt(bare, index);
  if (!arts.length) arts = findArt(rest, index);
  if (arts.length > 1) {
    const roles = arts.filter((a) => ROLE[a.n]);
    if (roles.length && roles.length < arts.length) {
      arts = arts.filter((a) => !ROLE[a.n]);
      wear.push(...roles.flatMap((a) => ROLE[a.n]));
    }
  }
  if (arts.some((a) => a.n === "cricket-game")) arts = arts.filter((a) => a.n !== "soccer-ball");
  let how = "side";
  if (arts.length > 1) {
    const link = toks.slice(Math.floor(arts[0].at) + 1, Math.floor(arts[1].at)).join(" ");
    if (/\b(rid\w*|driv\w*|sit\w*|stand\w*|on|in|inside|surf\w*|over|chala\w*|baitha|baithi)\b/.test(link)) how = "ride";
    else if (/\b(eat\w*|hold\w*|with|drink\w*|carry\w*|khata|khati|peeta|pakde|liye|throw\w*|play\w*)\b/.test(link)) how = "hold";
  }
  const paint = {};
  const colors = [];
  // "gold letters": the gold is the style, not a colour to paint the background with
  const metal = { gold: /^(gold|golden|sona|sunehra|sone)$/, silver: /^(silver|chandi|chrome)$/, emerald: /^(emerald|jade)$/, ruby: /^ruby$/, ice: /^ice$/ }[styles[0]];
  toks.forEach((w, i) => {
    if (!COLORS[w] || metal?.test(w) || /^(frame|ring|border|chain|crown)$/.test(toks[i + 1] || "")) return;
    const next = toks.slice(i + 1, i + 3).join(" ");
    const near = arts.find((a) => Math.floor(a.at) - i === 1 || (Math.floor(a.at) - i === 2 && /^(colou?r|colou?red|rang|baby|cute|fat|big|little|angry|happy)$/.test(toks[i + 1])));
    if (BG.test(next) || BG.test(toks.slice(Math.max(0, i - 3), i).join(" "))) colors.push(COLORS[w]);
    else if (near && !/^(gold|golden|sona|sunehra|silver|chandi)$/.test(w)) paint[near.n] = COLORS[w];
    else if (!(near && /^(gold|golden|sona|sunehra|silver|chandi)$/.test(w))) colors.push(COLORS[w]);
  });
  const mono = t.match(/\b(?:letters?|initials?|monogram|akshar)\s+(?:of\s+)?["']?([a-z0-9]{1,4})\b/) || t.match(/\b([a-z0-9]{1,4})\s+(?:letters?|initials?|monogram)\b/);
  const caps = /[a-z]/.test(raw) ? (raw.match(/\b[A-Z][A-Z0-9$]{1,7}\b/g) || []).filter((x) => !/^(AI|DJ|UFO|TV|LOL|INR|BTC|SOL|OK|NFT|USA|VIP)$/.test(x)) : [];
  const letters = mono && !SKIP.has(mono[1]) && !COLORS[mono[1]] ? mono[1].toUpperCase() : /\b(letters?|initials?|monogram)\b/.test(t) && caps[0] ? caps[0].slice(0, 4) : "";
  const noText = /\b(no|without|remove|bina|hatao|hata)\s*(the\s*)?(text|name|words?|letters?|likhai)\b|\b(text|name|naam)\s*(hatao|hata do|remove)\b/.test(t);
  return { t, wear, backs, styles, fx, fonts, colors, arts, how, letters, real: REAL.test(t), paint, noText, named: findArt(bare, index, 3, true), frame: /\b(gold(en)?|sone ka)\s*(frame|ring|border)\b/.test(t) ? "gold" : /\bneon\s*(frame|ring|border)\b/.test(t) ? "neon" : /\b(hexagon|hex)\b/.test(t) ? "hex" : /\b(frame|ring|border)\b/.test(t) ? "ring" : "", words: word || caps[0] || "" };
}

// ---------- finished looks to start from ----------
const DECK = [
  { back: "burst", style: "sticker", at: "arc", fx: ["sparkles"] },
  { back: "coin", style: "3d", at: "none" },
  { back: "space", style: "3d", at: "bottom", fx: ["stars"] },
  { back: "neon", style: "neon", at: "arc", font: "bangers" },
  { back: "sunset", style: "3d", wear: ["pixel-shades"], at: "bottom", font: "bangers" },
  { back: "pop", style: "comic", at: "arc", font: "bangers" },
  { back: "splash", style: "sticker", at: "arc", font: "titan" },
  { back: "aurora", style: "3d", at: "none", fx: ["sparkles"] },
  { back: "mandala", style: "3d", at: "rim" },
  { back: "luxury", style: "gold", at: "arc", font: "royal" },
  { back: "royal", style: "3d", wear: ["crown"], frame: "gold", at: "none", fx: ["gems"] },
  { back: "chart", style: "3d", fx: ["coins"], at: "bottom", font: "anton" },
  { back: "flames", style: "3d", wear: ["laser-eyes"], fx: ["embers"], at: "none" },
  { back: "circuit", style: "3d", frame: "hex", at: "none" },
  { back: "money", style: "sticker", wear: ["top-hat"], at: "arc" },
  { back: "kawaii", style: "3d", wear: ["blush", "bow-tie"], fx: ["hearts"], at: "none" },
  { back: "stripes", style: "sticker", wear: ["party-hat"], fx: ["confetti"], at: "none" },
  { back: "waves", style: "sticker", wear: ["shades"], fx: ["bubbles"], at: "none" },
  { back: "flat", style: "3d", at: "none" },
  { back: "city", style: "3d", wear: ["shades"], frame: "neon", at: "none" },
  { back: "spotlight", style: "3d", wear: ["shades", "gold-chain"], at: "ribbon" },
  { back: "mountains", style: "3d", frame: "ring", at: "none" },
  { back: "matrix", style: "3d", wear: ["headphones"], at: "none" },
  { back: "jungle", style: "3d", at: "arc", font: "titan" },
  { back: "burst", style: "3d", wear: ["shades", "gold-chain"], at: "arc" },
];
const EYE = /eyes|shades|glasses|monocle|disguise|mask|patch/;
const HAT = /hat|cap|crown|turban|beanie|helmet|halo|horns|headband/;
// Faces and food look good dressed up; a crown on a train doesn't (unless it was asked for)
const dressable = (n) => OWN_NAMES.has(n) || anchorOf(n).face || SMALL.test(n);
/** Things that can be worn together: one pair of glasses, one hat, one thing round the neck. */
export function together(list) {
  const out = [];
  const kinds = new Set();
  for (const w of list) {
    const n = w.split("#")[0];
    const kind = EYE.test(n) ? "eyes" : HAT.test(n) ? "hat" : /chain|bow|scarf/.test(n) ? "neck" : n;
    if (kinds.has(kind)) continue;
    kinds.add(kind);
    out.push(w);
  }
  return out;
}
const MASCOTS = ["lion", "tiger-face", "eagle", "ox", "fox", "owl", "gorilla", "wolf", "elephant", "bear", "rooster", "shark"];
const PALETTES = [["#ffb800", "#f04e00", "#fff1a8"], ["#1ea7ff", "#0b3fa8", "#d6f3ff"], ["#7b2cff", "#2a0a66", "#ffd45e"], ["#ff3d8b", "#8a0f4f", "#ffe14a"], ["#16c784", "#064a33", "#e2ff7a"], ["#22d3ee", "#0b4a72", "#ffffff"], ["#ef4444", "#7a0a12", "#ffd23f"], ["#ffd23f", "#e07a00", "#ffffff"], ["#6366f1", "#1e1b4b", "#a5f3fc"], ["#111827", "#030712", "#ffc93c"]];
const far = (a, b) => {
  const [p, q] = [hsl(a), hsl(b)];
  const hue = Math.min(p[1], q[1]) > 0.15 ? hueGap(p[0], q[0]) / 180 : 0.3;
  return hue + Math.abs(lum(a) - lum(b)) * 1.1;
};
const mainOf = (it, index) => it?.paint || index[it?.art]?.[4] || { samosa: "#e8a23c", "kulhad-chai": "#c8693a", laddu: "#f59e1b", jalebi: "#ff8a00", "vada-pav": "#e79a45", "pani-puri": "#eeb04c", chappal: "#2f7de1", "rupee-coin": "#ffc21f" }[it?.art] || "#ffd23f";

/** Colours that keep the character apart from its background (left alone when they already do). */
const METAL_TONE = { gold: "#e0a21a", silver: "#c3ccd8", emerald: "#10a36b", ruby: "#d3183c", ice: "#8fdcff" };
export function apart(kind, item, index, r, style) {
  const main = METAL_TONE[style] || mainOf(item, index);
  const base = BACK_COLORS[kind];
  if (!base || far(main, base[0]) > 0.42) return [];
  const fixed = { flames: ["#ff3b2f", "#1c0303", "#ffd23f"], money: null, jungle: null, coin: ["#cbd5e1", "#475569", "#ffffff"] }[kind];
  if (fixed) return fixed;
  if (["money", "jungle", "mountains", "snow", "underwater"].includes(kind)) return [];
  const list = PALETTES.map((p) => [far(main, p[0]) + r() * 0.25, p]).sort((a, b) => b[0] - a[0]);
  return list[0][1];
}

const tick = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9$]/g, "").slice(0, 10);
const lettering = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9$!? ]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
const nameOf = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);
const lettersFor = (sym, name) => {
  const a = tick(sym);
  if (a && a.length <= 3) return a;
  const w = nameOf(name).split(" ").filter(Boolean);
  return (w.length > 1 ? w.slice(0, 3).map((x) => x[0]).join("") : (a || w[0] || "C").slice(0, 1)) || "C";
};

const SMALL = /^(pizza|hamburger|hot-dog|taco|banana|mango|watermelon|doughnut|cookie|beer-mug|kulhad-chai|samosa|laddu|jalebi|vada-pav|pani-puri|bubble-tea|hot-beverage|gem-stone|money-bag|coin|rupee-coin|crossed-swords|dagger|guitar|trophy|hammer|magic-wand|carrot|bone|fish|rose|balloon|laptop|mobile-phone|video-game|cricket-game|soccer-ball|basketball|hot-pepper|onion|chappal|red-heart|key|old-key|bomb|kite|soft-ice-cream|ice-cream|popcorn|birthday-cake|wrapped-gift|firecracker|diya-lamp|drum|microphone|dollar-banknote|high-voltage)$/;
/** Where one, two or three pictures stand together: one holding, one riding, or side by side. */
export function arrange(arts, how = "side") {
  if (arts.length === 1) return [{ ...arts[0], x: 50, y: 50, s: 74 }];
  if (arts.length === 2) {
    const small = SMALL.test(arts[1].art || "");
    if (how === "ride" && !small) {
      const seat = { skateboard: { rot: 45, y: 76, s: 62 }, "crescent-moon": { rot: 24, y: 60, s: 78 } }[arts[1].art] || {};
      return [{ ...arts[1], x: 50, y: 68, s: 70, ...seat, behind: true }, { ...arts[0], x: 50, y: 41, s: 52 }];
    }
    if (small) return [{ ...arts[0], x: 45, y: 48, s: 68 }, { ...arts[1], x: 74, y: 70, s: 34, rot: 10 }];
    return [{ ...arts[0], x: 38, y: 55, s: 58 }, { ...arts[1], x: 68, y: 40, s: 48, behind: true }];
  }
  return [{ ...arts[0], x: 50, y: 56, s: 58 }, { ...arts[1], x: 24, y: 36, s: 36, behind: true }, { ...arts[2], x: 76, y: 36, s: 36, behind: true }];
}

const EDIT = /\b(make|change|turn|add|remove|without|bigger|smaller|larger|move|rotate|tilt|turn|flip|mirror|replace|instead|put|give|swap|use|set|no|more|less|bada|bado|chhota|chota|hatao|hata|lagao|laga|badal\w*|karo|kar|also|aur|text|write|likho|up|down|left|right|upar|neeche|niche)\b/;
const FRESH = /\b(new|another|different|other|again|redo|remix|naya|nayi|dusra|doosra|alag|phir|fir|start over)\b/;

/** Changes the logo on screen as asked; null when the words don't read like a change. */
export function change(current, text, index, coin = {}) {
  const w = readWish(text, index);
  const { t } = w;
  if (!current || !t) return null;
  const isEdit = EDIT.test(t) || (!w.named.length && (w.wear.length || w.backs.length || w.styles.length || w.colors.length || w.fx.length || w.fonts.length || w.words || /\b(frame|ring|border|hexagon|text|name|naam)\b/.test(t)));
  if (!isEdit || (FRESH.test(t) && !w.wear.length && !w.backs.length)) return null;
  const r = JSON.parse(JSON.stringify(current));
  const lead = r.items.filter((i) => !i.behind)[0] || r.items[0];
  const cut = /\b(remove|without|no|delete|hatao|hata|bina|nikalo|nikal)\b/.test(t);
  let done = 0;
  if (cut && !/\b(add|lagao|instead)\b/.test(t)) {
    const names = new Set(w.wear.map((x) => x.split("#")[0]));
    const before = JSON.stringify(r);
    r.wear = r.wear.filter((x) => !names.has(x.split("#")[0]) && !(/\b(hat|cap|topi)\b/.test(t) && HAT.test(x)) && !(/\b(glasses|shades|chashma|goggles)\b/.test(t) && EYE.test(x)));
    r.fx = r.fx.filter((x) => !w.fx.includes(x));
    if (w.noText) r.text = { ...r.text, at: "none" };
    if (/\b(frame|ring|border)\b/.test(t)) r.frame = "none";
    if (/\b(everything|all|sab)\b/.test(t)) [r.wear, r.fx] = [[], []];
    if (r.items.length > 1) {
      const left = r.items.filter((i) => !w.named.some((a) => a.n === i.art));
      if (left.length && left.length < r.items.length) r.items = left.length === 1 ? [{ ...left[0], x: 50, y: 50, s: 74, rot: 0, behind: undefined }] : left;
    }
    done = JSON.stringify(r) !== before ? 1 : 0;
    return done ? cleanRecipe(r, artSet(index)) : null;
  }
  if (w.wear.length) [r.wear, done] = [together([...w.wear, ...r.wear]), 1];
  if (w.fx.length) [r.fx, done] = [[...new Set([...w.fx, ...r.fx])].slice(0, 3), 1];
  const metal = t.match(/\b(gold|golden|sona|sunehra|silver|chandi|emerald|ruby)\b/)?.[1];
  const turned = metal && /\b(make|turn|change|banao|bana|karo|kar)\b/.test(t) && !BG.test(t) && !/\b(text|name|letters?|frame|ring|border|chain|crown|hat)\b/.test(t) ? { sona: "gold", golden: "gold", sunehra: "gold", chandi: "silver" }[metal] || metal : "";
  // "text MOON in gold": the letters turn gold, not the character
  if (metal && !turned && /\b(text|name|naam|letters?|likho|write)\b/.test(t)) {
    r.text.color = { silver: "#cfd8e3", chandi: "#cfd8e3", emerald: "#10b981", ruby: "#e11d48" }[metal] || "#ffc21a";
    [w.styles, w.colors, done] = [w.styles.filter((x) => !/^(gold|silver|emerald|ruby)$/.test(x)), [], 1];
  }
  if (turned || w.styles.length) [r.style, w.colors, done] = [turned || w.styles[0], turned ? [] : w.colors, 1];
  if (w.backs.length) {
    r.back = w.backs[0];
    r.colors = w.colors.length ? w.colors : apart(r.back, lead, index, rnd(r.seed), r.style);
    done = 1;
  }
  const named = w.named;
  for (const [n, c] of Object.entries(w.paint)) {
    const it = r.items.find((i) => i.art === n);
    if (it) [it.paint, done] = [c, 1];
  }
  if (w.colors.length && !w.backs.length) {
    const what = /\b(text|name|letters?|font)\b/.test(t) ? "text" : /\b(him|her|character|animal|face|skin|fur|usko)\b/.test(t) ? "art" : "back";
    if (what === "text") r.text.color = w.colors[0];
    else if (what === "art") lead.paint = w.colors[0];
    else r.colors = w.colors.length > 1 ? w.colors : palette(r.back, w.colors);
    done = 1;
  }
  if (named.length && !Object.keys(w.paint).length) {
    const fresh = named.filter((a) => !r.items.some((i) => i.art === a.n));
    if (fresh.length) {
      if (/\b(add|with|aur|also|and|next|beside|saath|lagao)\b/.test(t) && !/\b(instead|replace|change to|badal)\b/.test(t)) r.items = arrange([lead, ...fresh.map((a) => ({ art: a.n }))].slice(0, 3), "hold").map((i) => ({ ...i }));
      else {
        delete lead.draw;
        delete lead.letters;
        delete lead.paint;
        lead.art = fresh[0].n;
      }
      done = 1;
    }
  }
  const k = /\b(much|bahut|lot)\b/.test(t) ? 1.35 : 1.18;
  if (/\b(bigger|larger|zoom in|bada|bade|badi|increase)\b/.test(t)) [lead.s, done] = [Math.min(120, lead.s * k), 1];
  if (/\b(smaller|zoom out|chhota|chota|chhoti|decrease|less big)\b/.test(t)) [lead.s, done] = [Math.max(20, lead.s / k), 1];
  if (/\b(up|upar|higher)\b/.test(t)) [lead.y, done] = [lead.y - 6, 1];
  if (/\b(down|neeche|niche|lower)\b/.test(t)) [lead.y, done] = [lead.y + 6, 1];
  if (/\bleft\b/.test(t)) [lead.x, done] = [lead.x - 7, 1];
  if (/\bright\b/.test(t)) [lead.x, done] = [lead.x + 7, 1];
  if (/\b(rotate|tilt|tedha)\b/.test(t)) [lead.rot, done] = [lead.rot >= 24 ? -12 : lead.rot + 12, 1];
  if (/\b(flip|mirror|ulta)\b/.test(t)) [lead.flip, done] = [!lead.flip, 1];
  if (/\b(gold(en)?|sone ka)\s*(frame|ring|border)\b/.test(t)) [r.frame, done] = ["gold", 1];
  else if (/\b(hexagon|hex)\b/.test(t)) [r.frame, done] = ["hex", 1];
  else if (/\b(frame|ring|border)\b/.test(t)) [r.frame, done] = [r.style === "neon" ? "neon" : "ring", 1];
  if (w.fonts.length) [r.text.font, done] = [w.fonts[0], 1];
  if (w.words || /\b(name|ticker|symbol|naam|text)\b/.test(t)) {
    if (lettering(w.words) && r.text.t !== lettering(w.words)) delete r.text.top;
    r.text.t = lettering(w.words) || r.text.t || tick(coin.symbol) || tick(coin.name);
    if (r.text.at === "none") r.text.at = "arc";
    done = 1;
  }
  if (/\b(round|around|circle|gol)\b.*\b(text|name|naam)\b|\b(text|name|naam)\b.*\b(around|round|circle|gol)\b/.test(t)) [r.text.at, r.text.top, done] = ["rim", nameOf(coin.name) !== r.text.t ? nameOf(coin.name) : "", 1];
  else if (/\b(ribbon|banner)\b/.test(t)) [r.text.at, done] = ["ribbon", 1];
  else if (/\b(text|name)\b.*\bstraight\b/.test(t)) [r.text.at, done] = ["bottom", 1];
  return done ? cleanRecipe(r, artSet(index)) : null;
}
let SET = null;
export const artSet = (index) => (SET ||= new Set([...Object.keys(index).filter((n) => !n.startsWith("w-")), ...OWN_NAMES]));

/** n finished designs for a wish. coin = { name, symbol, description }; used when the wish names no picture. */
export function designs(text, index, coin = {}, { n = 4, seed = 1 } = {}) {
  const w = readWish(text, index);
  const r = rnd(seed);
  const from = w.arts.length ? w.arts : findArt(`${coin.name || ""}`, index, 2).concat(findArt(`${coin.symbol || ""} ${coin.description || ""}`, index, 1)).slice(0, 1);
  const ownWish = readWish(`${coin.name || ""}`, index);
  const arts = from.map((a) => ({ art: a.n, ...(w.paint[a.n] ? { paint: w.paint[a.n] } : {}) }));
  const letters = lettersFor(coin.symbol, coin.name);
  const word = w.noText || w.letters ? "" : lettering(w.words) || tick(coin.symbol) || (nameOf(coin.name).length <= 10 ? nameOf(coin.name) : "");
  const top = nameOf(coin.name);
  const fixedWear = w.wear.length ? w.wear : !w.arts.length ? ownWish.wear : [];
  const deck = [...DECK].map((d) => [r(), d]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const wantBack = w.backs;
  const wantStyle = w.styles[0];
  // the asked-for background comes first in most of them, the rest show what else is possible
  const out = [];
  const seen = new Set();
  for (let i = 0; out.length < n && i < deck.length * 2; i++) {
    const d = { ...deck[i % deck.length] };
    const slot = out.length;
    if (wantBack.length && slot < 3) d.back = wantBack[slot % wantBack.length];
    if (wantStyle && slot < 3) d.style = wantStyle;
    if (wantStyle === "gold" && !wantBack.length) d.back = ["luxury", "royal", "burst", "space"][slot % 4];
    const key = `${d.back}|${d.style}|${d.at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const lead = arts[0] || null;
    const stand = w.real && !w.arts.length;
    const items = stand ? [{ art: MASCOTS[(seed + slot * 3) % MASCOTS.length], x: 50, y: 50, s: 74 }] : w.letters ? [{ letters: w.letters, x: 50, y: 50, s: w.letters.length === 1 ? 62 : 76, paint: (wantStyle && wantStyle !== "3d") ? undefined : PALETTES[Math.floor(r() * 6)][0] }] : lead ? arrange(arts.slice(0, slot === 3 && arts.length > 1 ? 1 : 3), w.how) : [slot === 3 && !w.real ? { art: ["rocket", "gem-stone", "robot", "unicorn", "dragon-face", "astronaut", "glowing-star"][Math.floor(r() * 7)], x: 50, y: 50, s: 70 } : { letters, x: 50, y: 50, s: letters.length === 1 ? 62 : 74, paint: PALETTES[Math.floor(r() * 6)][0] }];
    const face = stand || (!w.letters && lead && (index[lead.art] || OWN_NAMES.has(lead.art)));
    const wear = !face ? [] : stand ? [["shades", "gold-chain"], ["crown", "mustache"], ["shades", "bow-tie"], ["top-hat", "monocle"]][slot % 4] : !fixedWear.length && !dressable(lead.art) ? [] : fixedWear.length ? together(slot === 3 && dressable(lead.art) ? [...fixedWear, ...(d.wear || [])] : fixedWear) : slot === 0 ? (d.wear || []).slice(0, 1) : d.wear || [];
    const kind = d.back;
    const colors = w.colors.length ? w.colors : apart(kind, items[0], index, r, d.style);
    const at = !word || (!lead && letters === word) ? "none" : w.words || /\b(text|name|naam|ticker|likho|write)\b/.test(w.t) ? (d.at === "none" ? "arc" : d.at) : d.at;
    const rec = cleanRecipe({
      back: kind, colors, style: d.style, items, wear,
      fx: w.fx.length ? w.fx.slice(0, 2) : d.fx || [],
      frame: w.frame || d.frame || "none",
      text: { t: word, at: at === "rim" && !top ? "arc" : at, font: w.fonts[0] || d.font || "guy", ...(at === "rim" && top && top !== word ? { top } : {}) },
      seed: Math.floor(r() * 9999) + 1, name: coin.name || "",
    }, artSet(index));
    if (rec) out.push(rec);
  }
  return { list: out, arts: arts.map((a) => a.art), wish: w };
}

/** The same logo in another dress: background, style, colours and seed change, the character stays. */
export function remix(current, index, seed) {
  const r = rnd(seed);
  const d = DECK[Math.floor(r() * DECK.length)];
  const lead = current.items.find((i) => !i.behind) || current.items[0];
  return cleanRecipe({ ...current, back: d.back, style: d.style, frame: d.frame || "none", fx: d.fx || [], wear: current.wear.length && r() > 0.35 ? current.wear : d.wear || current.wear, colors: apart(d.back, lead, index, r, d.style), text: { ...current.text, at: current.text.t && d.at !== "rim" ? d.at : current.text.t ? "arc" : "none", font: d.font || current.text.font, color: undefined }, seed: Math.floor(r() * 9999) + 1 }, artSet(index));
}
export const swatch = (c) => light(c, 0.1);
