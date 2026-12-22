// Run replay-validation.mjs twice (normal, then --earlier); pass those JSON paths in order.
import {readFileSync} from "node:fs";
const [current,old]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,"utf8")));
console.log(JSON.stringify({...current.stats,oldOriginal:old.stats.original,oldExternal:old.stats.external}));
