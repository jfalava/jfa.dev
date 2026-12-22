/**
 * Keeps the browser's bar (index.html's `theme-color`) the colour of the page's ground, so a
 * phone's bar follows a theme chosen here over the system's.
 */
export const startThemeColor = () => {
  const root = document.documentElement;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  const paint = () => {
    for (const meta of metas) {
      meta.content = root.dataset["mode"] === "dark" ? "#0a0a0a" : "#ffffff";
    }
  };
  paint();
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ["data-mode"] });
};
