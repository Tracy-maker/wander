// Select an illustration from known place categories, never from inferred reviews.
export function illustrationKind(place,attractions=false){
 const kind=String(place?.kind||'').toLowerCase();
 if(attractions){if(/park|garden|zoo|nature/.test(kind))return 'park';if(/museum|gallery|historic|monument|castle/.test(kind))return 'museum';return 'landmark';}
 const tags=(Array.isArray(place?.cuisine)?place.cuisine.map(x=>typeof x==='string'?x:x?.name||'').join(' '):String(place?.cuisine||'')).toLowerCase().replace(/[_-]/g,' ');
 const name=String(place?.name||'').toLowerCase();
 const text=tags+' '+name;
 if(/pizza|pizzeria|披萨|ピザ/.test(text))return 'pizza';
 if(/korean|kbbq|한식|韩餐/.test(text))return 'korean';
 if(/japanese|sushi|ramen|izakaya|寿司|ラーメン/.test(text))return 'japanese';
 if(/burger|hamburger/.test(text))return 'burger';
 if(/coffee|café|cafe|bakery/.test(text+' '+kind))return 'coffee';
 if(/mexican|taco|burrito/.test(text))return 'taco';
 if(/indian|tandoori|curry/.test(text))return 'curry';
 if(/italian|pasta|trattoria/.test(text))return 'pasta';
 if(/chinese|thai|vietnamese|pho|noodle|dim sum|sichuan|cantonese/.test(text))return 'noodles';
 if(/vegetarian|vegan|salad/.test(text))return 'salad';
 if(/french|bistro|croissant/.test(text))return 'coffee';
 return 'dining';
}
