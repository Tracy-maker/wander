type IllustrationPlace = {id?: unknown; name?: unknown; kind?: unknown; cuisine?: unknown};
// Select an illustration from known place categories, never from inferred reviews.
export function illustrationKind(place: IllustrationPlace | null | undefined,attractions=false){
 const kind=String(place?.kind||'').toLowerCase();
 if(attractions){if(/zoo|aquarium/.test(kind))return 'wildlife';if(/garden/.test(kind))return 'garden';if(/park|nature/.test(kind))return 'park';if(/gallery/.test(kind))return 'gallery';if(/museum/.test(kind))return 'museum';if(/viewpoint/.test(kind))return 'viewpoint';return 'landmark';}
 const tags=(Array.isArray(place?.cuisine)?place!.cuisine.map(x=>typeof x==='string'?x:x?.name||'').join(' '):String(place?.cuisine||'')).toLowerCase().replace(/[_-]/g,' ');
 const name=String(place?.name||'').toLowerCase();
 const text=tags+' '+name;
 if(/barbecue|barbeque|\bbbq\b|kbbq|grill|yakiniku|烧烤|烤肉/.test(text))return 'bbq';
 if(/hot.?pot|火锅/.test(text))return 'hotpot';
 if(/pizza|pizzeria|披萨|ピザ/.test(text))return 'pizza';
 if(/korean|kbbq|한식|韩餐/.test(text))return 'korean';
 if(/japanese|sushi|ramen|izakaya|寿司|ラーメン/.test(text))return 'japanese';
 if(/burger|hamburger/.test(text))return 'burger';
 if(/coffee|café|cafe|bakery/.test(text+' '+kind))return 'coffee';
 if(/mexican|taco|burrito/.test(text))return 'taco';
 if(/indian|tandoori|curry/.test(text))return 'curry';
 if(/italian|pasta|trattoria/.test(text))return 'pasta';
 if(/chinese|dim sum|sichuan|cantonese|dumpling|中餐|饺子/.test(text))return 'chinese';
 if(/thai/.test(text))return 'thai';
 if(/vietnamese|pho|noodle/.test(text))return 'noodles';
 if(/vegetarian|vegan|salad/.test(text))return 'salad';
 if(/french|bistro|croissant/.test(text))return 'coffee';
 return 'dining';
}

// Stable visual variants for different listings; not factual venue attributes.
export function illustrationVariant(place: IllustrationPlace | null | undefined){let h=0;for(const c of String(place?.id||place?.name||''))h=(Math.imul(31,h)+c.codePointAt(0)!)>>>0;return h%3;}
