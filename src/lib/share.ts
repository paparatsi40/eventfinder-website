// The button of src/components/Share.astro.
export function setUpShare(): void {
  const button = document.getElementById('share') as HTMLButtonElement;
  const said = document.getElementById('shared')!;
  button.addEventListener('click', async () => {
    const { title, url, copied } = button.dataset;
    if (!url) return; // The event has not loaded yet.
    said.textContent = '';
    if (navigator.share) {
      try {
        return await navigator.share({ title, url });
      } catch (error) {
        if ((error as Error).name === 'AbortError') return; // The person closed it.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      said.textContent = copied!;
    } catch {
      said.textContent = url; // To copy by hand.
    }
  });
}
