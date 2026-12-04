import { expect, test as base, type Page } from '@playwright/test'

export { expect }
export const test=base.extend<{diagnostics:void}>({
  diagnostics:[async ({page,baseURL},use,info)=>{
    const events:string[]=[]
    const safeUrl=(value:string)=>{
      const url=new URL(value)
      return url.origin+url.pathname
    }
    page.on('console',message=>{if(message.type()==='error')events.push('Console: '+message.text())})
    page.on('pageerror',error=>events.push('Uncaught: '+error.message))
    page.on('requestfailed',request=>{
      const failure=request.failure()?.errorText
      if(failure!=='net::ERR_ABORTED')events.push(`Request: ${safeUrl(request.url())} · ${failure}`)
    })
    page.on('response',response=>{
      if(response.status()>=400)events.push(`HTTP ${response.status()}: ${safeUrl(response.url())}`)
    })
    if(process.env.UI_REVIEW_ISOLATED&&baseURL){
      const origin=new URL(baseURL).origin
      await page.context().route('**/*',route=>new URL(route.request().url()).origin===origin
        ?route.continue():route.abort())
    }
    await use()
    if(info.status!==info.expectedStatus&&events.length){
      await info.attach('browser-diagnostics',{body:events.join('\n'),contentType:'text/plain'})
    }
  },{auto:true}],
})

export async function signIn(page:Page,path='/',username='demo.admin') {
  const password=process.env.E2E_DEV_PASSWORD
  if(!password)throw new Error('Start the isolated UI review environment before running browser tests.')
  await page.goto(path)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible()
}

export async function navigate(page:Page,name:string) {
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name,exact:true}).click()
}

export async function editSection(page:Page,title:string) {
  const section=page.locator('section.record-section').filter({has:page.getByRole('heading',{name:title,exact:true})}).last()
  await section.getByRole('button',{name:'Edit',exact:true}).click()
  return section
}

export async function selectPerson(page:Page,role:string,person:string,query=person.split(' ')[0]) {
  await page.getByLabel('Search '+role,{exact:true}).fill(query)
  await page.getByRole('combobox',{name:role,exact:true}).selectOption({label:person})
}

export async function chooseRecords(picker:ReturnType<Page['locator']>,names:string[]) {
  await picker.getByRole('button',{name:'Select people or records'}).click()
  for(const name of names)await picker.getByRole('checkbox',{name,exact:true}).check()
}

export async function setColumn(page:Page,label:string) {
  const columns=page.getByRole('button',{name:'Columns',exact:true})
  await columns.click()
  await page.locator(':popover-open').getByRole('checkbox',{name:label,exact:true}).check()
  await page.keyboard.press('Escape')
}

export async function searchBoards(page:Page,query:string) {
  const search=page.getByRole('textbox',{name:'Search boards globally'})
  await search.fill(query)
  await search.press('Enter')
  await expect(page.getByRole('heading',{name:'Boards',exact:true})).toBeVisible()
}

export async function boardFilter(page:Page,label:string,values:string[]) {
  await page.getByRole('button',{name:/^Filters/}).click()
  await page.getByRole('listbox',{name:label,exact:true}).selectOption(values.map(value=>({label:value})))
  await page.keyboard.press('Escape')
}

export async function sortBoards(page:Page,label:string) {
  await page.getByRole('columnheader',{name:label,exact:true}).getByRole('button').click()
}

export async function showHistory(page:Page) {
  const history=page.locator('details.collapsible').filter({hasText:/Activity history|Recorded changes/})
  await history.locator('summary').click()
  return history
}

export async function exportCsv(page:Page) {
  const exported=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export',exact:true}).click()
  await page.getByRole('link',{name:'CSV (.csv)'}).click()
  return exported
}

export async function saveView(page:Page,name:string) {
  await page.getByRole('button',{name:'Saved views',exact:true}).click()
  await page.getByRole('button',{name:'Save current view'}).click()
  await page.getByLabel('View name').fill(name)
  await page.getByRole('button',{name:'Save view',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'Save personal view'})).toBeHidden()
}

export async function confirmAction(page:Page,button:string,expected:string) {
  const prompt=page.waitForEvent('dialog')
  const click=page.getByRole('button',{name:button,exact:true}).click()
  const dialog=await prompt
  const message=dialog.message()
  await dialog.accept()
  await click
  expect(message).toContain(expected)
}
