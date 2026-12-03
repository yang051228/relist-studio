// No model or network calls. Synthetic fixtures are not real image recognition.
export function mockBasicAnalysis(fixture){
 const samples={top:{category:'상의',brand:'미확인',color:'아이보리',features:['니트 짜임']},bottom:{category:'하의',brand:'미확인',color:'네이비',features:['허리 밴딩']}};
 if(!Object.hasOwn(samples,fixture))throw Error('Unknown synthetic fixture');
 return {...structuredClone(samples[fixture]),source:'mock',requiresReview:true};
}
export function validateBasicAnalysis(value){
 if(!value||!['상의','하의','외투','원피스','기타','미확인'].includes(value.category)||typeof value.brand!=='string'||typeof value.color!=='string'||!Array.isArray(value.features)||value.features.length>8||[value.brand,value.color,...value.features].some(x=>typeof x!=='string'||x.length>100))throw Error('Invalid analysis');
 return {category:value.category,brand:value.brand,color:value.color,features:[...value.features],requiresReview:true};
}
