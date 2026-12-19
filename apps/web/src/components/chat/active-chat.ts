export function chatQuery() {
  const id =
    typeof document !== "undefined"
      ? document.querySelector<HTMLElement>("[data-workspace]")?.dataset
          .workspace
      : null;
  return id ? "?chat=" + encodeURIComponent(id) : "";
}
