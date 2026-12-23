// Accept the currently selected character and racket, with a separate
// server acknowledgement between them. The other seat may still be picking.
export async function lockPicks(page) {
  await page.click('#picks[data-step="character"] #lockPlayer')
  await page.click('#equipmentMenu[open] #saveEquipment')
  await page.click('#picks[data-step="equipment"] #lockEquipment')
}
