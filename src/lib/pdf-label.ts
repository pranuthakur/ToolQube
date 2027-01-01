import {
  PDFDocument, PDFPage, RGB, StandardFonts, pushGraphicsState, popGraphicsState,
  concatTransformationMatrix, setGraphicsState,
} from "pdf-lib";
import type { loadFace } from "./docx-font";

type Face = Awaited<ReturnType<typeof loadFace>>;
type Label = {width:number; draw(page:PDFPage,x:number,y:number,color:RGB,angle?:number,opacity?:number):void};

// Keep standard Latin metrics for existing ASCII labels. Load only the faces
// needed by non-ASCII runs, once per output document.
export async function labelWriter(doc:PDFDocument, standard:StandardFonts) {
  const latin = await doc.embedFont(standard);
  const faces = new Map<string,Face>();
  async function layout(text:string,size:number):Promise<Label> {
    if (!Number.isFinite(size) || size<=0 || /[\u0000-\u001f\u007f]/u.test(text))
      throw Error("Use a single printable line and a positive font size.");
    const parts: {width:number; paint(page:PDFPage,x:number,color:RGB):void}[]=[];
    if (/^[ -~]+$/.test(text)){
      parts.push({width:latin.widthOfTextAtSize(text,size),paint(page,x,color){
        page.drawText(text,{x,y:0,size,font:latin,color});
      }});
    } else {
      const {loadFace}=await import("./docx-font");
      for(const chunk of text.match(/[\u0900-\u097f\u200c\u200d]+|[\u3000-\u303f\u3400-\u9fff]+|[\u{1f300}-\u{1faff}]+|[^\u0900-\u097f\u200c\u200d\u3000-\u303f\u3400-\u9fff\u{1f300}-\u{1faff}]+/gu)??[]){
        const weight=standard===StandardFonts.HelveticaBold?"Bold":"Regular";
        const name=/[\u0900-\u097f]/u.test(chunk)?"NotoSansDevanagari-"+weight:
          /[\u3000-\u303f\u3400-\u9fff]/u.test(chunk)?"NotoSansSC-Regular":
          /[\u{1f300}-\u{1faff}]/u.test(chunk)?"NotoEmoji-Regular":"NotoSans-"+weight;
        const face=faces.get(name)??await loadFace(name,true);
        faces.set(name,face);
        const run=face.shape(chunk,size);
        parts.push({width:run.width,paint(page,x,color){run.draw(page,x,0,color,false)}});
      }
    }
    const width=parts.reduce((w,p)=>w+p.width,0);
    return {width,draw(page,x,y,color,angle=0,opacity=1){
      const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
      // Rotate about the label centre, then constrain all four corners to the crop box.
      const box=page.getCropBox();
      const halfW=(Math.abs(c)*(width+size*.15)+Math.abs(s)*size*1.5)/2;
      const halfH=(Math.abs(s)*(width+size*.15)+Math.abs(c)*size*1.5)/2;
      if(2*halfW>box.width||2*halfH>box.height)
        throw Error("Text exceeds the visible page. Shorten the label or reduce its font size.");
      const cx=Math.max(box.x+halfW,Math.min(x+width/2,box.x+box.width-halfW));
      const cy=Math.max(box.y+halfH,Math.min(y+size*.35,box.y+box.height-halfH));
      page.pushOperators(pushGraphicsState(),concatTransformationMatrix(c,s,-s,c,cx-c*width/2+s*size*.35,cy-s*width/2-c*size*.35));
      if(opacity!==1)page.pushOperators(setGraphicsState(page.node.newExtGState("LabelOpacity",doc.context.obj({Type:"ExtGState",ca:opacity}))));
      let pen=0;
      for(const part of parts){part.paint(page,pen,color);pen+=part.width;}
      page.pushOperators(popGraphicsState());
    }};
  }
  return {layout,embed(){for(const face of faces.values())face.embed(doc)}};
}
