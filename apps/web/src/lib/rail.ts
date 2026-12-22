export const RAIL_KEY = "clube-do-jogo:rail";

export const railBootScript = `if(localStorage.getItem('${RAIL_KEY}')==='wide')document.documentElement.dataset.rail='wide'`;
