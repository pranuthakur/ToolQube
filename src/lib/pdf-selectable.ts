import type { PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { OPS } from "pdfjs-dist";

// PDF.js treats a glyph mapped to a sequence containing a combining mark
// as zero-width, even when the shaped glyph advances. The next absolute
// text position can therefore introduce a fictitious space in a Hindi word.
// Only join when the page's logical characters match the operators in order,
// and both sides were individually positioned inside one text object.
export async function selectableItems(page: PDFPageProxy) {
  const {items,styles}=await page.getTextContent({disableNormalization:true});
  const runs=items.filter((i):i is TextItem=>"str" in i);
  const text=runs.map(i=>i.str).join("");
  if(!/[\u0900-\u097f] +[\u0900-\u097f]/u.test(text)) return {runs,styles};
  const ops=await page.getOperatorList();
  let raw="",positioned=false,previous=false;
  const joins=new Set<number>();
  for(let i=0;i<ops.fnArray.length;i++){
    const op=ops.fnArray[i];
    if(op===OPS.setTextMatrix){positioned=true;continue;}
    if(op!==OPS.showText){
      if(op===OPS.showSpacedText || op===OPS.nextLineShowText || op===OPS.nextLineSetSpacingShowText) return {runs,styles};
      previous=positioned=false;
      continue;
    }
    const glyphs=ops.argsArray[i][0];
    const single=positioned && glyphs.length===1;
    for(const g of glyphs){
      if(typeof g?.unicode!=="string") return {runs,styles};
      if(single && previous && /[\u0900-\u097f]$/u.test(raw) && /^[\u0900-\u097f]/u.test(g.unicode))
        joins.add(raw.length);
      raw+=g.unicode;
    }
    previous=single;
    positioned=false;
  }
  if(!joins.size || raw.replace(/\s/g,"")!==text.replace(/\s/g,"")) return {runs,styles};
  let at=0;
  const corrected=runs.map(item=>{
    let str="";
    for(const ch of item.str){
      if(/\s/u.test(ch)){
        if(!joins.has(at))str+=ch;
      }else{
        while(at<raw.length && /\s/u.test(raw[at]))at++;
        str+=ch;
        at+=ch.length;
      }
    }
    return {...item,str};
  });
  return {runs:corrected,styles};
}

export function linesOfText(runs:TextItem[]){
  return runs.map(i=>i.str+(i.hasEOL?"\n":"")).join("").trim();
}
