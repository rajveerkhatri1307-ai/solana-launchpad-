// The page's very first script (layout.js puts it in <head>): a link to a coin (/?coin=…) starts that coin's
// requests while the site's code is still downloading. earlyLink.js hands the answers to the page.
// `files` (sectionFiles.js): the code each section needs, asked for at once when the link opens that section.
//
// A fresh start on every load: what the visitor last looked at (open tabs, categories, pickers, chart drawings, the Copilot
// chat) is forgotten, so the site opens new. Money and accounts stay (trades, futures and options keys and accounts, alerts,
// launched coins), and so do the visitor's own lists (watchlist, favourites, follows, pins, notes), preferences (theme,
// language, currency) and data caches. On a refresh the address also forgets which section a link opened: a refresh starts
// from Home, except a coin's page, a launched coin's page or a tool, which reopen with fresh data.
export const VIEW_KEYS = ["pr_hub_tab", "pr_hub_desk", "pr_ai_mode", "pr_trade_tab", "pr_spot_cat_v1", "pr_comm_cat_v1", "pr_comm_tab_v1", "pr_chain_v1", "pr_exchange_v1", "pr_lt_tabs_v1", "pr_hub_grid_v1", "pr_hub_cmp_v1", "pr_hub_corr_v1", "pr_ai_vs_v1", "pr_lab_recent_v1", "pumproyal_copilot_chat_v2"];
export const VIEW_PREFIXES = ["pr_draw_v1:"];
export const KEEP_ON_RELOAD = ["coin", "chain", "mycoin", "tool", "for", "ref"];
export const earlyScript = (files = {}) => `try{(function(){
try{var VK=${JSON.stringify(VIEW_KEYS)},VP=${JSON.stringify(VIEW_PREFIXES)};
[window.localStorage,window.sessionStorage].forEach(function(s){try{VK.forEach(function(k){s.removeItem(k)});for(var i=s.length-1;i>=0;i--){var k=s.key(i);if(k&&VP.some(function(p){return k.indexOf(p)===0}))s.removeItem(k)}}catch(x){}});
var nv=(performance.getEntriesByType&&performance.getEntriesByType("navigation")[0])||{},nt=nv.type||(performance.navigation&&performance.navigation.type===1?"reload":"");
if(nt==="reload"){var q0=new URLSearchParams(location.search),KP=${JSON.stringify(KEEP_ON_RELOAD)},d=0;Array.from(q0.keys()).forEach(function(k){if(KP.indexOf(k)<0){q0.delete(k);d=1}});
if(d){var s0=q0.toString();history.replaceState(history.state,"",location.pathname+(s0?"?"+s0:"")+location.hash)}}}catch(x){}
var q=new URLSearchParams(location.search),c=q.get("coin")||"",h=(q.get("chain")||"").replace(/^solana$/i,"");
var F=${JSON.stringify(files)};
var sec=c?"coin":(q.get("trade")||q.get("hub")==="futures")?"trade":(q.get("community")||q.get("call")||q.get("hub")==="callouts")?"community":q.get("hub")?"hub":q.get("mycoin")?"mycoin":q.get("tool")?"tools":q.get("home")==="launchpad"?"launchpad":q.get("home")==="start"?"start":"";
var P=function(s){(F[s]||[]).forEach(function(f){var l=document.createElement("link");l.rel="preload";l.as="script";l.href="/_next/static/chunks/"+f;document.head.appendChild(l)})};P(sec);
if(!sec&&location.pathname==="/"){var L="?l=1";try{if(localStorage.getItem("pr_coins_snap_v1"))L=""}catch(x){}
window.__prHome=fetch("/api/first-screen"+L).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}
if(sec==="community"){var cc=q.get("ccat");try{cc=cc||localStorage.getItem("pr_comm_cat_v1")}catch(x){}
if(cc==="x"||cc==="insta"){P("social");window.__prSocial=fetch("/api/social?boot=1").then(function(r){return r.ok?r.json():null}).catch(function(){return null})}
if(cc==="insta"){var pc=document.createElement("link");pc.rel="preconnect";pc.href="https://www.instagram.com";document.head.appendChild(pc)}}
if(!c)return;
var e=window.__prEarly={coin:c,chain:h,t:Date.now()};
var j=function(u){return fetch(u).then(function(r){return r.ok?r.json():null}).catch(function(){return null})};
var sol=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c);
if(sol&&(!h||h==="solana")){e.pairs=j("https://api.dexscreener.com/token-pairs/v1/solana/"+c);e.chart=j("/api/chart-candles?mint="+c+"&tf=1d")}
else if(h||/^0x[a-fA-F0-9]{40}$/.test(c)){e.pairs=j("https://api.dexscreener.com/latest/dex/tokens/"+encodeURIComponent(c))}
else if(/^[a-z0-9.-]{1,60}$/.test(c)){e.big=j("/api/big-coins?id="+encodeURIComponent(c));e.chart=j("/api/chart-candles?cg="+encodeURIComponent(c)+"&tf=1d")}
})()}catch(x){}`.replace(/\n/g, "");
