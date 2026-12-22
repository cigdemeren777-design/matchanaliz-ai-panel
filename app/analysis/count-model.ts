export function countEstimate(a:string,b:string,line:number){
 const parse=(s:string)=>{const tokens=s.trim().split(/[\s,;]+/);if(!s.trim()||tokens.some(t=>!/^\d+$/.test(t)))throw Error('Her takım için en az 5 maçın toplam sayısını, virgülle ayırarak gir.');const v=tokens.map(Number);if(v.length<5||v.length>50||v.some(n=>n>100))throw Error('Her takım için 5–50 maç ve 0–100 arası tam sayı gerekli.');return v;};
 return estimateCountTotals(parse(a),parse(b),line);
}

export function estimateCountTotals(x:number[],y:number[],line:number){
 if(!Number.isFinite(line)||line<0.5||line>99.5||line%1!==0.5)throw Error('Limit 0,5–99,5 arasında yarımlı sayı olmalı.');
 const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
 const lambda=(mean(x)+mean(y))/2;
 return {lambda,over:poissonCountOver(lambda,line),homeRate:x.filter(n=>n>line).length/x.length,awayRate:y.filter(n=>n>line).length/y.length,n:[x.length,y.length]};
}

export function poissonCountOver(lambda: number, line: number) {
 let term = Math.exp(-lambda), under = term;
 for (let n = 1; n <= Math.floor(line); n++) {
  term *= lambda / n;
  under += term;
 }
 return Math.max(0, Math.min(1, 1 - under));
}

export function jointProbabilityBounds(a:number,b:number) {
 if (![a,b].every(p=>Number.isFinite(p)&&p>=0&&p<=1)) return null;
 return {lower:Math.max(0,a+b-1),upper:Math.min(a,b)};
}
