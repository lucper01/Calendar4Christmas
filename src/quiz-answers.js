// Server-only answer key. Never ship correct answers before a participant submits.
export const DAILY_ANSWERS=Object.freeze([1,0,0,1,0,1,1,2,1,1,0,1,1,0,1,1,1,1,0,1,0,0,0,0]);
export const LEADERBOARD_PREFIX="leaderboard/players/";
export function parisParts(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-GB",{
   timeZone:"Europe/Paris",year:"numeric",month:"numeric",day:"numeric",
   hour:"2-digit",minute:"2-digit",hourCycle:"h23"
 }).formatToParts(now);
 return Object.fromEntries(parts.filter(p=>["year","month","day","hour","minute"].includes(p.type))
   .map(p=>[p.type,Number(p.value)]));
}
export function isQuizReleased(day,now=new Date()){
 if(!Number.isInteger(day)||day<1||day>24)return false;
 const p=parisParts(now);
 return p.year>2026 || (p.year===2026 && p.month===12 && (p.day>day || (p.day===day && p.hour>=9)));
}
export function isPodiumReleased(now=new Date()){
 const p=parisParts(now);
 return p.year>2026 || (p.year===2026 && p.month===12 && p.day>=25 && (p.day>25 || p.hour>=9));
}
