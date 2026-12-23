// Some suites drive the game clock by hand. Use native keyboard activation
// without waiting for animation frames, and let the app persist the choice.
export async function dismissUpdate(page) {
  if (!/^https?:/.test(page.url())) return
  await page.locator('#homeMenu[open], #lobby[open]').waitFor({ state: 'attached' })
  const notice = page.locator('#updateDialog[open]')
  if (!(await notice.count())) return // Shared storage or a direct room invitation.
  const mute = notice.locator('#muteUpdates')
  if (!(await mute.isChecked())) await mute.press('Space')
  await notice.locator('#acceptUpdate').press('Enter')
  await notice.waitFor({ state: 'detached' })
}
