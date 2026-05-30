// import DataTable from "datatables.net-dt";
import type { ApiRowsMethods } from "datatables.net-dt";
import DataTable from "datatables.net-rowgroup-dt";

const table = document.getElementById("example") as HTMLTableElement;
const dataSrc = [1, 2];
const visibleColumnCount =
  table.querySelectorAll("thead th").length - dataSrc.length;

const tableApi = new DataTable(table, {
  columnDefs: [{ visible: false, targets: dataSrc }],
  order: dataSrc.map((col) => [col, "asc"] as [number, string]),
  rowGroup: {
    dataSrc: dataSrc,
    startRender: (rowsAsRow, group, level) => {
      const rows = rowsAsRow as unknown as ApiRowsMethods<any>;
      const nodes = rows.nodes().toArray() as HTMLTableRowElement[];

      for (const r of nodes) {
        const data = rows.row(r).data();
        data[5] = `Child of ${group}`;
        rows.row(r).data(data);
        r.setAttribute("data-group", group);
      }

      const displayInput = document.createElement("input");
      displayInput.type = "checkbox";
      displayInput.checked = true;
      displayInput.setAttribute("data-collapse-toggle-for", group);

      const cell = document.createElement("td");
      cell.colSpan = visibleColumnCount;
      cell.textContent = `Group: ${group} (Level: ${level})`;
      cell.appendChild(displayInput);

      const row = document.createElement("tr");
      row.setAttribute("data-group", group);
      row.setAttribute("data-group-level", String(level));
      row.appendChild(cell);

      // Record which parent group this sub-group header belongs to
      if (level > 0) {
        const parentColIndex = dataSrc[level - 1];
        const firstRowData = rows.row(nodes[0]).data() as string[];
        row.setAttribute(
          "data-parent-group",
          String(firstRowData[parentColIndex]),
        );
      }

      return row;
    },
  },
});

function setGroupVisibility(
  group: string,
  level: number,
  show: boolean,
  ancestors: string[] = [],
): void {
  // Toggle sub-group header rows at the next level that belong to this group
  const subGroupRows = table.querySelectorAll<HTMLTableRowElement>(
    `tr[data-group-level="${level + 1}"][data-parent-group="${group}"]`,
  );
  for (const subGroupRow of subGroupRows) {
    subGroupRow.style.display = show ? "" : "none";
    const checkbox = subGroupRow.querySelector<HTMLInputElement>(
      'input[type="checkbox"][data-collapse-toggle-for]',
    );
    if (checkbox) {
      const subGroup = checkbox.getAttribute("data-collapse-toggle-for")!;
      // When collapsing: always hide sub-group rows
      // When expanding: only show if the sub-group's own checkbox is checked
      if (!show || checkbox.checked) {
        setGroupVisibility(subGroup, level + 1, show, [...ancestors, group]);
      }
    }
  }

  // Toggle data rows at the leaf level using a DataTables function filter
  if (level === dataSrc.length - 1) {
    const colIndex = dataSrc[level];
    const dataRows = tableApi
      .rows(((_idx: number, data: any[]) => {
        if (data[colIndex] !== group) return false;
        for (let i = 0; i < ancestors.length; i++) {
          if (data[dataSrc[i]] !== ancestors[i]) return false;
        }
        return true;
      }) as any)
      .nodes()
      .toArray() as HTMLTableRowElement[];
    for (const r of dataRows) {
      r.style.display = show ? "" : "none";
    }
  }
}

table.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;

  if (target.matches('input[type="checkbox"][data-collapse-toggle-for]')) {
    const group = target.getAttribute("data-collapse-toggle-for")!;
    const groupRow = target.closest("tr") as HTMLTableRowElement;
    const level = parseInt(groupRow.getAttribute("data-group-level")!, 10);

    // Build the ancestor chain by walking up the group hierarchy in the DOM
    const ancestors: string[] = [];
    let currentRow: HTMLTableRowElement | null = groupRow;
    for (let l = level; l > 0; l--) {
      const parentGroup = currentRow!.getAttribute("data-parent-group");
      if (!parentGroup) break;
      ancestors.unshift(parentGroup);
      currentRow = table.querySelector<HTMLTableRowElement>(
        `tr[data-group-level="${l - 1}"][data-group="${parentGroup}"]`,
      );
    }

    setGroupVisibility(group, level, target.checked, ancestors);
  }
});
