// Words the post robot looks coins up by, a page at a time (pump.fun's search lists each coin with the post it was made
// from): what meme coins are named after. Nothing of these is shown to anyone.
export const TERMS = (
  "elon musk trump melania doge dog cat shib shiba inu pepe wojak chad gigachad frog bonk wif hat moon rocket mars space alien ufo ai agent gpt grok claude gemini openai robot terminator matrix neo cyber quantum brain " +
  "solana sol bitcoin btc eth ethereum satoshi vitalik toly raj cz binance coinbase base robinhood pump pumpfun jupiter raydium meteora ansem murad saylor powell fed rate cut inflation tariff china usa america maga gop vote " +
  "biden kamala vance rfk obama putin zelensky xi kim modi india bharat indian desi samosa chai rupee cricket kohli dhoni ipl bollywood hindu diwali holi ganesh " +
  "penguin bear bull whale shark fish crab ape monkey gorilla banana hippo moodeng squirrel peanut raccoon capybara otter seal duck goose chicken egg cow goat horse pig rat mouse hamster rabbit bunny fox wolf lion tiger panda koala sloth " +
  "snake lizard dragon dino dinosaur turtle snail spider bee ant butterfly eagle owl parrot pigeon bird pugs puppy kitten kitty corgi husky pug bulldog retriever poodle akita chihuahua cheems kabosu neiro popcat mew smolting " +
  "fart poop butt toilet skibidi sigma rizz gyatt ohio mewing brainrot tralalero tung sahur bombardiro cappuccina labubu italian npc based cope seethe wagmi ngmi hodl fomo rekt degen jeet rug bundle dev trenches runner " +
  "meme memes viral tiktok twitter tweet post reel instagram insta youtube streamer kick twitch mrbeast kaicenat ishowspeed speed kanye ye drake rihanna taylor swift messi ronaldo cr7 football soccer world cup nba lebron nfl super bowl " +
  "gta fortnite minecraft roblox pokemon pikachu charizard mario sonic zelda anime naruto goku luffy onepiece waifu manga gojo batman superman spiderman ironman joker marvel disney mickey shrek spongebob patrick simpson homer bart rick morty family guy " +
  "santa christmas xmas grinch snowman snow reindeer elf gift new year 2027 2026 halloween pumpkin ghost zombie vampire witch skeleton easter valentine love heart god jesus christ bible pray angel devil satan demon buddha allah " +
  "gold silver oil dollar usd money cash rich poor bank million billion trillion lambo ferrari tesla car truck train plane boat house pizza burger taco sushi ramen coffee tea beer wine milk cheese bread cookie cake donut candy ice cream chocolate " +
  "baby mom dad grandma grandpa boy girl man woman king queen prince princess knight ninja samurai pirate cowboy wizard clown doctor police army soldier war peace nuke bomb gun sword fire water ice thunder storm rain sun star galaxy earth world " +
  "red blue green black white pink purple rainbow big small tiny giant fat smol mini super mega ultra hyper turbo speed fast slow lazy sleepy happy sad angry crazy stupid smart dumb retired lost last first zero one hundred 1000x 100x 67 69 420 1337 911 " +
  "charity save rescue justice free freedom hope dream believe truth secret agent spy hacker leak file files court jail prison trial news breaking live stream show movie film music song dance party game play win lucky bet casino poker chess " +
  "token coin inu ai16z virtual virtuals zerebro fartcoin goat truth terminal act pnut chillguy chill guy moodeng griffain swarm buzz arc pippin vine jailbreak hawk tuah just a normal official real community cto takeover original classic season index capital fund strategy reserve etf " +
  "japan tokyo korea seoul thai thailand vietnam indonesia turkey nigeria africa brazil argentina mexico canada london uk france paris germany italy spain russia ukraine israel iran dubai australia hawaii texas florida california newyork punk hippie boomer zoomer kid school teacher student homework exam job boss work office ceo intern"
)
  .split(" ")
  .filter((w, i, a) => w.length > 1 && a.indexOf(w) === i);
