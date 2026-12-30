import {test,expect} from '@playwright/test'
import {PDFDocument,PDFName,PDFHexString,PDFDict,StandardFonts} from 'pdf-lib'
import {readFile} from 'node:fs/promises'
import {gotoTool} from './readiness'

async function sample(reverse=false) {
  const d=await PDFDocument.create(), N=PDFName.of
  d.setTitle('Synthetic proof')
  d.setCreationDate(new Date(0))
  d.setModificationDate(new Date(0))
  for(const i of reverse?[2,1]:[1,2]){
    const p=d.addPage(i===1?[300,410]:[500,320])
    p.drawText('Café '+i,{x:35,y:150,font:await d.embedFont(i===1?StandardFonts.Helvetica:StandardFonts.Courier)})
    p.drawRectangle({x:10,y:20,width:i*10,height:10})
  }
  const p=d.getPage(0)
  const field=d.getForm().createTextField('proof')
  field.enableRequired()
  if(reverse)field.setText("Changed")
  field.addToPage(p,{x:20,y:60,width:100,height:22})
  p.node.addAnnot(d.context.register(d.context.obj({Type:'Annot',Subtype:'Text',Rect:[10,100,20,110],Contents:PDFHexString.fromText('Check me')})))
  d.catalog.set(N('PageLabels'),d.context.obj({Nums:[0,{S:'D',St:7}]}))
  const root=d.context.obj({Type:'Outlines',Count:1}),ref=d.context.register(root)
  const item=d.context.register(d.context.obj({Title:PDFHexString.fromText('Start here'),Parent:ref,Dest:[p.ref,N('Fit')]}))
  root.set(N('First'),item)
  root.set(N('Last'),item)
  d.catalog.set(N('Outlines'),ref)
  return {name:reverse?'reverse.pdf':'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from(await d.save({updateFieldAppearances:false}))}
}
const actions=['form-field-value-comparator','page-label-inspector','bookmark-validator','font-usage-mapper','page-resource-inspector','annotation-exporter','annotation-type-filter','form-required-field-checker','form-field-property-editor','page-order-comparator','page-range-extractor-by-size','document-structure-inspector','print-settings-editor']
for(const action of actions)test('PDF download and recovery '+action,async({page},info)=>{
  const slug='pdf-'+action
  await gotoTool(page,slug)
  const run=page.getByRole('button',{name:'Process PDF',exact:true})
  const reset=page.getByRole('button',{name:'Reset',exact:true})
  const input=page.locator('input[data-upload-ready=true]')
  const result=page.getByTestId('result-download')
  const a=await sample(), b=await sample(true)
  await expect(run).toBeDisabled()
  const compare=action.endsWith('comparator')
  for(const [i,file] of [{...a,name:'bad.pdf',buffer:Buffer.from('malformed.pdf')},a,a,b].entries()){
    await input.first().setInputFiles(file)
    if(compare)await input.nth(1).setInputFiles(i===3?a:b)
    if(action==='form-field-property-editor'){
      await page.getByPlaceholder('Enter exact AcroForm field name').fill('proof')
      await page.getByLabel('Read-only').check()
    }
    if(action==='annotation-type-filter')await page.getByLabel('Annotation types',{exact:true}).fill('Text')
    if(action==='page-range-extractor-by-size')await page.getByRole('combobox',{name:'Orientation'}).selectOption('landscape')
    if(action==='print-settings-editor')await page.getByLabel(/Copies/).fill('3')
    await run.click()
    if(!i){
      await expect(page.locator('.toast').first()).toContainText(/PDF|invalid|malformed/i)
      await expect(result).toHaveCount(0)
    }else{
      await expect(result).toBeVisible()
      const [dl]=await Promise.all([page.waitForEvent('download'),result.click()])
      const name=dl.suggestedFilename()
      const path=info.outputPath(i+'-'+name)
      await dl.saveAs(path)
      const bytes=await readFile(path)
      expect(bytes.length).toBeGreaterThan(10)
      if(['annotation-type-filter','form-field-property-editor','page-range-extractor-by-size','print-settings-editor'].includes(action)){
        expect(name).toMatch(/\.pdf$/)
        const doc=await PDFDocument.load(bytes)
        const sizes=doc.getPages().map(p=>[p.getWidth(),p.getHeight()])
        const expected=[[300,410],[500,320]]
        expect(sizes).toEqual(action==='page-range-extractor-by-size'?[expected[1]]:i===3?expected.reverse():expected)
        if(action==='annotation-type-filter'){
          const annots=doc.getPage(0).node.Annots()!
          expect(annots.size()).toBe(1)
          expect(annots.lookup(0,PDFDict).get(PDFName.of('Subtype'))?.toString()).toBe('/Widget')
        }
        if(action==='form-field-property-editor'){
          const field=doc.getForm().getTextField('proof')
          expect(field.isReadOnly()).toBe(true)
          expect(field.isRequired()).toBe(false)
        }
        if(action==='print-settings-editor')expect(doc.catalog.lookup(PDFName.of('ViewerPreferences'),PDFDict).get(PDFName.of('NumCopies'))?.toString()).toBe('3')
      }else{
        expect(name).toMatch(/\.json$/)
        const data=JSON.parse(bytes.toString())
        switch(action){
          case 'form-field-value-comparator':expect(data.fields[0]).toMatchObject({name:'proof',status:'changed',firstType:'PDFTextField',secondType:'PDFTextField',...(i===3?{firstValue:'Changed'}:{secondValue:'Changed'})});break
          case 'page-label-inspector':expect(data.pages.map((p:any)=>p.label)).toEqual(['7','8']);break
          case 'bookmark-validator':expect(data.bookmarks[0]).toMatchObject({title:'Start here',validPage:true,page:1});break
          case 'font-usage-mapper':expect(data.items.map((p:any)=>p.resourceCount)).toEqual([2,1]);break
          case 'page-resource-inspector':expect(data.items.map((p:any)=>p.fonts.length)).toEqual([2,1]);break
          case 'annotation-exporter':expect(data.items).toContainEqual(expect.objectContaining({page:1,contents:'Check me'}));break
          case 'form-required-field-checker':expect(data.fields[0]).toMatchObject({name:'proof',missing:i!==3,type:'PDFTextField'});break
          case 'page-order-comparator':expect(data.firstToSecond.map((p:any)=>p.matchPage)).toEqual([2,1]);break
          case 'document-structure-inspector':expect(data).toMatchObject({pageCount:2,actionsExecuted:false,pageTreeRootType:'PDFPageTree'});break
        }
      }
    }
    await reset.click()
    await expect(run).toBeDisabled()
    await expect(result).toHaveCount(0)
    await expect.poll(()=>page.workers().length).toBe(0)
  }
})
