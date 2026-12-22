// The list's search and categories, and the install button for phones only. The pages work without it.

const grid = document.querySelector("#grid");
if (grid) {
  const search = document.querySelector("#search");
  const chips = [...document.querySelectorAll("#categories button")];
  let category = "";
  const show = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let left = 0;
    for (const card of grid.children) {
      const match =
        (!category || card.dataset.category === category) &&
        words.every((w) => card.dataset.text.includes(w));
      card.hidden = !match;
      if (match) left++;
    }
    document.querySelector("#none").hidden = left > 0;
  };
  search.addEventListener("input", show);
  for (const chip of chips)
    chip.addEventListener("click", () => {
      category = chip.dataset.category;
      for (const c of chips) c.classList.toggle("on", c === chip);
      show();
    });
}

const install = document.querySelector("#install");
if (install && !/Android/i.test(navigator.userAgent)) {
  install.hidden = true;
  document.querySelector("#phone").hidden = false;
}
