export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Bold and code only. Everything goes in as text, so an answer can never add HTML or links.
function inline(node, text) {
  for (const part of text.split(/(\*\*.+?\*\*|`[^`]+`)/)) {
    if (part.startsWith("**") && part.length > 4) node.append(element("strong", part.slice(2, -2)));
    else if (part.startsWith("`") && part.length > 2) node.append(element("bdi", part.slice(1, -1)));
    else if (part) node.append(part);
  }
  return node;
}

function cells(line) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
}

export function render(text) {
  const root = element("div", undefined, "answer");
  const lines = text.split("\n");
  const itemPattern = /^\s*([-*•]|\d+[.)])\s+(.*)/;
  const isRow = (l) => l !== undefined && l.trim().startsWith("|");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isRow(line) && /^\s*\|[\s:|-]+$/.test(lines[i + 1] || "")) {
      const table = element("table");
      const head = table.createTHead().insertRow();
      for (const c of cells(line)) head.append(inline(element("th"), c));
      const body = table.createTBody();
      for (i += 2; isRow(lines[i]); i++) {
        const row = body.insertRow();
        for (const c of cells(lines[i])) inline(row.insertCell(), c);
      }
      const box = element("div", undefined, "scroll");
      box.append(table);
      root.append(box);
      continue;
    }
    let item = itemPattern.exec(line);
    if (item) {
      const ordered = /\d/.test(item[1]);
      const list = element(ordered ? "ol" : "ul");
      if (ordered) list.start = parseInt(item[1], 10);
      while (item && /\d/.test(item[1]) === ordered) {
        list.append(inline(element("li"), item[2]));
        item = itemPattern.exec(lines[++i] || "");
      }
      root.append(list);
      continue;
    }
    const title = /^#{1,6}\s+(.*)/.exec(line);
    if (title) root.append(inline(element("h3"), title[1]));
    else if (line.trim() && !/^\s*-{3,}\s*$/.test(line)) root.append(inline(element("p"), line));
    i++;
  }
  return root;
}
