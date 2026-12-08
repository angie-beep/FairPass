export const find = (selector) => document.querySelector(selector);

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
