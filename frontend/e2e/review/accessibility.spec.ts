import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { expect, setColumn, signIn, test } from '../workflows'
import { expectInsideViewport, expectNoPageOverflow } from './layout'
import { readFileSync } from 'node:fs'
const known=JSON.parse(readFileSync(new URL('./axe-known.json',import.meta.url),'utf8'))

type Finding={rule:string;target:string}
async function audit(page:Page,info:TestInfo,surface:string) {
  const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()
  const findings=results.violations.flatMap(rule=>rule.nodes.map(node=>({
    rule:rule.id,target:node.target.join(' '),impact:rule.impact,summary:node.failureSummary,
  })))
  await info.attach(surface+'-axe',{body:JSON.stringify(findings,null,2),contentType:'application/json'})
  const expected=(known as Record<string,Finding[]>)[surface]||[]
  const unexpected=findings.filter(item=>!expected.some(entry=>entry.rule===item.rule&&entry.target===item.target))
  expect.soft(unexpected,`New axe violations on ${surface}`).toEqual([])
}

for(const theme of ['dark','light']){
  test(`@review @accessibility ${theme} critical pages and keyboard controls`,async ({page},info)=>{
    test.skip(process.env.UI_REVIEW_PROFILE!=='small','Run with the small synthetic profile.')
    await page.addInitScript(theme=>localStorage.setItem('theme',theme),theme)
    await page.goto('/')
    await expect(page.getByRole('button',{name:'Sign in'})).toBeVisible()
    await audit(page,info,'sign-in-'+theme)
    await signIn(page)
    await expect(page.getByRole('heading',{name:'Review state distribution'})).toBeVisible()
    await audit(page,info,'dashboard-'+theme)
    await page.goto('/boards')
    await expect(page.locator('.boards-table')).toBeVisible()
    await audit(page,info,'boards-'+theme)

    const trigger=page.getByRole('button',{name:'Columns',exact:true})
    await trigger.focus()
    await trigger.press('Enter')
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Table density')).toBeFocused()
    await expectInsideViewport(page.locator(':popover-open'))
    await audit(page,info,'columns-'+theme)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await setColumn(page,'Schematic RI')
    await page.getByRole('button',{name:'New board'}).click()
    const dialog=page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expectInsideViewport(dialog)
    expect(await page.evaluate(()=>!!document.activeElement?.closest('dialog'))).toBe(true)
    await audit(page,info,'new-board-'+theme)
    page.once('dialog',event=>event.accept())
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.setViewportSize({width:390,height:844})
    await expectNoPageOverflow(page)
    await page.goto('/programs/1')
    await expect(page.getByRole('region',{name:'Program Review Timeline'})).toBeVisible()
    await expectNoPageOverflow(page)
    await audit(page,info,'program-'+theme)
    await page.setViewportSize({width:1280,height:720})
    await page.goto('/schedule?anchor=2027-06-15')
    await expect(page.getByRole('region',{name:'Engineering review timeline'})).toBeVisible()
    await audit(page,info,'engineering-schedule-'+theme)
    await page.getByRole('button',{name:'Personnel Workload'}).click()
    await expect(page.getByRole('region',{name:'Personnel workload heatmap'})).toBeVisible()
    await audit(page,info,'engineering-workload-'+theme)
  })
}

test('@review @accessibility New board restores focus after Escape',async ({page})=>{
  test.skip(process.env.UI_REVIEW_PROFILE!=='small','Run with the small synthetic profile.')
  await signIn(page,'/boards')
  const trigger=page.getByRole('button',{name:'New board'})
  await trigger.focus()
  await trigger.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  page.once('dialog',event=>event.accept())
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  test.fail(true,'Existing modal focus restoration defect documented in the initial UI review.')
  await expect(trigger).toBeFocused({timeout:1000})
})
