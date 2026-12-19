/** The link to a shared deck, on this site (works on GitHub Pages' /sinoflash/ too). */
export const shareUrl = (token: string) =>
  `${location.origin}${import.meta.env.BASE_URL}d/${encodeURIComponent(token)}`
