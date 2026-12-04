// Opens a popover on hover for buttons with `data-hover-popover`: the dead-link
// ☠ (lib/deadLinks.js) and the no-AI badge (src/includes/noAi.njk). Tap, click
// and keyboard open it without this script.
for (const button of document.querySelectorAll('[data-hover-popover]')) {
  const note = button.popoverTargetElement
  if (!note) continue
  button.addEventListener('mouseenter', () => {
    if (!note.matches(':popover-open')) note.showPopover()
  })
  button.addEventListener('mouseleave', () => {
    if (note.matches(':popover-open')) note.hidePopover()
  })
}
