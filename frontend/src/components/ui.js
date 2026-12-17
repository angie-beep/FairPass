export const find = (selector) => document.querySelector(selector);

export function setupNavigation() {
  const tabs = document.querySelectorAll("nav [data-view]");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      if (tab.getAttribute("aria-pressed") === "true") return;
      find(".intro").hidden = tab.dataset.view !== "events";
      for (const item of tabs) {
        item.setAttribute("aria-pressed", item === tab);
        document.getElementById(item.dataset.view).hidden = item !== tab;
      }
      window.scrollTo({ top: 0, behavior: "instant" });
      if (tab.getBoundingClientRect().bottom > window.innerHeight) {
        tab.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    });
  }
}

export function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function action(label, handler, disabled = false) {
  const button = element("button", label);
  button.type = "button";
  button.disabled = disabled;
  button.addEventListener("click", handler);
  return button;
}

export function card(title, description, ...controls) {
  const node = document.createElement("article");
  node.append(element("h3", title), element("p", description), ...controls);
  return node;
}

export function display(list, cards, empty) {
  find(list).replaceChildren(...(cards.length ? cards : [element("p", empty)]));
}
