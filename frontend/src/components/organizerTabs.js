const tabs = [...document.querySelectorAll(".organizer-tabs [role=tab]")];
let selected;

function select(tab) {
  selected = tab;
  for (const item of tabs) {
    const active = item === tab;
    item.tabIndex = active ? 0 : -1;
    item.setAttribute("aria-selected", String(active));
    document.getElementById(item.getAttribute("aria-controls")).hidden = !active;
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => select(tab));
  tab.addEventListener("keydown", event => {
    const visible = tabs.filter(item => !item.hidden);
    const index = visible.indexOf(tab);
    let next;
    switch (event.key) {
      case "ArrowRight": next = visible[(index + 1) % visible.length]; break;
      case "ArrowLeft": next = visible[(index + visible.length - 1) % visible.length]; break;
      case "Home": next = visible[0]; break;
      case "End": next = visible.at(-1); break;
      default: return;
    }
    event.preventDefault();
    select(next);
    next.focus();
  });
}

export function updateOrganizerTabs({ connected, organizer, admin }) {
  document.getElementById("tab-create").hidden = !organizer;
  document.getElementById("tab-earnings").hidden = !connected;
  document.getElementById("tab-organizer-admin").hidden = !admin;
  document.querySelector('#entry [value="checkin"]').hidden = !organizer;
  select(selected && !selected.hidden ? selected : tabs.find(tab => !tab.hidden));
}
