import {teamKey} from "./fixtures";
import type {Forecast} from "./model";

/** Physical fixture identity, independent of source/league IDs or aliases. */
export function physicalMatchKey(f:Forecast) {
  return JSON.stringify([Date.parse(f.fixture.kickoff),teamKey(f.fixture.home),teamKey(f.fixture.away)]);
}

type Fraction={numerator:bigint;denominator:bigint};
const fractions=new Map<number,Fraction>();
/** Treat a provider's finite decimal price as decimal, not a binary float. */
export function decimalPrice(value:number):Fraction {
  const cached=fractions.get(value);if(cached)return cached;
  if(!Number.isFinite(value)||value<=0)throw new Error("Invalid decimal price");
  const [coefficient,exponentText="0"]=String(value).toLowerCase().split("e");
  const [integer,decimal=""]=coefficient.split(".");
  const exponent=Number(exponentText)-decimal.length;
  const digits=BigInt(integer+decimal);
  const fraction=exponent>=0?{numerator:digits*BigInt(10)**BigInt(exponent),denominator:BigInt(1)}:{numerator:digits,denominator:BigInt(10)**BigInt(-exponent)};
  if(fractions.size>=512)fractions.clear();fractions.set(value,fraction);
  return fraction;
}

export function priceProduct(values:number[]):Fraction {
  return values.reduce((p,value)=>{const f=decimalPrice(value);return {numerator:p.numerator*f.numerator,denominator:p.denominator*f.denominator};},{numerator:BigInt(1),denominator:BigInt(1)});
}
export function comparePrice(product:Fraction,price:number) {
  const target=decimalPrice(price),left=product.numerator*target.denominator,right=target.numerator*product.denominator;
  return left<right?-1:left>right?1:0;
}
export function multiplyPrice(product:Fraction,price:number):Fraction {
  const f=decimalPrice(price);return {numerator:product.numerator*f.numerator,denominator:product.denominator*f.denominator};
}
export function displayPrice(product:Fraction) {return Number(product.numerator)/Number(product.denominator);}
