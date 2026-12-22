export const internationalCatalog=[
 ["INTL_concacaf-nations","CONCACAF Uluslar Ligi","concacaf.nations.league"],
 ["INTL_concacaf-gold","CONCACAF Gold Cup","concacaf.gold"],
 ["INTL_friendlies","Milli Takım Hazırlık Maçları","fifa.friendly"],
 ["INTL_world","FIFA Dünya Kupası","fifa.world"],
 ["INTL_worldq-concacaf","Dünya Kupası Elemeleri · CONCACAF","fifa.worldq.concacaf"],
 ["INTL_worldq-conmebol","Dünya Kupası Elemeleri · Güney Amerika","fifa.worldq.conmebol"],
 ["INTL_worldq-afc","Dünya Kupası Elemeleri · Asya","fifa.worldq.afc"],
 ["INTL_worldq-caf","Dünya Kupası Elemeleri · Afrika","fifa.worldq.caf"],
 ["INTL_worldq-uefa","Dünya Kupası Elemeleri · Avrupa","fifa.worldq.uefa"],
 ["INTL_worldq-ofc","Dünya Kupası Elemeleri · Okyanusya","fifa.worldq.ofc"],
] as const;
export const internationalCodes:Readonly<Record<string,string>>=Object.fromEntries(internationalCatalog.map(([slug,,code])=>[slug,code]));
