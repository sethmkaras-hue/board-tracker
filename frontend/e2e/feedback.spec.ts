import { expect, signIn, test } from './workflows'

test('navigation and dragged board column order persist',async ({page})=>{
  test.skip(process.env.UI_REVIEW_PROFILE!=='small','Use the isolated small profile.')
  await signIn(page,'/boards')
  await page.getByRole('button',{name:'Collapse navigation'}).click()
  await expect(page.getByRole('navigation').getByRole('link',{name:'Review Schedule'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Expand navigation'})).toBeVisible()
  const table=page.locator('.boards-table')
  const column=table.getByRole('columnheader',{name:'Board Name',exact:true})
  const target=table.getByRole('columnheader',{name:'Status',exact:true})
  await column.dragTo(target)
  await expect(table.locator('th').nth(2)).toHaveText('Board Name')
  await page.reload()
  await expect(page.getByRole('button',{name:'Expand navigation'})).toBeVisible()
  await expect(table.locator('th').nth(2)).toHaveText('Board Name')
})
