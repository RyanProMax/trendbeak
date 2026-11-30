export const DATA_VERSION = "market-overview-v56";
export function fetchQuote(url:string,init:RequestInit={}) {return fetch(url+(url.includes('?')?'&':'?')+'view=sentiment-v1',init);}
